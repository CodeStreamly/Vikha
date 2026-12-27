// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspace over stores in memory: its workspaces and mark, its task copy, the studio a demo is filled
 * with, and parts built over the fixtures' tasks and payments, so the use cases run as the server runs them.
 *
 * @remarks
 * The studio here is the fixtures' (Dana and Pat of Acme, their payments, one tool, Dana and Lee as members), with
 * one more receipt and one more procurement on 2027-01-04 for a demo caught up past it; a demo's tasks are the
 * fixtures' items, an environment's workspace has none; both pull a tracker named Trackly, an environment's only
 * while its tracker has a site. A demo's today is the copy's `calendar.demo`, 2026-12-04
 * unless a test moves it. Pinned by `test/smoke/copyFactories.test.ts`.
 */
import { CostsService } from '../src/application/costs.ts';
import { PaymentsService } from '../src/application/money.ts';
import type { WorkAdding, WorkspaceMember } from '@vikha/domain';
import type {
  DemoCard,
  DemoContent,
  DemoCost,
  DemoEvents,
  DemoReceipt,
  DemoRequest,
  DemoMember,
  DemoSpan,
  MemberChange,
  MembersStore,
  TaskSource,
} from '../src/application/ports.ts';
import { ProfilesService } from '../src/application/profiles.ts';
import { tasksOver } from './memoryTasks.ts';
import { ProjectsService } from '../src/application/projectChanges.ts';
import { PlanService } from '../src/application/refresh.ts';
import type { CopyDeps, Parts } from '../src/application/copyParts.ts';
import { CopyWorkspace } from '../src/application/workspace.ts';
import { doorOf } from '../src/application/signInDoor.ts';
import type { Door } from '../src/application/signInPorts.ts';
import type { Newcomer } from '../src/domain/newcomers.ts';
import type { ProjectAsked } from '../src/domain/makingProjects.ts';
import { teamFrom, type TeamToml } from '../src/domain/team.ts';
import { originOf, type Workspace, type WorkspaceDraft } from '../src/domain/workspace.ts';
import type { Fixed } from '../src/domain/settingsRunning.ts';
import { deleteExample, makeRecords, type MemoryRecords } from './memoryRecords.ts';
import { paymentsDoc, sourcedTasks, teamFile } from './support.ts';
import { MemoryConnecting } from './connecting.ts';
import { MemoryBelonging, MemoryFolders, MemoryWorkspaces } from './memoryWorkspaces.ts';
import { NOBODY } from './signingIn.ts';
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
    address: 'acme',
    ...makeWorkspaceDraft({ settings: makeWorkspaceSettings({ team: makeSeedTeam() }) }),
    ...over,
  };
}

/** Whether the day falls in the span. */
function isIn(span: DemoSpan, day: string): boolean {
  return (span.after === null || day > span.after) && day <= span.upTo;
}

/** The studio a demo is filled with: the fixtures' team with Pat's seat, their payments, two tools, two members. */
class MemoryStudio implements DemoContent {
  readonly seat = 'pm-1';
  /** What it decided about its problems. */
  readonly decided = { off: 'lowEvm', dismissed: 'blockedLong' } as const;
  /** The photos its people put in: none unless a test puts one in. */
  readonly photos: DemoContent['photos'] = [];
  /** The time off its people ask for: none unless a test says. */
  readonly asked: DemoRequest[] = [];
  /** The cards its people have: none unless a test says. */
  readonly carded: DemoCard[] = [];
  /** The statuses and types it adds: none unless a test says. */
  readonly work: WorkAdding[] = [];
  /** The projects it keeps in Vikha alone: none unless a test says. */
  readonly owned: ProjectAsked[] = [];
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

  /** The time off its people ask for. */
  readonly requests = (): readonly DemoRequest[] => this.asked;
  /** The cards its people have. */
  readonly cards = (): readonly DemoCard[] => this.carded;
  /** The projects it keeps in Vikha alone. */
  readonly projects = (): ReturnType<DemoContent['projects']> => this.owned;
  /** The tasks it keeps in them: none unless a test says. */
  readonly tasks: DemoContent['tasks'] = () => [];

  /** The fixtures' team. */
  team(day: string): TeamToml {
    this.days.push(day);
    return makeSeedTeam();
  }

  /**
   * What the span adds, unless reading it fails: the fixtures' payments to a demo being made; forty of the
   * hundred-dollar payment on 2026-12-03 and thirty on 2027-01-04 (and the second part, when set), then the stray
   * receipts; a design tool and the studio's code hosting from 2026-12-03, and the website's hosting from 2027-01-04.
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
    const file = span.after === null ? paymentsDoc() : { payments: [] };
    return {
      payments: { ...file, payments: file.payments ?? [] },
      receipts: receipts.filter((one) => isIn(span, one.date)),
      costs: costs.filter((one) => isIn(span, one.from)),
    };
  }

  /** Dana, a manager over everything; Lee, who sees two projects the plan has not, and the website from `websiteFrom`. */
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
    pullState: () => Promise.resolve(null),
  };
}

/** The tracker a workspace pulls: Trackly for a demo and for one whose tracker has a site; none without. */
function trackerOf(workspace: Workspace | null): string | null {
  if (workspace === null) return null;
  return originOf(workspace.settings) === 'demo' || workspace.settings.tracker.site !== '' ? 'Trackly' : null;
}

/** A copy over memory: its store, folders, studio, members, payments, procurements, the lines it logged, the copy. */
export interface MemoryCopy extends MemoryRecords {
  readonly copy: CopyWorkspace;
  /** The demo's today, which a test may move. */
  readonly calendar: { demo: string };
  readonly store: MemoryWorkspaces;
  readonly folders: MemoryFolders;
  readonly studio: MemoryStudio;
  readonly members: MemoryMembers;
  readonly belonging: MemoryBelonging;
  readonly said: string[];
  /** The calendar service it asks, and what it took in. */
  readonly connecting: MemoryConnecting;
  /** What the copy is kept with, for one held beside it. */
  readonly deps: CopyDeps;
  /** The copy as signing in meets it: who belongs is asked of the copy's belonging, and nobody is invited. */
  readonly door: Door;
}

/** What the parts of a workspace are made over: the records, the demo's today, and what the environment sets. */
interface MadeOver extends MemoryRecords {
  readonly calendar: { readonly demo: string };
  readonly connecting: MemoryConnecting;
  readonly fixed: Fixed;
}

/** The parts of this workspace (null: of a copy that holds none) over memory. */
function partsOver({ calendar, connecting, fixed, ...records }: MadeOver, workspace: Workspace | null): Parts {
  const { payments, costs, decisions, timeOff, cards, notes, projects: store, work, ownTasks } = records;
  const settings = workspace?.settings.team ?? {};
  const team = { read: () => Promise.resolve(teamFrom(settings)) };
  const zone = workspace === null ? 'UTC' : teamFrom(settings).timezone;
  const clock = { today: () => (zone === 'UTC' ? '2026-12-03' : calendar.demo), minute: () => `now in ${zone}` };
  const profiles = new ProfilesService({ store: records.profiles, team, settings: workspace?.settings ?? {} });
  const kept = { payments, costs, decisions, timeOff, cards, profiles, work, ownTasks };
  const away = connecting.sourcesOf(workspace, zone);
  const plans = new PlanService({ tasks: tasksOf(workspace), team, clock, calendar: away, projects: store, ...kept });
  const books = { payments, plans, clock };
  const [money, bought] = [new PaymentsService(books), new CostsService(costs, books)];
  const kinds = { projects: new ProjectsService({ store, plans, clock }), tasks: tasksOver(ownTasks, books) };
  const parts = { money, costs: bought, ...kinds, decisions, work };
  const own = { profiles, team, zone, clock, tracker: trackerOf(workspace), fixed: workspace === null ? {} : fixed };
  return { plans, timeOff, cards, notes, calendars: connecting, ...parts, ...own };
}

/** The copy opened over memory, holding the store's workspace (none by default), its environment setting these. */
export async function openCopy(store = new MemoryWorkspaces(), fixed: Fixed = {}): Promise<MemoryCopy> {
  const records = makeRecords();
  const [folders, studio, members, belonging] = [
    new MemoryFolders(),
    new MemoryStudio(),
    new MemoryMembers(),
    new MemoryBelonging(),
  ] as const;
  store.leave = (id, gone) => {
    deleteExample(records, gone);
    const stay = members.changes.filter((one) => one.workspace !== id || !gone.members.includes(one.member.email));
    members.changes.splice(0, members.changes.length, ...stay);
  };
  const said: string[] = [];
  const [calendar, connecting] = [{ demo: '2026-12-04' }, new MemoryConnecting(records.timeOff)];
  const partsOf = (workspace: Workspace | null): Promise<Parts> =>
    Promise.resolve(partsOver({ ...records, calendar, connecting, fixed }, workspace));
  const say = (line: string): number => said.push(line);
  const deps = { store, belonging, files: folders, demo: studio, members, partsOf, say };
  const copy = await CopyWorkspace.open(deps, await store.first());
  const belongs = async (email: string): Promise<boolean> => (await belonging.allOf(email)).length > 0;
  const holdsNone = async (): Promise<boolean> => !(await store.holdsAny());
  const door = doorOf(copy, { ...NOBODY, holdsNone, belongs });
  return { copy, calendar, store, folders, studio, members, belonging, ...records, said, connecting, deps, door };
}

/** The copy holding a kept workspace with the fixtures' team, which no one owns yet, its environment setting these. */
export function openKeptCopy(over: Partial<WorkspaceDraft> = {}, fixed: Fixed = {}): Promise<MemoryCopy> {
  return openCopy(new MemoryWorkspaces(makeKeptWorkspace(over)), fixed);
}

/** The copy whose first workspace is the example, Pat's, its studio bringing these requests, cards, projects, statuses and types. */
export async function openExample(brought: Partial<MemoryStudio>): Promise<MemoryCopy> {
  const memory = await openCopy();
  Object.assign(memory.studio, brought);
  await memory.copy.welcome(makeNewcomer());
  return memory;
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
