// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's AI, automations, public holidays, where problems go and the settings its environment sets, as the server answers them
 * (`apps/gantt/server/src/common/workspaceSettings.ts`), narrowed from `unknown`; `httpWorkspaceView.ts` reads the rest.
 */
import {
  FIXED_PARTS,
  type FixedPart,
  type PublicHoliday,
  type WorkspaceAi,
  type WorkspaceAutomation,
  type WorkspaceHolidays,
  type WorkspaceProblems,
} from '@vikha/domain';
import { everyOf, fieldOf, oneOf, textOf } from './serverAnswer.ts';

/** The value under the key as `read` takes it; undefined when it is absent, null when `read` does not take it. */
function pickOf<T>(value: unknown, key: string, read: (given: unknown) => T | null): T | null | undefined {
  const given = fieldOf(value, key);
  return given === undefined ? undefined : read(given);
}

/** The key with its value when the value is given; nothing when it is undefined. */
function setOf<K extends string, T>(key: K, given: T | undefined): Partial<Record<K, T>> {
  const set: Partial<Record<K, T>> = {};
  if (given !== undefined) set[key] = given;
  return set;
}

/** A reader of one of these. */
const among =
  <T extends string>(known: readonly T[]) =>
  (given: unknown): T | null =>
    oneOf(known, given);

/** The AI's model and effort a value holds; null when one is something else. */
function tuningOf(value: unknown): Pick<WorkspaceAi, 'model' | 'effort'> | null {
  const model = pickOf(value, 'model', among<NonNullable<WorkspaceAi['model']>>(['fable', 'opus', 'sonnet', 'haiku']));
  const effort = pickOf(
    value,
    'effort',
    among<NonNullable<WorkspaceAi['effort']>>(['low', 'medium', 'high', 'xhigh', 'max']),
  );
  return model === null || effort === null ? null : { ...setOf('model', model), ...setOf('effort', effort) };
}

/** The AI's guide, proposals from meetings and who sees its sessions, as a value holds them; null when one is not. */
function habitsOf(value: unknown): Pick<WorkspaceAi, 'guide' | 'meetings' | 'sessions'> | null {
  const guide = pickOf(value, 'guide', (given) => (typeof given === 'string' ? given : null));
  const isProposing = pickOf(value, 'meetings', (given) => (typeof given === 'boolean' ? given : null));
  const sessions = pickOf(value, 'sessions', among<NonNullable<WorkspaceAi['sessions']>>(['team', 'own']));
  if (guide === null || isProposing === null || sessions === null) return null;
  return { ...setOf('guide', guide), ...setOf('meetings', isProposing), ...setOf('sessions', sessions) };
}

/** The AI's settings a value holds, null for none; undefined when it is not them. */
export function aiOf(value: unknown): WorkspaceAi | null | undefined {
  if (value === null) return null;
  const [on, tuning, habits] = [fieldOf(value, 'on'), tuningOf(value), habitsOf(value)];
  if (typeof on !== 'boolean' || fieldOf(value, 'provider') !== 'anthropic') return undefined;
  return tuning === null || habits === null ? undefined : { on, provider: 'anthropic', ...tuning, ...habits };
}

/** A text or null under the key; undefined when it is neither. */
function nameOf(value: unknown, key: string): string | null | undefined {
  const given = fieldOf(value, key);
  return typeof given === 'string' || given === null ? given : undefined;
}

/** The texts an automation names (its id, template, kind and project), each a text or null; null when one is neither. */
function namesOf(value: unknown): Pick<WorkspaceAutomation, 'id' | 'template' | 'kind' | 'project'> | null {
  const [id, template, kind, project] = [
    nameOf(value, 'id'),
    nameOf(value, 'template'),
    nameOf(value, 'kind'),
    nameOf(value, 'project'),
  ];
  if (id === undefined || template === undefined || kind === undefined || project === undefined) return null;
  return { id, template, kind, project };
}

/** One automation a value holds; null when it is not one. */
function automationOf(value: unknown): WorkspaceAutomation | null {
  const names = namesOf(value);
  const on = fieldOf(value, 'on');
  const trigger = oneOf(['weekly', 'daily', 'problem'], fieldOf(value, 'trigger'));
  const action = oneOf(['draftReport', 'digest', 'remind', 'task'], fieldOf(value, 'action'));
  const channel = oneOf(['inapp', 'mail', 'slack'], fieldOf(value, 'channel'));
  if (names === null || typeof on !== 'boolean') return null;
  if (trigger === null || action === null || channel === null) return null;
  return { ...names, on, trigger, action, channel };
}

/** The automations a value lists; null when it is not them. */
export function automationsOf(value: unknown): WorkspaceAutomation[] | null {
  return everyOf(value, automationOf);
}

/** The settings the environment sets a value names; null when it is not them. */
export function fixedOf(value: unknown): FixedPart[] | null {
  return everyOf(value, (part) => oneOf(FIXED_PARTS, part));
}

/** Where problems go a value names, with the chosen address; null when it is not one. */
export function problemsOf(value: unknown): WorkspaceProblems | null {
  const to = oneOf(['github', 'link', 'email', 'off'], fieldOf(value, 'to'));
  const [link, email] = [fieldOf(value, 'link'), fieldOf(value, 'email')];
  if (to === 'link') return typeof link === 'string' ? { to, link } : null;
  if (to === 'email') return typeof email === 'string' ? { to, email } : null;
  return to === null ? null : { to };
}

/** A day off a value holds, when it has a date and a name. */
function dayOffOf(value: unknown): PublicHoliday | null {
  const [date, name] = [textOf(value, 'date'), textOf(value, 'name')];
  return date === null || name === null ? null : { date, name };
}

/** The public holidays a value holds: the country, the days worked on and the days added; null when it does not. */
export function holidaysOf(value: unknown): WorkspaceHolidays | null {
  const country = textOf(value, 'country');
  const off = everyOf(fieldOf(value, 'off'), (date) => (typeof date === 'string' ? date : null));
  const own = everyOf(fieldOf(value, 'own'), dayOffOf);
  return country === null || off === null || own === null ? null : { country, off, own };
}
