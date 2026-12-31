// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo workspace filled and caught up through the use cases the page and an agent call: its payments imported, the
 * money received recorded, those not settled yet and its procurements added, its problems decided about, its time off
 * asked for, its people's cards filled in, its own project made with the tasks kept in it, a status and a type of its
 * own added, its members' access set by the owner, the photos of its people put in.
 *
 * @remarks
 * The tasks of its clients' projects need no step: the demo's task source is the invented tracker, which lays the
 * studio out for each day it is read on. Each step records who did it, as any change does, so the demo's history reads
 * as a studio's would; nothing already put in is changed or deleted, a later day only adds.
 */
import { workspaceMember, type GanttReceipt, type WorkspaceMember } from '@vikha/domain';
import { OWNERS_RIGHTS } from '../domain/rights.ts';
import { behindDay } from '../domain/demo.ts';
import type { Workspace, WorkspaceDraft } from '../domain/workspace.ts';
import { problemsChosen, type WorkspaceEdit } from '../domain/workspaceChange.ts';
import type { DemoContent, DemoCost, DemoReceipt, DemoSpan } from './ports.ts';
import type { ServedParts } from './copyParts.ts';
import type { WorkspaceEntry } from './workspacePorts.ts';
import type { TeamAccess } from './teamAccess.ts';
import type { ProfilesService } from './profiles.ts';
import { decideDemo } from './demoDecisions.ts';
import { cardDemo } from './demoCards.ts';
import { payDemo } from './demoPayments.ts';
import { projectDemo } from './demoProjects.ts';
import { taskDemo } from './demoTasks.ts';
import { demoSources, type DemoStepParts } from './demoSources.ts';
import { askDemo } from './demoTimeOff.ts';
import { changeWork } from './work.ts';
import { reasonOf, SET_UP } from './exampleReasons.ts';

/**
 * The parts a demo is put in through: its plan, money, procurements, projects, decisions, time off, cards, lists and
 * profiles.
 */
interface DemoParts
  extends
    DemoStepParts,
    Pick<ServedParts, 'money' | 'costs' | 'projects' | 'decisions' | 'timeOff' | 'cards' | 'work' | 'tasks'> {
  readonly profiles: Pick<ProfilesService, 'keep'>;
}

/** What a catch-up runs over: the parts, the invented studio, and the days it covers. */
interface DemoCatching {
  readonly parts: DemoParts;
  readonly content: DemoContent;
  readonly span: DemoSpan;
}

/** Where the demo is filled: its parts, its invented content, its members, its owner and the day it was made. */
interface DemoFilling {
  readonly parts: DemoParts;
  readonly content: DemoContent;
  readonly team: TeamAccess;
  readonly owner: string;
  readonly made: string;
}

/** A workspace about to be made: its draft, and how the copy holds it once kept. */
export interface Made {
  readonly draft: WorkspaceDraft;
  readonly hold: (kept: Workspace) => Promise<void>;
}

/** The runs that put a demo in: while one goes, the plan it reads is not caught up again, nor in an outer run. */
export class Catching {
  #runs = 0;

  /** Whether any goes now. */
  isOn(): boolean {
    return this.#runs > 0;
  }

  /** Run this as one of them. */
  async run(putIn: () => Promise<void>): Promise<void> {
    this.#runs += 1;
    try {
      await putIn();
    } finally {
      this.#runs -= 1;
    }
  }
}

/** The demo held and the day it was caught up to, when it is behind the day; null for any other workspace. */
export function demoBehind(
  workspace: Workspace | null,
  upTo: string,
): { readonly workspace: Workspace; readonly after: string } | null {
  if (workspace === null) return null;
  const after = behindDay(workspace.settings, upTo);
  return after === null ? null : { workspace, after };
}

/**
 * Wait for a workspace being held, a demo's filling with it, undoing it when that fails.
 *
 * @throws what the holding threw; AggregateError of both when undoing fails too.
 */
export async function undoneIfFailed(holding: Promise<void>, undo: () => Promise<void>): Promise<void> {
  try {
    await holding;
  } catch (error) {
    await undo().catch((undoing: unknown) => {
      throw new AggregateError([error, undoing], 'Making the workspace failed and could not be undone');
    });
    throw error;
  }
}

/**
 * The money received on the demo's payments, each added to what its payment already holds, as the PM; one its payment
 * holds already (a catch-up that failed half-way and runs again) is not added twice.
 */
async function receive(catching: DemoCatching, receipts: readonly DemoReceipt[]): Promise<void> {
  const { parts, content, span } = catching;
  for (const { payment: id, ...receipt } of receipts) {
    const { held, seen } = await paymentHeld(parts, id);
    if (held.some((one) => one.date === receipt.date && one.amount === receipt.amount)) continue;
    const change = { action: 'receipt.add' as const, by: content.seat, summary: `Received on ${id}` };
    await parts.money.save({ id, seen, rights: OWNERS_RIGHTS }, [...held, receipt], {
      ...change,
      comment: reasonOf(span),
    });
  }
}

/** The money a payment of the plan holds and the length of its log; none for one the plan does not show. */
async function paymentHeld(parts: DemoParts, id: string): Promise<{ held: GanttReceipt[]; seen: number }> {
  const { plan } = await parts.plans.last();
  const payment = plan.payments?.find((one) => one.id === id);
  return { held: payment?.received ?? [], seen: payment?.log?.length ?? 0 };
}

/** What tells one procurement of the demo from another: its title, project id and first day. */
function costKey(cost: Pick<DemoCost, 'title' | 'project' | 'from'>): string {
  return JSON.stringify([cost.title, cost.project, cost.from]);
}

/** The ids of the plan's projects by their names. */
async function projectIds(parts: DemoParts): Promise<(name: string) => string | null> {
  const { plan } = await parts.plans.last();
  const ids = new Map(plan.projects.map((project) => [project.name, project.id]));
  return (name) => ids.get(name) ?? null;
}

/**
 * Put in what the studio's days in the span add, each through its use case: the payments that became known, the money
 * received, the procurements booked.
 *
 * @remarks
 * A catch-up that fails half-way runs again from its first day on the next read, so whatever it put in already (a
 * payment by its id, a receipt by its day and amount, a procurement by its title, project and first day) is not put
 * in twice.
 */
export async function catchUpDemo(catching: DemoCatching, admitting: DemoAdmitting): Promise<void> {
  const { parts, content, span } = catching;
  const events = content.events(span);
  await parts.money.importFile({ read: () => Promise.resolve(events.payments) });
  await receive(catching, events.receipts);
  const idOf = await projectIds(parts);
  const held = new Set(((await parts.plans.last()).plan.costs ?? []).map((cost) => costKey(cost)));
  for (const cost of events.costs) {
    const project = cost.project === null ? null : idOf(cost.project);
    if (held.has(costKey({ ...cost, project }))) continue;
    const change = { action: 'cost.add' as const, by: content.seat, summary: `Added ${cost.title}` };
    await parts.costs.save(
      { ...cost, id: null, project, log: [] },
      { ...change, comment: reasonOf(span) },
      OWNERS_RIGHTS,
    );
  }
  await widenMembers(catching, admitting);
}

/** Who changes the demo's members: the team's use case, and the owner it acts as (none: nobody is changed). */
interface DemoAdmitting {
  readonly team: TeamAccess;
  readonly owner: string | undefined;
}

/** The projects each member sees by name on a day; null for one who sees every project. */
function seenOn(content: DemoContent, day: string): Map<string, readonly string[] | null> {
  return new Map(content.members(day).map(({ email, projects }) => [email, projects]));
}

/** The member's projects with these added; null for one who sees every project, or has them all already. */
function widened(member: WorkspaceMember, added: readonly string[]): readonly string[] | null {
  const seen = member.access.projects;
  if (seen === undefined || seen === 'all') return null;
  const fresh = added.filter((id) => !seen.includes(id));
  return fresh.length === 0 ? null : [...seen, ...fresh];
}

/**
 * Each member who sees chosen projects is given those that became known over the span, beside the ones they have.
 *
 * @remarks
 * Only adds: what the owner set by hand stays, and a member who sees every project, or whom the studio does not name,
 * is left as is.
 */
async function widenMembers(catching: DemoCatching, admitting: DemoAdmitting): Promise<void> {
  const { parts, content, span } = catching;
  const { team, owner } = admitting;
  if (span.after === null || owner === undefined) return;
  const [before, after, idOf] = [seenOn(content, span.after), seenOn(content, span.upTo), await projectIds(parts)];
  for (const member of await team.members()) {
    const known = new Set(before.get(member.email));
    const names = [...new Set(after.get(member.email))].filter((name) => !known.has(name));
    const projects = widened(
      member,
      names.flatMap((name) => idOf(name) ?? []),
    );
    if (projects === null) continue;
    await team.change(owner, { ...member, access: { ...member.access, projects } }, reasonOf(span));
  }
}

/**
 * The demo's life up to the day it was made, its payments not settled yet, what it decided about its problems, the time
 * off its people asked for, their cards, the project it keeps in Vikha alone with its tasks, the status and the type of
 * its own, then its members and the photos of its people, each through its use case; whom the studio names with the
 * owner's email is left out, since the owner is already in and their photo is theirs to choose.
 */
export async function fillDemo(filling: DemoFilling): Promise<void> {
  const { parts, content, team, owner, made } = filling;
  await catchUpDemo({ parts, content, span: { after: null, upTo: made } }, { team, owner });
  const sources = demoSources(parts);
  for (const fill of [payDemo, decideDemo, askDemo, cardDemo, projectDemo, taskDemo])
    await fill(sources, content, SET_UP);
  const moving = { by: null, at: parts.clock.minute() };
  const changer = { rights: OWNERS_RIGHTS, by: owner, comment: SET_UP, isExample: true, moving } as const;
  for (const added of content.work) await changeWork({ work: parts.work, plan: parts.plans }, added, changer);
  const idOf = await projectIds(parts);
  const isOther = ({ email }: { readonly email: string }): boolean => email.toLowerCase() !== owner.toLowerCase();
  const others = content.members(made).filter(isOther);
  for (const { email, person, role, projects } of others) {
    const access = projects === null ? {} : { projects: projects.flatMap((name) => idOf(name) ?? []) };
    await team.change(owner, workspaceMember({ email, person, role, access }), SET_UP);
  }
  for (const { email, picture } of content.photos.filter(isOther)) await parts.profiles.keep(email, { picture });
}

/** Where the demo's problems go, as its owner sets it through the settings' use case: to Vikha's developers on GitHub. */
export function demoProblems(owner: string): readonly [WorkspaceEdit, WorkspaceEntry] {
  const summary = 'Where problems go: Vikha’s developers on GitHub';
  return [problemsChosen({ to: 'github' }), { by: owner.toLowerCase(), comment: SET_UP, summary }];
}
