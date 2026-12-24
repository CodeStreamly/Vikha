// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo workspace filled and caught up through the use cases the page and an agent call: its payments imported,
 * the money received recorded, its procurements added, its problems decided about, its time off asked for, its
 * people's cards filled in, its members' access set by the owner, the photos of its people put in.
 *
 * @remarks
 * Its tasks need no step: the demo's task source is the invented tracker, which lays the studio out for each day it is
 * read on. Each step records who did it, as any change does, so the demo's history reads as a studio's would; nothing
 * already put in is changed or deleted, a later day only adds.
 */
import { workspaceMember, type GanttReceipt, type WorkspaceMember } from '@vikha/domain';
import { problemsChosen, type WorkspaceEdit } from '../domain/workspaceChange.ts';
import type { DemoContent, DemoCost, DemoReceipt, DemoSpan } from './ports.ts';
import type { WorkspaceEntry } from './workspacePorts.ts';
import type { TeamAccess } from './teamAccess.ts';
import type { CostsService } from './costs.ts';
import type { PaymentsService } from './money.ts';
import type { ProfilesService } from './profiles.ts';
import { decideDemo, type DecidingParts } from './demoDecisions.ts';
import { cardDemo, type CardingParts } from './demoCards.ts';
import { askDemo, type AskingParts } from './demoTimeOff.ts';

/** Why the demo's first changes were made, as its history says. */
const SET_UP = 'Set up with the demo';

/** Why its later changes were made, before the day it was caught up to. */
const MOVED_ON = 'The demo moved on to ';

/** Matches every reason the demo's own changes are made for ({@link reasonOf}), as PostgreSQL and JavaScript read it. */
export const EXAMPLE_REASON = `^(${SET_UP}|${MOVED_ON}[0-9]{4}-[0-9]{2}-[0-9]{2})$`;

/** The parts a demo is put in through: its plan, money, procurements, decisions, time off, cards and profiles. */
interface DemoParts extends DecidingParts, AskingParts, CardingParts {
  readonly profiles: Pick<ProfilesService, 'keep'>;
  readonly money: PaymentsService;
  readonly costs: CostsService;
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

/** Why the changes over this span were made. */
function reasonOf(span: DemoSpan): string {
  return span.after === null ? SET_UP : `${MOVED_ON}${span.upTo}`;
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
    await parts.money.save({ id, seen, projects: 'all' }, [...held, receipt], { ...change, comment: reasonOf(span) });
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
    await parts.costs.save({ ...cost, id: null, project, log: [] }, { ...change, comment: reasonOf(span) }, 'all');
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
 * The demo's life up to the day it was made, what it decided about its problems, the time off its people asked for,
 * their cards, then its members and the photos of its people, each through its use case; whom the studio names with the
 * owner's email is left out, since the owner is already in and their photo is theirs to choose.
 */
export async function fillDemo(filling: DemoFilling): Promise<void> {
  const { parts, content, team, owner, made } = filling;
  await catchUpDemo({ parts, content, span: { after: null, upTo: made } }, { team, owner });
  await decideDemo(parts, content, SET_UP);
  await askDemo(parts, content, SET_UP);
  await cardDemo(parts, content, SET_UP);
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
