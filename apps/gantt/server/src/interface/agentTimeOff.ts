// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools of the time off kept in Vikha: asked for or entered, changed, decided on and taken back, by the use
 * case and the rules of the page.
 *
 * @remarks
 * What was sent of a time off is laid over it as the plan holds it then, so an agent names only what it changes and
 * sends no version of what it read.
 *
 * @security every save - its author is the person the client acts for, so nobody's agent asks, decides or takes back in
 *   another's name; only the workspace's key names another
 */
import { TIME_OFF_KINDS, type TimeOffAction, type TimeOffEntry } from '@vikha/domain';
import { z } from 'zod';
import { keepTimeOff } from '../application/keptTimeOff.ts';
import { isArranging } from '../domain/keepingTimeOff.ts';
import type { TimeOffSent } from '../domain/keepingTimeOff.ts';
import { RefusedError } from '../domain/recording.ts';
import type { Rights } from '../domain/rights.ts';
import { planSeen } from '../domain/seen.ts';
import type { Caller } from './agentAnswers.ts';
import type { Registering } from './agentPlaces.ts';
import { askerOf, viewerIn } from './agentReach.ts';
import { AUTHOR, signed, type Signing } from './agentRecords.ts';
import { ADDS, tool } from './agentToolSpec.ts';
import { CHANGES } from './agentWork.ts';
import { personSources } from './cards.ts';
import type { Services } from './services.ts';

/** The days, the hours, the kind and the note of time off. */
const [DAY, HOURS, KIND, NOTE] = [
  z.iso.date(),
  z.number().nullable().describe('The hours, when it is part of one day; null: whole days'),
  z.enum(TIME_OFF_KINDS),
  z.string().describe('What those who decide should know; only they and the person see it'),
];

/** Which time off is meant. */
const WHICH = z.uuid().describe('The id of the time off (read_people)');

/** Time off to ask for or to enter. */
const ADD = z.strictObject({
  person: z.string().min(1).max(300).describe('Whose, by the id read_people gives'),
  from: DAY,
  to: DAY.exactOptional().describe('The last day; left out: the first one'),
  hours: HOURS.default(null),
  kind: KIND.default('leave'),
  note: NOTE.default(''),
  ...AUTHOR,
});

/** Time off to change. */
const CHANGE = z
  .strictObject({ from: DAY, to: DAY, hours: HOURS, kind: KIND, note: NOTE })
  .exactPartial()
  .extend({ timeOff: WHICH, ...AUTHOR });

/** Time off to decide on. */
const DECIDE = z.strictObject({
  timeOff: WHICH,
  decision: z.enum(['approve', 'decline']),
  reason: z.string().default('').describe('Why it is declined, told to the person: a decline needs it'),
  ...AUTHOR,
});

/** Time off to take back. */
const WITHDRAW = z.strictObject({ timeOff: WHICH, ...AUTHOR });

/** What the history says of each step, before the days. */
const SAID: Readonly<Record<TimeOffAction, string>> = {
  'timeOff.ask': 'time off asked for',
  'timeOff.add': 'time off added',
  'timeOff.approve': 'time off approved',
  'timeOff.decline': 'time off declined',
  'timeOff.edit': 'time off changed',
  'timeOff.withdraw': 'time off withdrawn',
};

/** The days of time off in words: one, or the first and the last, and the hours of part of one. */
function daysSaid({ from, to, hours }: Pick<TimeOffSent, 'from' | 'to' | 'hours'>): string {
  if (hours !== null) return `${from}, ${String(hours)} h`;
  return from === to ? from : `${from} to ${to}`;
}

/** A step an agent makes: what it does, to which time off (null: it begins), and what the time off is then. */
interface Step {
  readonly action: TimeOffAction;
  readonly held: Pick<TimeOffEntry, 'id' | 'log'> | null;
  readonly off: TimeOffSent;
}

/** What the history says of the step: whose time off it is, what was done and the days. */
async function said(services: Services, { action, off }: Step): Promise<string> {
  const { people } = (await services.plan.last()).plan;
  const name = people.find(({ id }) => id === off.person)?.name ?? off.person;
  return `${name}: ${SAID[action]}, ${daysSaid(off)}`;
}

/** Keep the step, by the person the agent acts for. */
async function kept(
  services: Services,
  step: Step,
  { caller, ...sent }: Signing,
): Promise<{ readonly timeOff: TimeOffEntry }> {
  const { action, held, off } = step;
  const change = { ...(await signed(services, caller, { action, ...sent })), summary: await said(services, step) };
  const who = { asker: askerOf(caller), change };
  const asked = { id: held?.id ?? null, seen: held?.log?.length ?? 0, off };
  return { timeOff: await keepTimeOff(personSources(services), asked, who) };
}

/** Which time off is meant, and what is done to it. */
interface Meant extends Pick<Step, 'action'> {
  readonly id: string;
}

/** The kind a save sends: the one told, or any at all from one who is told none and may only take it back. */
function kindSent({ kind, person }: TimeOffEntry, action: Meant['action'], rights: Rights): TimeOffEntry['kind'] {
  const isTakenBack = action === 'timeOff.withdraw' && rights.mayFor('timeOff', 'delete', person);
  return kind ?? (isTakenBack ? 'leave' : undefined);
}

/**
 * The time off of this id as the plan holds it for the person the agent acts for, and what a save of it as it is sends:
 * one who may only take it back is told no kind of it, and it keeps its own.
 */
async function heldOf(services: Services, { id, action }: Meant, caller: Caller): Promise<Omit<Step, 'action'>> {
  const { plan } = await services.plan.last();
  const viewer = await viewerIn(services, caller);
  const held = planSeen(plan, viewer).timeOff.find((one) => one.id === id);
  const kind = held === undefined ? undefined : kindSent(held, action, viewer.rights);
  if (held === undefined || kind === undefined)
    throw new RefusedError(`No time off «${id}» among those that may be changed`);
  const { person, from, to, hours, note } = held;
  return { held, off: { person, from, to, hours, kind, note } };
}

/** Take a step on time off already there, with what it changes of it. */
async function onHeld(
  services: Services,
  { timeOff, ...why }: { readonly timeOff: string } & Signing,
  { action, changed }: Pick<Step, 'action'> & { readonly changed: Partial<TimeOffSent> },
): Promise<{ readonly timeOff: TimeOffEntry }> {
  const { held, off } = await heldOf(services, { id: timeOff, action }, why.caller);
  return kept(services, { action, held, off: { ...off, ...changed } }, why);
}

/** The tools of the time off. */
export const TIME_OFF: readonly Registering[] = [
  tool({
    ...{ name: 'add_time_off', title: 'Ask for time off or enter it', hints: ADDS, input: ADD },
    description:
      'Keeps time off in Vikha. For one who decides on that person’s time off it is entered and approved at once; ' +
      'anybody else asks for their own, or for one whose time off they may enter, and it waits for a decision. The answer’s state says which. Only approved ' +
      'time off takes hours from the person.',
    run: (services, { by, comment, person, from, to = from, hours, kind, note }, caller) => {
      const action = isArranging(caller.rights, 'timeOff.add', person)
        ? ('timeOff.add' as const)
        : ('timeOff.ask' as const);
      const off = { person, from, to, hours, kind, note };
      return kept(services, { action, held: null, off }, { caller, by, comment });
    },
  }),
  tool({
    ...{ name: 'change_time_off', title: 'Change time off', hints: CHANGES, input: CHANGE },
    description:
      'Changes the days, the hours, the kind or the note of approved time off and leaves the rest as it is. Only for ' +
      'one who may edit time off. Its history keeps what it was before.',
    run: (services, { by, comment, timeOff, ...changed }, caller) =>
      onHeld(services, { timeOff, caller, by, comment }, { action: 'timeOff.edit', changed }),
  }),
  tool({
    ...{ name: 'decide_time_off', title: 'Approve or decline time off', hints: CHANGES, input: DECIDE },
    description: 'Answers time off that waits for a decision. Only for one who may edit time off.',
    run: (services, { decision, reason, ...sent }, caller) =>
      onHeld(services, { ...sent, caller }, { action: `timeOff.${decision}`, changed: { reason } }),
  }),
  tool({
    ...{ name: 'withdraw_time_off', title: 'Take time off back', hints: CHANGES, input: WITHDRAW },
    description:
      'Takes back time off that waits or is approved: a person their own until its last day has passed, one who may ' +
      'edit time off anybody’s that is approved. It stays in the history.',
    run: (services, sent, caller) => onHeld(services, { ...sent, caller }, { action: 'timeOff.withdraw', changed: {} }),
  }),
];
