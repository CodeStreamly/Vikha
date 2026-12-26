// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Each workspace of the copy as the server serves it: by the person who asks, an agent's credential or its address. */
import type { AgentWorkspaces, CredentialKind } from './application/accessPorts.ts';
import type { CopyWorkspaces } from './application/copyWorkspaces.ts';
import { WorkspaceSwitcher } from './application/switcher.ts';
import type { CopyWorkspace } from './application/workspace.ts';
import type { Addressed, WorkspaceAddresses } from './application/workspacePorts.ts';
import type { Services, ServedWorkspaces } from './interface/services.ts';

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

  /** Over these workspaces, each one's services made this way, found by an agent's credential or by an address. */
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

  /** The services of the workspace the agent's credential is of; null when no workspace keeps it. */
  async forCredential(kind: CredentialKind, digest: string): Promise<Services | null> {
    return this.#held(await this.#agents.of(kind, digest));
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
