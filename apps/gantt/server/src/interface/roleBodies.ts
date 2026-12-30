// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The body a role is saved by, checked: `POST /api/workspace/roles`.
 *
 * @remarks
 * What a role says of itself beside its name, its source and its ticks (`client`, `ready`) is read past; a kind, an act
 * or a reach there is not is refused, never left out in silence.
 */
import { ROLE_KINDS, type RoleAct, type RoleWhose } from '@vikha/domain';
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

/** A role as its form has it. */
const FORM = z.object({
  id: ROLE_ID.nullish(),
  from: ROLE_ID.nullish(),
  name: z.string().max(MAX_NAME).normalize('NFC').nullish(),
  can: ROLE_ROWS,
});

/** A role there is, as its form has it. */
const KEPT_FORM = FORM.extend({ id: ROLE_ID });

/** What is said of every change. */
const SAID = z.object({ summary: z.string().min(1).max(MAX_SUMMARY), comment: z.string().max(MAX_COMMENT) });

/** A change of a role there is, by what is done. */
const OPENED = SAID.extend({ seen: FORM });

/** The change of a role. */
const ROLE_SAVE = z.union([
  z.object({ role: FORM, change: SAID.extend({ action: z.literal('role.add') }) }),
  z.object({ role: KEPT_FORM, change: OPENED.extend({ action: z.literal('role.edit') }) }),
  z.object({ role: KEPT_FORM, change: OPENED.extend({ action: z.literal('role.back') }) }),
  z.object({ role: KEPT_FORM, change: OPENED.extend({ action: z.literal('role.remove'), to: ROLE_ID.nullable() }) }),
]);

/** What the form was opened over. */
function openedOver({ name, can }: z.infer<typeof FORM>): Extract<RoleAsked, { action: 'role.back' }>['seen'] {
  return { name: name ?? null, can };
}

/** The change as it is asked for. */
function askedOf(sent: z.infer<typeof ROLE_SAVE>): RoleAsked {
  const { role, change } = sent;
  if (change.action === 'role.add') {
    return { action: change.action, from: role.from ?? null, name: role.name ?? '', can: role.can };
  }
  const [id, seen] = [role.id ?? '', openedOver(change.seen)];
  if (change.action === 'role.edit') return { action: change.action, id, seen, name: role.name ?? '', can: role.can };
  return change.action === 'role.back'
    ? { action: change.action, id, seen }
    : { action: change.action, id, seen, to: change.to };
}

/** The change of a role, and what is said of it. */
export function roleSave(text: string): readonly [RoleAsked, Pick<RoleChange, 'summary' | 'comment'>] {
  const sent = read(ROLE_SAVE, text);
  const { summary, comment } = sent.change;
  return [askedOf(sent), { summary, comment }];
}
