// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Why a change of a role is not kept: another's to give, changed since it was opened, or a field of its form is wrong. */
import type { AccessFinding } from '@vikha/domain';
import { ConflictError } from './conflict.ts';
import { FieldRefusedError } from './recording.ts';
import type { RoleTold } from './rolesTold.ts';

/** The field of a role's form at fault: the role itself, its name, the one it is copied from or replaced by, its ticks. */
type RoleField = 'id' | 'name' | 'from' | 'to' | 'can';

/**
 * What is wrong with a field: a name that is empty, long or another role's; a role that is not there, or is a client's
 * where the other is the team's; people left with none; a ready role to remove, one of the workspace's own to bring
 * back; what takes teams.
 */
type RoleRefusal = 'empty' | 'long' | 'name-taken' | 'gone' | 'mark' | 'ready' | 'own' | 'teams';

/** The words of each refusal. */
const REFUSED: Readonly<Record<RoleRefusal, string>> = {
  empty: 'A role needs a name',
  long: 'The name of a role is longer than 40 letters',
  'name-taken': 'Another role of this workspace has this name',
  gone: 'This workspace has no such role any more',
  mark: 'A client’s role gives way to a client’s, and a role of the team to one of the team',
  ready: 'A role that comes with Vikha is brought back, not removed',
  own: 'Only a role that comes with Vikha is brought back as it came',
  teams: 'This workspace keeps no teams yet, so no role reaches the people of one',
};

/** A role refused for one field of its form; what is wrong as a kind, beside the words. */
export class RoleRefusedError extends FieldRefusedError {
  readonly kind: RoleRefusal;

  /** The refusal of this kind, of this field of the form. */
  constructor(field: RoleField, kind: RoleRefusal) {
    super(field, REFUSED[kind]);
    this.kind = kind;
  }
}

/** A role removed while people have it, and nobody said which they get. */
export class RolePeopleLeftError extends FieldRefusedError {
  readonly kind = 'empty';
  /** How many people have it, those who left among them. */
  readonly people: number;

  /** The refusal over this many people. */
  constructor(people: number) {
    super('to', `People have this role (${String(people)}): say which they get instead`);
    this.people = people;
  }
}

/** A role that is no longer as the form was opened over, with the one there now; null when there is none. */
export class RoleChangedError extends ConflictError {
  readonly kind = 'changed';
  readonly now: RoleTold | null;

  /** The refusal, with the role as it is now. */
  constructor(now: RoleTold | null) {
    super('This role changed since you opened it. Look at it again, then make your change.');
    this.now = now;
  }
}

/** A change of a role that is not its maker's to make, with the first thing they do not have. */
export class RoleBeyondError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'RoleBeyondError';
  readonly kind = 'right';
  readonly of: AccessFinding;

  /** The refusal over this finding. */
  constructor(of: AccessFinding) {
    super('Nobody gives or takes away by a role what they do not have themselves');
    this.of = of;
  }
}
