// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Following what a person may see: a mark of it each time it changes, and nothing else.
 *
 * @remarks
 * The mark (`domain/seenMark.ts`) is read again each time the feed says something may have changed in the workspace: a
 * change the person may not see leaves their mark as it was, and they are told nothing. Changes heard while a mark is
 * being read are read once more after it, together.
 */
import { clientsSeen } from '../domain/clientsSeen.ts';
import { seenMark } from '../domain/seenMark.ts';
import { roleIn, type WorkspaceSettings } from '../domain/workspace.ts';
import type { AgentKeys } from './agentKeyPorts.ts';
import type { Rights } from '../domain/rights.ts';
import { viewerOf } from './author.ts';
import type { Connections } from './connections.ts';
import type { ChangeFeed, Clock, Secrets, SettingsStore } from './ports.ts';
import type { PlanService } from './refresh.ts';
import type { TeamAccess } from './teamAccess.ts';
import type { CopyWorkspace } from './workspace.ts';
import { problemsIn, workspaceView } from './workspaceView.ts';

/** What the marks are read from, the feed that says when, and what digests them. */
interface ChangeSources {
  readonly workspace: Pick<CopyWorkspace, 'held' | 'parts' | 'team' | 'settled'>;
  readonly plans: Pick<PlanService, 'last'>;
  readonly settings: Pick<SettingsStore, 'read'>;
  readonly team: Pick<TeamAccess, 'members' | 'roles'>;
  readonly connections: Pick<Connections, 'list'>;
  readonly agentKeys: Pick<AgentKeys, 'kept'>;
  readonly clock: Pick<Clock, 'today'>;
  readonly feed: ChangeFeed;
  readonly secrets: Pick<Secrets, 'digest'>;
}

/**
 * Who follows: their rights read again for each mark (null: they may not follow any more), the email they are known by
 * (null: the copy's owner), and the mark they hold.
 */
interface Follower {
  readonly rights: () => Promise<Rights | null>;
  readonly email: string | null;
  readonly held: string | null;
}

/** The marks of what a person may see in one workspace. */
export class ChangesService {
  readonly #sources: ChangeSources;

  /** Marks over these sources; nothing is read yet. */
  constructor(sources: ChangeSources) {
    this.#sources = sources;
  }

  /**
   * The follower's mark now, unless they hold it already, then each one unlike the last, until `stop` or the server's
   * closing; null, and the end, once they may not follow any more or the workspace is deleted.
   *
   * @remarks
   * The feed is heard before the first mark is read, so a change made meanwhile is never missed.
   */
  async *marks(
    { held, ...follower }: Follower,
    stop: AbortSignal,
  ): AsyncGenerator<string | null, undefined, undefined> {
    const { feed, workspace } = this.#sources;
    const followed = workspace.held();
    if (followed === null) return yield null;
    const over = AbortSignal.any([stop, feed.closing]);
    let changed = Promise.withResolvers<null>();
    const heard = (): void => {
      changed.resolve(null);
    };
    const leave = feed.hear(followed.id, heard);
    over.addEventListener('abort', heard);
    try {
      for (let told = held; !over.aborted; await changed.promise) {
        changed = Promise.withResolvers<null>();
        const mark = await this.#mark(follower);
        if (mark !== told) yield mark;
        if (mark === null) return;
        told = mark;
      }
    } finally {
      leave();
    }
  }

  /**
   * The mark of what the follower may see now; null when they may not follow any more or the workspace is deleted.
   *
   * @remarks
   * A change of the workspace's settings is heard as soon as it is kept, a moment before this server holds it, so the
   * mark waits until it does.
   */
  async #mark({ rights, email }: Pick<Follower, 'rights' | 'email'>): Promise<string | null> {
    const { workspace, plans, settings, team, connections, clock, secrets } = this.#sources;
    await workspace.settled();
    const [allowed, held] = [await rights(), workspace.held()];
    if (allowed === null || held === null) return null;
    const shown = {
      name: held.name,
      logo: held.settings.logo ?? null,
      built: await plans.last(),
      today: clock.today(),
      settings: await settings.read(),
      workspace: await workspaceView(workspace, { rights: allowed, email }),
      problems: problemsIn(workspace),
      members: await team.members(),
      roles: await team.roles(),
      connections: clientsSeen(await connections.list(), { rights: allowed, email }),
      agentKey: await this.#keyMark(held.settings, email),
    };
    return seenMark(shown, await viewerOf(workspace, { rights: allowed }), (text) => secrets.digest(text));
  }

  /** The mark of the agent key kept, read for the workspace's owner alone: nobody else is shown the key's part. */
  async #keyMark(settings: WorkspaceSettings, email: string | null): Promise<string | null> {
    if (email === null || roleIn(settings, email) !== 'owner') return null;
    return (await this.#sources.agentKeys.kept())?.mark ?? null;
  }
}
