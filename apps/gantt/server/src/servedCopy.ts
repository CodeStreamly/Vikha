// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Each workspace of the copy as the server serves it: by the person who asks, an agent's key or its address. */
import type { AgentWorkspaces } from './application/accessPorts.ts';
import { WorkspaceSwitcher } from './application/switcher.ts';
import type { Addressed, WorkspaceAddresses } from './application/workspacePorts.ts';
import type { Services, ServedWorkspaces } from './interface/services.ts';
import type { Kysely } from 'kysely';
import type { Parts } from './application/copyParts.ts';
import { CopyWorkspaces } from './application/copyWorkspaces.ts';
import type { OwnSignIn } from './application/ownSignIn.ts';
import type { ChangeFeed, ErrorReporter } from './application/ports.ts';
import type { RateService } from './application/rates.ts';
import { CopyWorkspace } from './application/workspace.ts';
import { accountsOver, membersOf, teamOver } from './copySignIn.ts';
import type { Workspace } from './domain/workspace.ts';
import { settle, tasksRoot, type Env } from './environment.ts';
import { DbBelonging } from './infrastructure/database/belonging.ts';
import { forgottenWith, heldStoresOver } from './infrastructure/database/heldStores.ts';
import type { Database } from './infrastructure/database/schema.ts';
import { DbSeats } from './infrastructure/database/seats.ts';
import { DbVisits } from './infrastructure/database/visits.ts';
import { STUDIO } from './infrastructure/demo/content.ts';
import { SystemMoment } from './infrastructure/secrets.ts';
import { WorkspaceFolders } from './infrastructure/workspaceFolders.ts';
import { logLine } from './interface/log.ts';
import { partsFor } from './parts.ts';

/** What the copy's workspaces share beside its database: its own sign-in client, the rates, its changes, where failures go. */
interface CopyHas {
  readonly own: OwnSignIn;
  readonly rates: RateService;
  readonly feed: ChangeFeed;
  readonly reporter: ErrorReporter;
}

/**
 * The copy's workspaces over its database: its first settled at the start (`settle`), with the task copy an older copy
 * kept moved into its folder; the others opened as requests name them, the environment speaking for none of them.
 */
export async function copyOver(given: Env, db: Kysely<Database>, has: CopyHas): Promise<CopyWorkspaces> {
  const { own, rates, feed, reporter } = has;
  const { store, workspace } = await settle(given, db);
  const folders = new WorkspaceFolders(tasksRoot(given));
  if (workspace !== null) folders.moveOldTasks(workspace.id);
  const filed = { text: null };
  const accounts = accountsOver(given, own);
  const stores = heldStoresOver(db);
  const ground = { env: given, db, store, storesOf: stores.of, folders, accounts, rates, reporter, filed };
  const belonging = new DbBelonging(db);
  const deps = {
    ...{ store, feed, reporter, moment: new SystemMoment() },
    belonging,
    files: forgottenWith(folders, stores),
    demo: STUDIO,
    members: membersOf(db),
    partsOf: (held: Workspace | null) => partsFor({ ...ground, isFirst: true }, held),
    say: logLine.bind(null, 'info'),
  };
  const first = await CopyWorkspace.open(deps, workspace);
  const besideParts = (held: Workspace | null): Promise<Parts> => partsFor({ ...ground, isFirst: false }, held);
  const beside = { ...deps, partsOf: besideParts, isBeside: true };
  const open = (opened: Workspace | null): Promise<CopyWorkspace> => CopyWorkspace.open(beside, opened);
  const teamOf = teamOver(given, { own, reporter }, deps.members);
  const kept = { store, belonging, visits: new DbVisits(db), seats: new DbSeats(db) };
  return new CopyWorkspaces(first, { ...kept, open, teamOf });
}

/**
 * The services of each workspace the copy serves, made for each request.
 *
 * @remarks
 * Services keep no state of their own (the workspace held, its parts and the database keep it), so the ones made for
 * one request act as any made for another.
 */
export class ServedCopy implements ServedWorkspaces {
  readonly #workspaces: CopyWorkspaces;
  readonly #make: (workspace: CopyWorkspace) => Services;
  readonly #agents: AgentWorkspaces;
  readonly #addresses: WorkspaceAddresses;
  readonly switcher: WorkspaceSwitcher;

  /** Over these workspaces, each one's services made this way, found by an agent's key or by an address. */
  constructor(
    workspaces: CopyWorkspaces,
    make: (workspace: CopyWorkspace) => Services,
    { agents, addresses }: { readonly agents: AgentWorkspaces; readonly addresses: WorkspaceAddresses },
  ) {
    this.#workspaces = workspaces;
    this.#make = make;
    this.#agents = agents;
    this.#addresses = addresses;
    this.switcher = new WorkspaceSwitcher(workspaces);
  }

  /** The services of the copy's first workspace. */
  first(): Services {
    return this.#make(this.#workspaces.first());
  }

  /** The services of the workspace a person's request is served from (`CopyWorkspaces.forPerson`). */
  async forPerson(email: string, asked: string | null): Promise<Services> {
    return this.#make(await this.#workspaces.forPerson(email, asked));
  }

  /** The workspace this address leads to, with the one it has now; null when no workspace has or had it. */
  async at(address: string): Promise<Addressed | null> {
    return this.#addressed(await this.#addresses.idAt(address));
  }

  /** The workspace anybody came into last, else the oldest; null when the copy holds none. */
  async enteredLast(): Promise<Addressed | null> {
    return this.#addressed(await this.#addresses.enteredLast());
  }

  /** The services of the workspace with this id; null when there is none by it. */
  of(id: string): Promise<Services | null> {
    return this.#held(id);
  }

  /** The services of the workspace the agent key is of; null when no workspace keeps it. */
  async forKey(digest: string): Promise<Services | null> {
    return this.#held(await this.#agents.of(digest));
  }

  /** The services of the workspace AI clients register in: the copy's first, else its oldest. */
  async registry(): Promise<Services> {
    const first = this.first();
    return first.workspace.isEmpty() ? ((await this.#held(await this.#agents.oldest())) ?? first) : first;
  }

  /** The workspace with this id, by its name and address now; null for none. */
  async #addressed(id: string | null): Promise<Addressed | null> {
    const held = id === null ? null : ((await this.#workspaces.of(id))?.held() ?? null);
    return held === null ? null : { id: held.id, name: held.name, address: held.address };
  }

  /** The services of the workspace with this id; null for none. */
  async #held(id: string | null): Promise<Services | null> {
    const held = id === null ? null : await this.#workspaces.of(id);
    return held === null ? null : this.#make(held);
  }
}
