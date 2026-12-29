// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a role of the workspace's own may be called: something seen, not too long, and unlike the name of any other. */
import type { Role } from '@vikha/domain';
import { RoleRefusedError } from './roleRefusals.ts';

/** The longest name of a role. */
const MAX_NAME = 40;

/** What two names are compared by: how they look, whatever their letter case, their spaces and what is not drawn. */
function lookOf(name: string): string {
  return name
    .normalize('NFKC')
    .replace(/\p{DI}/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
}

/** The name as it is kept: refused when nothing of it is seen, when it is too long, or when it looks like another role's. */
export function nameKept(roles: readonly Role[], asked: string, id: string | null): string {
  const [name, look] = [asked.trim(), lookOf(asked)];
  if (look === '') throw new RoleRefusedError('name', 'empty');
  if (name.length > MAX_NAME) throw new RoleRefusedError('name', 'long');
  const isTaken = roles.some((role) => role.id !== id && role.name !== null && lookOf(role.name) === look);
  if (isTaken) throw new RoleRefusedError('name', 'name-taken');
  return name;
}
