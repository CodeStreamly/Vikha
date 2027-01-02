// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Writes in a workspace for the tests of what each tells: of what is decided about its problems, of its AI clients, of
 * its projects and invitations, of its people, their time off and its roles, of its lists of statuses and types, and those that
 * tell nothing.
 *
 * @remarks
 * Each is made through the store its use case makes it through, in an order in which each one can be made.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { KeptTimeOff, WorkAdding, WorkLists } from '@vikha/domain';
import type { Kysely } from 'kysely';
import { prioritiesChanged } from '../../src/domain/changingPriorities.ts';
import { workChanged } from '../../src/domain/changingWork.ts';
import { choiceGiven } from '../../src/domain/givingPriorities.ts';
import type { RoleChanged } from '../../src/domain/changingRoles.ts';
import { DbRoles } from '../../src/infrastructure/database/keptRoles.ts';
import { makeRoleChange } from '../changingRoles.ts';
import { movedTimeOff, type MovedTimeOff } from '../../src/domain/keepingTimeOff.ts';
import { DbAgentAccess } from '../../src/infrastructure/database/access.ts';
import { DbAgentConnections } from '../../src/infrastructure/database/agentConnections.ts';
import { DbDecisions } from '../../src/infrastructure/database/decisions.ts';
import { DbInvitations } from '../../src/infrastructure/database/invitations.ts';
import { DbCards } from '../../src/infrastructure/database/personCards.ts';
import { DbNotes } from '../../src/infrastructure/database/personNotes.ts';
import { DbProfiles } from '../../src/infrastructure/database/profiles.ts';
import { DbProjectRankings } from '../../src/infrastructure/database/projectRankings.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbAgentKeys } from '../../src/infrastructure/database/agentKeys.ts';
import { DbTakenEvents } from '../../src/infrastructure/database/takenEvents.ts';
import { DbTimeOff } from '../../src/infrastructure/database/timeOff.ts';
import { DbVisits } from '../../src/infrastructure/database/visits.ts';
import { DbTaskCopies } from '../../src/infrastructure/database/taskCopies.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { makeSaid, makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { blocking, changed, made } from './savedTasks.ts';
import { TRACKED } from './trackedWorkspaces.ts';
import { GIVING } from '../rights.ts';
import { makeCodePlace } from '../access.ts';
import { makeKeySet } from '../agentKeys.ts';
import { makeCardFields, makeCardStep } from '../cards.ts';
import { makeCheckDecision, makeDismissed } from '../decisions.ts';
import { CALLBACK, makeEmail, makeIssuedCode, makeIssuedToken, makeLogEntry } from '../factories.ts';
import { digestOf, makeSentInvitation } from '../inviting.ts';
import { makeHarbor, makeMade } from '../ownProjects.ts';
import { makeChoice, makePriorityAdded, makePriorityGiven } from '../priorities.ts';
import { makeKnown, makeProjectStep } from '../projects.ts';
import { makePull } from '../memoryTaskCopies.ts';
import { readAt } from '../calendars.ts';
import { makeDeciding, makeKeptTimeOff, makeSentTimeOff } from '../timeOff.ts';
import { makeMoving, makeStatusAdded, makeTypeAdded } from '../work.ts';

/** A write in a workspace, by what it does. */
export type Write = readonly [string, () => Promise<unknown>];

/** The minute the calendar was read and the note was written at. */
const AT = '2026-12-03T14:05';

/** The decisions about the workspace's problems, a mark on a task, and what the page that ranks the projects said. */
export function decisionsMade(db: Kysely<Database>, id: string): Write[] {
  const decisions = new DbDecisions(db, scopeFor(id));
  const reason = { comment: 'agreed with the client' };
  const off = { ...makeCheckDecision(), entry: makeLogEntry('check.off', reason) };
  const dismissed = { ...makeDismissed(), entry: makeLogEntry('problem.dismiss', reason) };
  const marked = { item: 'AC-1', mark: 'shared', isOn: true, entry: makeLogEntry('item.mark', reason) } as const;
  return [
    ['check switched off', () => decisions.keepCheck(off)],
    ['problem dismissed', () => decisions.keepProblem(dismissed)],
    ['task marked', () => decisions.keepMark(marked)],
    ['priorities read', () => new DbProjectRankings(db, scopeFor(id), 'ranks').keep({ Harbor: 10 }, 1)],
  ];
}

/** Let a client in as its code is exchanged, its registering and its code telling nothing themselves; the grant's id. */
export async function letIn(db: Kysely<Database>, id: string): Promise<string> {
  const [agents, client, connection] = [new DbAgentConnections(db), randomUUID(), randomUUID()];
  const code = makeIssuedCode({ client, connection, places: [makeCodePlace({ workspace: id })] });
  await agents.keepCode({ id: client, name: 'Acme Agent', redirectUris: [CALLBACK] }, code);
  await agents.redeem(code.digest, 1_800_000_000, [makeIssuedToken(1)]);
  return grantIn(new DbAgentAccess(db, scopeFor(id)));
}

/** The id of the one client let in. */
async function grantIn(agents: DbAgentAccess): Promise<string> {
  return (await agents.connections())[0]?.grant ?? '';
}

/** The writes of a client: let in, given other rights, disconnected. */
export function clientsConnected(db: Kysely<Database>, id: string): Write[] {
  const agents = new DbAgentAccess(db, scopeFor(id));
  return [
    ['client let in', () => letIn(db, id)],
    ['client’s rights', async () => agents.setRights(await grantIn(agents), 'propose')],
    ['client disconnected', async () => agents.revokeGrant(await grantIn(agents))],
  ];
}

/** The writes of the workspace's agent key: issued, replaced, removed. */
export function keyChanged(db: Kysely<Database>, id: string): Write[] {
  const [keys, set] = [new DbAgentKeys(db, scopeFor(id)), makeKeySet()];
  const seen = async (): Promise<string> => (await keys.kept())?.mark ?? '';
  return [
    ['agent key issued', () => keys.add(digestOf('key'), set)],
    ['agent key replaced', async () => keys.replace(digestOf('next'), set, await seen())],
    ['agent key removed', async () => keys.drop(set.line, await seen())],
  ];
}

/** The statuses and types added to lists that hold none: two statuses, and a type that goes through them alone. */
const ADDED: readonly (readonly [string, (held: WorkLists) => WorkAdding])[] = [
  ['status added', () => makeStatusAdded({ means: 'todo' })],
  ['another status added', () => makeStatusAdded({ name: 'Aired', means: 'done' })],
  ['type added', ({ statuses }) => makeTypeAdded({ statuses: statuses.map((status) => status.id) })],
];

/** The writes of the workspace's lists of statuses and types. */
function listsChanged(db: Kysely<Database>, id: string): Write[] {
  const [lists, why] = [new DbWork(db, scopeFor(id)), { by: makeEmail('nadia'), comment: '', moving: makeMoving() }];
  return ADDED.map(([name, adding]) => [
    name,
    () => lists.change((held, key) => workChanged(held, adding(held), key), why),
  ]);
}

/** The writes of the workspace's own tasks, in the first of its lists' entries: one made, linked, changed and commented on. */
function tasksKept(db: Kysely<Database>, id: string): Write[] {
  const store = new DbTasks(db, scopeFor(id));
  const making = async (): Promise<string> => {
    const { statuses, types } = await new DbWork(db, scopeFor(id)).read();
    const [kind, state] = [types[0]?.id ?? '', statuses[0]?.id ?? ''];
    return made(store, makeTaskAdding({ kind, state }));
  };
  const change = makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' });
  return [
    ['task made', making],
    ['task linked', () => blocking(store, 'ACME-1', ['AC-1'])],
    ['task changed', () => changed(store, 'ACME-1', change)],
    ['task commented on', () => store.say(makeSaid())],
  ];
}

/** The writes of the workspace's priorities: one added, and «Harbor» given two of them. */
function ranksChanged(db: Kysely<Database>, id: string): Write[] {
  const [lists, why] = [new DbWork(db, scopeFor(id)), { by: makeEmail('nadia'), comment: '', moving: makeMoving() }];
  const [asked, moves] = [makePriorityAdded(), [{ from: 'normal', to: 'low', n: 0 }]];
  const given = makePriorityGiven({ priorities: makeChoice(), moves });
  const harbor = { id: 'harbor', name: 'Harbor', isSeen: () => true };
  return [
    ['project given its priorities', () => lists.rank((held) => choiceGiven(held, given, harbor), why)],
    ['priority added', () => lists.rank((held, key) => prioritiesChanged(held, asked, key), why)],
  ];
}

/** The writes of the workspace's projects, of its lists of statuses, types and priorities, of its tasks, and an invitation into it. */
export function namesAndInvitations(db: Kysely<Database>, id: string): Write[] {
  const projects = new DbProjects(db, scopeFor(id));
  const changed = { project: makeKnown({ code: 'WEB' }), step: makeProjectStep() };
  return [
    ['projects learned', () => projects.keep(() => [makeKnown()])],
    ['project renamed', () => projects.change({ id: 'acmewebsite', seen: 0 }, () => changed)],
    ['project made', () => projects.add(() => ({ project: makeHarbor(), step: makeMade() }), null)],
    ...listsChanged(db, id),
    ...ranksChanged(db, id),
    ...tasksKept(db, id),
    ['invitation', () => new DbInvitations(db).send(id, makeSentInvitation('one'))],
    ['invitation used', () => new DbInvitations(db).redeem(digestOf('one'), 1_900_000_000)],
  ];
}

/** The time off kept: asked for, approved, and taken in from the team's calendar. */
function timeOffKept(db: Kysely<Database>, id: string): Write[] {
  const timeOff = new DbTimeOff(db, scopeFor(id));
  const step = makeLogEntry('timeOff.ask');
  const event = { event: 'event-1', person: 'dev-1', off: { off: makeKeptTimeOff({ source: 'calendar' }), step } };
  const approved = (held: KeptTimeOff): MovedTimeOff =>
    movedTimeOff(held, makeSentTimeOff(), makeDeciding('timeOff.approve'));
  return [
    ['time off asked for', () => timeOff.add({ off: makeKeptTimeOff(), step })],
    ['time off approved', async () => timeOff.move({ id: (await timeOff.all())[0]?.id ?? '', seen: 1 }, approved)],
    ['calendar taken in', () => new DbTakenEvents(db, scopeFor(id)).take('team-calendar', [event], readAt(AT))],
  ];
}

/** What a role that is made leaves. */
const roleMade = (): RoleChanged => ({ role: GIVING, isKept: true, was: null, moved: [] });

/** What is kept of the workspace's people: a card, what one is known by, and their time off. */
export function peopleKept(db: Kysely<Database>, id: string): Write[] {
  const scope = scopeFor(id);
  const changed = { card: makeCardFields(), step: makeCardStep() };
  return [
    ['card', () => new DbCards(db, scope).change({ id: 'dev-1', seen: 0 }, () => changed)],
    ['profile', () => new DbProfiles(db, scope).keep(makeEmail(), { name: 'Dana K' })],
    ...timeOffKept(db, id),
    ['role', () => new DbRoles(db, assert.fail).change(id, makeRoleChange('role.add', roleMade))],
  ];
}

/** The writes that tell nothing: one in each table no open page follows, in the order of the tables' names. */
export function untold(db: Kysely<Database>, id: string): Write[] {
  const scope = scopeFor(id);
  return [
    ['note on a person', () => new DbNotes(db, scope).keep(makeEmail(), 'dev-1', { text: 'Likes mornings', at: AT })],
    ['tasks pulled', () => new DbTaskCopies(db, scope).keep(makePull(['ACME-1'], { readFor: TRACKED }))],
    ['visit', () => new DbVisits(db).keep(id, makeEmail(), '2026-12-07')],
  ];
}
