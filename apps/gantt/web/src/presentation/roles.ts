// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** «Roles» as GanttApp's props: the save of one, and why it was refused in the words of the design system. */
import { RolesKeeper, type OnRoleSave, type RoleRefusal, type RolesStore } from '../application/roles.ts';
import type { ErrorReporter } from '../application/ports.ts';
import type { TeamHere } from './members.ts';

/** The part of the design system that says a refusal in the viewer's language. */
type RoleWords = Pick<Window['Vikha'], 'GanttI18n' | 'GanttSettings'>;

/** The design system's sentence for each refusal of a field, by the field and the kind. */
const SAID: Readonly<Record<string, string>> = {
  'name empty': 'roles.err.name',
  'name name-taken': 'roles.err.taken',
  'from gone': 'roles.err.from',
  'to empty': 'access.pickRole',
};

/** The refusal in the viewer's language; null for one the design system has no sentence for. */
export function roleRefusal(words: RoleWords, { kind, field }: RoleRefusal): string | null {
  const key = kind === 'right' ? 'roles.err.over' : SAID[`${field ?? ''} ${kind}`];
  return key === undefined ? null : words.GanttI18n.make(words.GanttSettings.load().lang).t(key);
}

/** What saving a role goes through: the server's roles, the design system's words, and where failures go. */
interface RoleSaving {
  readonly store: RolesStore;
  readonly words: RoleWords;
  readonly reporter: ErrorReporter;
}

/** GanttApp's save of a role, «Team and access» read again after it. */
export function roleSaving(
  team: Pick<TeamHere, 'again'>,
  { store, words, reporter }: RoleSaving,
): { onRoleSave: OnRoleSave } {
  const again = async (): Promise<void> => {
    (await team.again())();
  };
  const keeper = new RolesKeeper({ store, again, said: (refusal) => roleRefusal(words, refusal), reporter });
  return { onRoleSave: (role, change) => keeper.save(role, change) };
}
