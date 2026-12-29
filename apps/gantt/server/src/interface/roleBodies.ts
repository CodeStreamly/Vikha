// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The body a role is saved by, checked: `POST /api/workspace/roles`.
 *
 * @remarks
 * What a role says of itself beside its name, its source and its ticks (`client`, `ready`) is read past; a kind, an act
 * or a reach there is not is refused, never left out in silence. A kind ticked with any act is ticked to be seen too, as
 * the form's own tick does: nothing is done unseen.
 */
import { ROLE_KINDS, type RoleAct, type RoleRow, type RoleRows, type RoleWhose } from '@vikha/domain';
import { z } from 'zod';
import type { RoleChange } from '../application/ports.ts';
import type { RoleAsked } from '../domain/changingRoles.ts';
import { read } from './bodies.ts';

/** The longest name taken to be judged, the longest summary and the longest reason. */
const [MAX_NAME, MAX_SUMMARY, MAX_COMMENT] = [400, 4000, 2000];

/** The id of a role. */
export const ROLE_ID = z.string().min(1).max(64);

/** The acts and the reaches there are. */
const ACTS = ['see', 'create', 'change', 'delete', 'decide'] as const satisfies readonly RoleAct[];
const REACHES = ['all', 'projects', 'people', 'own'] as const satisfies readonly RoleWhose[];

/** The rows ticked, by kind. */
export const ROLE_ROWS = z.partialRecord(
  z.enum(ROLE_KINDS.map(({ id }) => id)),
  z.strictObject({ do: z.array(z.enum(ACTS)).max(ACTS.length), whose: z.enum(REACHES) }),
);

/** What a role's form holds of it: the role it is a copy of, its name and its rows. */
const HELD = { from: ROLE_ID.nullish(), name: z.string().max(MAX_NAME).normalize('NFC').nullish(), can: ROLE_ROWS };

/** What is said of every change. */
const SAID = z.object({ summary: z.string().min(1).max(MAX_SUMMARY), comment: z.string().max(MAX_COMMENT) });

/** A role as its form has it, and one there is. */
const [FORM, KEPT_FORM] = [z.object({ id: ROLE_ID.nullish(), ...HELD }), z.object({ id: ROLE_ID, ...HELD })];

/** A change of a role there is, by what is done. */
const OPENED = SAID.extend({ seen: FORM });

/** A role there is, and what its form was opened over. */
function openedAs(
  { id }: z.infer<typeof KEPT_FORM>,
  { seen: { name, can } }: z.infer<typeof OPENED>,
): Omit<Extract<RoleAsked, { action: 'role.back' }>, 'action'> {
  return { id, seen: { name: name ?? null, can } };
}

/** A change of a role as it is asked for, and what is said of it. */
type Save = readonly [RoleAsked, Said];

/** The rows with seeing first among the acts of each kind that has any. */
function seeing(can: RoleRows): RoleRows {
  const seen = ({ do: acts, whose }: RoleRow): RoleRow => ({ do: [...new Set<RoleAct>(['see', ...acts])], whose });
  return Object.fromEntries(Object.entries(can).map(([kind, row]) => [kind, row.do.length === 0 ? row : seen(row)]));
}

/** What is said of a change. */
type Said = Pick<RoleChange, 'summary' | 'comment'>;

/** What the page sends of a change. */
const saidOf = ({ summary, comment }: Said): Said => ({ summary, comment });

/** What a role's form asks for: its name, empty where none is sent, and its rows. */
const formOf = ({ name, can }: z.infer<typeof FORM>): { readonly name: string; readonly can: RoleRows } => ({
  name: name ?? '',
  can: seeing(can),
});

/** The change of a role as it is asked for, by what is done, and what is said of it. */
const ROLE_SAVE = z.union([
  z
    .object({ role: FORM, change: SAID.extend({ action: z.literal('role.add') }) })
    .transform(({ role, change }): Save => [
      { action: change.action, from: role.from ?? null, ...formOf(role) },
      saidOf(change),
    ]),
  z
    .object({ role: KEPT_FORM, change: OPENED.extend({ action: z.literal('role.edit') }) })
    .transform(({ role, change }): Save => [
      { ...openedAs(role, change), action: change.action, ...formOf(role) },
      saidOf(change),
    ]),
  z
    .object({ role: KEPT_FORM, change: OPENED.extend({ action: z.literal('role.back') }) })
    .transform(({ role, change }): Save => [{ ...openedAs(role, change), action: change.action }, saidOf(change)]),
  z
    .object({ role: KEPT_FORM, change: OPENED.extend({ action: z.literal('role.remove'), to: ROLE_ID.nullable() }) })
    .transform(({ role, change }): Save => [
      { ...openedAs(role, change), action: change.action, to: change.to },
      saidOf(change),
    ]),
]);

/** The change of a role, and what is said of it. */
export function roleSave(text: string): Save {
  return read(ROLE_SAVE, text);
}
