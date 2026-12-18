// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspace over stores in memory: its workspaces and mark, its task copy, the studio a demo is filled
 * with, and parts built over the fixtures' tasks and payments, so the use cases run as the server runs them.
 *
 * @remarks
 * The studio here is the fixtures' (Dana and Pat of Acme, their payments, one tool, Dana and Lee as members), with
 * one more receipt and one more procurement on 2027-01-04 for a demo caught up past it; a demo's tasks are the
 * fixtures' items, an environment's workspace has none. A demo's today is the copy's `calendar.demo`, 2026-12-04
 * unless a test moves it. Pinned by `test/smoke/copyFactories.test.ts`.
 */
import { CostsService, PaymentsService } from '../src/application/money.ts';
import type { WorkspaceMember } from '@vikha/domain';
import type {
  DemoContent,
  DemoCost,
  DemoEvents,
  DemoReceipt,
  DemoMember,
  DemoSpan,
  MemberChange,
  MembersStore,
  TaskSource,
  WorkspaceFiles,
  Workspaces,
} from '../src/application/ports.ts';
import { PlanService } from '../src/application/refresh.ts';
import { CopyWorkspace, type Parts } from '../src/application/workspace.ts';
import type { Newcomer } from '../src/domain/demo.ts';
import { teamFrom, type TeamToml } from '../src/domain/team.ts';
import { originOf, type Workspace, type WorkspaceDraft } from '../src/domain/workspace.ts';
import { MemoryCosts, MemoryPayments, paymentsDoc, sourcedTasks, teamFile } from './support.ts';
import { makeWorkspaceDraft, makeWorkspaceSettings } from './workspaces.ts';

/** The fixtures' team as its file is written: Dana (dev-1, with her email) and Pat (pm-1, with none). */
export function makeSeedTeam(): TeamToml {
  return teamFile().document();
}

/** Pat, coming into an empty copy, with no email in the seed's team. */
export function makeNewcomer(over: Partial<Newcomer> = {}): Newcomer {
  return { id: 'person-7', email: 'pat@acme.example', name: 'Pat Lee', ...over };
}

/** A workspace drafted from the environment, kept: Acme's, with the fixtures' team and no owner yet. */
export function makeKeptWorkspace(over: Partial<WorkspaceDraft> = {}): Workspace {
  return {
    id: 'workspace-1',
    ...makeWorkspaceDraft({ settings: makeWorkspaceSettings({ team: makeSeedTeam() }) }),
    ...over,
  };
}

/** The copy's workspaces in memory, and its mark. */
class MemoryWorkspaces implements Workspaces {
  kept: Workspace | null;
  isMarked: boolean;
  /** How many times it was wiped. */
  wipes = 0;
  /** What wiping fails with, when it fails. */
  wipeFailure: Error | null = null;

  /** Holding this workspace (none by default), marked when it holds one. */
  constructor(kept: Workspace | null = null) {
    this.kept = kept;
    this.isMarked = kept !== null;
  }

  /** The workspace held. */
  first(): Promise<Workspace | null> {
    return Promise.resolve(this.kept);
  }

  /** Whether the copy is marked. */
  hadOne(): Promise<boolean> {
    return Promise.resolve(this.isMarked);
  }

  /** The draft kept, with the next id, unless one is held. */
  keepFirst(draft: WorkspaceDraft): Promise<Workspace | null> {
    if (this.kept !== null) return Promise.resolve(null);
    this.kept = { id: 'workspace-2', ...draft };
    this.isMarked = true;
    return Promise.resolve(this.kept);
  }

  /** The team kept in place of the one held. */
  keepTeam(id: string, team: TeamToml): Promise<void> {
    return this.#change(id, { team });
  }

  /** The day the demo was caught up to kept. */
  keepCaughtUp(id: string, day: string): Promise<void> {
    return this.#change(id, { caughtUpTo: day });
  }

  /** The owner kept in lower case, unless the workspace has one. */
  async keepOwner(id: string, email: string): Promise<boolean> {
    if (this.kept?.settings.owner !== undefined) return false;
    await this.#change(id, { owner: email.toLowerCase() });
    return true;
  }

  /** Nothing held any more; the mark stays. */
  wipe(): Promise<void> {
    if (this.wipeFailure !== null) return Promise.reject(this.wipeFailure);
    this.kept = null;
    this.wipes += 1;
    return Promise.resolve();
  }

  /** The held workspace's settings changed, when it has this id. */
  #change(id: string, settings: Partial<Workspace['settings']>): Promise<void> {
    if (this.kept?.id !== id) return Promise.reject(new RangeError(`no workspace ${id}`));
    this.kept = { ...this.kept, settings: { ...this.kept.settings, ...settings } };
    return Promise.resolve();
  }
}

/** A task copy in memory: how many times it was dropped. */
class MemoryFolders implements WorkspaceFiles {
  drops = 0;

  /** The task copy is gone. */
  dropTasks(): Promise<void> {
    this.drops += 1;
    return Promise.resolve();
  }
}

/** Whether the day falls in the span. */
function isIn(span: DemoSpan, day: string): boolean {
  return (span.after === null || day > span.after) && day <= span.upTo;
}

/** The studio a demo is filled with: the fixtures' team with Pat's seat, their payments, two tools, two members. */
class MemoryStudio implements DemoContent {
  readonly seat = 'pm-1';
  /** The days its team was asked for. */
  readonly days: string[] = [];
  /** The spans its events were asked for. */
  readonly spans: DemoSpan[] = [];
  /** What reading its events fails with, when it fails. */
  failure: Error | null = null;
  /** A payment, which the plan may not show, that five more are received on 2027-01-10, after the rest. */
  strayPayment: string | null = null;
  /** The owner of one more procurement from 2027-01-10, put in after the rest, when there is one. */
  strayOwner: string | null = null;
  /** A second amount received on the hundred-dollar payment on 2027-01-04, beside the thirty, when there is one. */
  secondPart: number | null = null;
  /** The day Lee starts to see the website, when it is not from the start. */
  websiteFrom: string | null = null;

  /** The fixtures' team. */
  team(day: string): TeamToml {
    this.days.push(day);
    return makeSeedTeam();
  }

  /**
   * What the span adds, unless reading it fails: the fixtures' payments to a demo being made; forty of the hundred-dollar
   * payment on 2026-12-03 and thirty on 2027-01-04 (and the second part, when set), then the stray receipts; a design
   * tool and the studio's code hosting from 2026-12-03, and the website's hosting from 2027-01-04.
   */
  events(span: DemoSpan): DemoEvents {
    if (this.failure !== null) throw this.failure;
    this.spans.push(span);
    const receipts: DemoReceipt[] = [
      { payment: 'PL-5', date: '2026-12-03', amount: 40, rate: 1, rateSource: 'manual' },
      { payment: 'PL-5', date: '2027-01-04', amount: 30, rate: 1, rateSource: 'manual' },
      ...(this.secondPart === null
        ? []
        : [{ payment: 'PL-5', date: '2027-01-04', amount: this.secondPart, rate: 1, rateSource: 'manual' as const }]),
      ...(this.strayPayment === null
        ? []
        : [{ payment: this.strayPayment, date: '2027-01-10', amount: 5, rate: 1, rateSource: 'manual' as const }]),
    ];
    const costs = [
      makeDemoCost(),
      makeDemoCost({ title: 'Code hosting', vendor: 'Repohub', project: null }),
      makeDemoCost({ title: 'Website hosting', vendor: 'Cloudnest', from: '2027-01-04' }),
      ...(this.strayOwner === null
        ? []
        : [makeDemoCost({ title: 'Fonts', owner: this.strayOwner, from: '2027-01-10' })]),
    ];
    return {
      payments: span.after === null ? paymentsDoc() : { payments: [] },
      receipts: receipts.filter((one) => isIn(span, one.date)),
      costs: costs.filter((one) => isIn(span, one.from)),
    };
  }

  /**
   * Dana, a manager over everything; Lee, a member who sees a project the plan does not have and the website, from
   * `websiteFrom` when it is set, with an archive the plan does not have either.
   */
  members(day: string): readonly DemoMember[] {
    const website = this.websiteFrom === null || day >= this.websiteFrom ? ['Acme — Website', 'Acme — Archive'] : [];
    return [
      { email: 'dana@acme.example', person: 'dev-1', role: 'manager', projects: null },
      { email: 'lee@acme.example', person: 'dev-2', role: 'member', projects: [...website, 'Nowhere'] },
    ];
  }
}

/** A tool the studio pays for monthly, for the fixtures' project «Acme — Website» (by name), owned by Pat. */
function makeDemoCost(over: Partial<DemoCost> = {}): DemoCost {
  const money = { amount: 15, currency: 'USD', billing: 'month' as const };
  return {
    kind: 'tool',
    title: 'Design tool',
    vendor: 'Canvasly',
    project: 'Acme — Website',
    ...money,
    from: '2026-12-03',
    to: null,
    seats: 2,
    owner: 'pm-1',
    note: '',
    ...over,
  };
}

/** A demo's tasks: the fixtures', read now; an environment's workspace: none, and no tracker to pull. */
function tasksOf(workspace: Workspace | null): TaskSource {
  const isDemo = workspace !== null && originOf(workspace.settings) === 'demo';
  return {
    pull: () => (isDemo ? Promise.resolve() : Promise.reject(new Error('No tracker account'))),
    tasks: () => Promise.resolve(isDemo ? sourcedTasks() : []),
    pulledAt: () => Promise.resolve(isDemo ? '2026-12-03T19:40' : ''),
  };
}

/** A copy over memory: its store, folders, studio, members, payments, procurements, the lines it logged, the copy. */
export interface MemoryCopy {
  readonly copy: CopyWorkspace;
  /** The demo's today, which a test may move. */
  readonly calendar: { demo: string };
  readonly store: MemoryWorkspaces;
  readonly folders: MemoryFolders;
  readonly studio: MemoryStudio;
  readonly members: MemoryMembers;
  readonly payments: MemoryPayments;
  readonly costs: MemoryCosts;
  readonly said: string[];
}

/** The copy opened over memory, holding the store's workspace (none by default). */
export async function openCopy(store = new MemoryWorkspaces()): Promise<MemoryCopy> {
  const [folders, payments, costs, studio, members] = [
    new MemoryFolders(),
    new MemoryPayments(),
    new MemoryCosts(),
    new MemoryStudio(),
    new MemoryMembers(),
  ];
  const said: string[] = [];
  const calendar = { demo: '2026-12-04' };
  const partsOf = (workspace: Workspace | null): Promise<Parts> => {
    const team = { read: () => Promise.resolve(teamFrom(workspace?.settings.team ?? {})) };
    const zone = workspace === null ? 'UTC' : teamFrom(workspace.settings.team ?? {}).timezone;
    const clock = { today: () => (zone === 'UTC' ? '2026-12-03' : calendar.demo), minute: () => `now in ${zone}` };
    const plans = new PlanService({ tasks: tasksOf(workspace), team, payments, costs, clock });
    const books = { payments, plans, clock };
    const parts = { money: new PaymentsService(books), costs: new CostsService(costs, books) };
    return Promise.resolve({ plans, ...parts, team, isTrackerSet: false, zone, clock });
  };
  const say = (line: string): void => {
    said.push(line);
  };
  const deps = { store, files: folders, demo: studio, members, partsOf, say };
  const copy = await CopyWorkspace.open(deps, await store.first());
  return { copy, calendar, store, folders, studio, members, payments, costs, said };
}

/** The copy holding a kept workspace with the fixtures' team, which no one owns yet. */
export function openKeptCopy(over: Partial<WorkspaceDraft> = {}): Promise<MemoryCopy> {
  return openCopy(new MemoryWorkspaces(makeKeptWorkspace(over)));
}

/** The members kept in memory, per workspace, with every change in order. */
export class MemoryMembers implements MembersStore {
  readonly changes: (MemberChange & { readonly workspace: string })[] = [];

  /** The workspace's last change per email. */
  kept(workspace: string): Promise<WorkspaceMember[]> {
    const last = new Map<string, WorkspaceMember>();
    for (const change of this.changes) if (change.workspace === workspace) last.set(change.member.email, change.member);
    return Promise.resolve([...last.values()]);
  }

  /** Keep the change. */
  keep(workspace: string, change: MemberChange): Promise<void> {
    this.changes.push({ workspace, ...change });
    return Promise.resolve();
  }
}
