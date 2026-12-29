// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making, changing, bringing back and removing a role of the workspace: the save of «Roles» (GanttApp's onRoleSave).
 *
 * @remarks
 * A change carries the role as its form was opened on it, so nobody's change made meanwhile is saved over. A role moves
 * what everybody who has it may do, and a removed one its people, so the members and the roles are read again after it.
 */
import type { GanttAppProps, RoleTable, WorkspaceRole } from '../../../design-system/index.d.ts';
import { orReported } from './fallback.ts';
import { ConflictError, type ErrorReporter } from './ports.ts';

/** GanttApp's save of a role. */
export type OnRoleSave = NonNullable<GanttAppProps['onRoleSave']>;

/** The change as GanttApp tells it. */
type WindowRoleChange = Parameters<OnRoleSave>[1];

/** A role as its form has it. */
interface RoleForm extends Pick<WorkspaceRole, 'id' | 'from' | 'name'> {
  readonly can: RoleTable;
}

/** One change of a role as the server is asked for it: `seen` null for a new one, `to` who its people get. */
export interface RoleAsked {
  readonly role: RoleForm;
  readonly change: Pick<WindowRoleChange, 'action' | 'comment' | 'summary'> & {
    readonly seen: RoleForm | null;
    readonly to: string | null;
  };
}

/** The workspace's roles at the server. */
export interface RolesStore {
  /**
   * Make one change; resolves with the role after it, a removed one as it was.
   *
   * @remarks
   * Rejects with a {@link RoleChangedError} when the role is no longer what the form was opened on, with a
   * {@link RoleRefusedError} when the server names what is wrong, else with the reason to show.
   */
  change(asked: RoleAsked): Promise<WorkspaceRole>;
}

/** What is wrong with a change of a role: the kind, and the field of its form at fault; null for one that is not its maker's. */
export interface RoleRefusal {
  readonly kind: string;
  readonly field: string | null;
}

/** The server refused a change of a role, naming what is wrong; the message is its sentence. */
export class RoleRefusedError extends Error {
  override readonly name = 'RoleRefusedError';
  readonly refusal: RoleRefusal;

  constructor(message: string, refusal: RoleRefusal) {
    super(message);
    this.refusal = refusal;
  }
}

/** The role changed since its form was opened, with the one there now; null when there is none. */
export class RoleChangedError extends ConflictError {
  readonly now: WorkspaceRole | null;

  constructor(message: string, now: WorkspaceRole | null) {
    super(message);
    this.now = now;
  }
}

/** A refusal in the reader's own words, which GanttApp shows as they are (`final`). */
function refusalSaid(said: string, cause: unknown): Error {
  return Object.assign(new Error(said, { cause }), { final: true });
}

/** What the keeper works with: the store, the members and the roles read again, the reader's words, and where failures go. */
interface RolePorts {
  readonly store: RolesStore;
  readonly again: () => Promise<void>;
  /** The refusal in the reader's language; null for one there are no words for. */
  readonly said: (refusal: RoleRefusal) => string | null;
  readonly reporter: ErrorReporter;
}

/** The role as its form has it, with nothing the server works out by itself. */
function formOf({ id, from, name, can }: WorkspaceRole): RoleForm {
  return { id, ...(from === undefined ? {} : { from }), ...(name === undefined ? {} : { name }), can };
}

/** Makes the changes to the workspace's roles. */
export class RolesKeeper {
  readonly #ports: RolePorts;

  /** A keeper over these ports. */
  constructor(ports: RolePorts) {
    this.#ports = ports;
  }

  /**
   * Make the change GanttApp made of a role; resolves with the role as the server has it after it.
   *
   * @remarks
   * GanttApp says nothing of what a removed role was opened on: it hands over the role itself. Once it is kept, a failure to read the members again is reported and refuses nothing.
   *
   * @throws Error with the reason to show; one with `conflict` and `now` when the role changed since it was opened.
   */
  async save(role: WorkspaceRole, { action, seen, to, comment, summary }: WindowRoleChange): Promise<WorkspaceRole> {
    const opened = seen ?? (action === 'role.add' ? null : role);
    const change = { action, seen: opened && formOf(opened), to: to ?? null, comment, summary };
    const saved = await this.#ports.store.change({ role: formOf(role), change }).catch((error: unknown) => {
      throw this.#toldOf(error);
    });
    await orReported(this.#ports.again, this.#ports.reporter, { action: 'read the workspace’s roles again' });
    return saved;
  }

  /** The refusal in the reader's words where there are some, else as it came. */
  #toldOf(error: unknown): unknown {
    const said = error instanceof RoleRefusedError ? this.#ports.said(error.refusal) : null;
    return said === null ? error : refusalSaid(said, error);
  }
}
