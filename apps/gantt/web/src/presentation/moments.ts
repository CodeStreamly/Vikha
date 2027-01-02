// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The moments beside the plan's own as GanttApp takes them: when the version was built and its channel chosen, when a
 * client was let in and last called, when the copy's sign-in was set, passed and failed, when the agent key was made, when
 * all of the data was saved.
 *
 * @remarks
 * The server and the build tell them in UTC. GanttApp takes every moment for one on the workspace's clock and shows its
 * first ten characters as the day, so in UTC it would show the day before to who is ahead of it, past their midnight.
 */
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import { wallTimeOf } from '../domain/wallClock.ts';

/** GanttApp's props that hold such a moment. */
type Moments = Pick<GanttAppProps, 'version' | 'mcp' | 'googleSignIn' | 'agentKey'> & Saved;

/** When all of the data was last saved, and saving it now, for the copy's owner. */
type Saved = Pick<GanttAppProps, 'backupAt' | 'onBackup'>;

/** One of them that is there. */
type Shown<P extends keyof Moments> = NonNullable<Moments[P]>;

/** Where the page knows the workspace's zone from: its settings, for who may read them, and the plan, for everyone. */
type Placed = Partial<Pick<GanttAppProps, 'data' | 'workspaceSetup'>>;

/** The zone GanttApp takes the workspace for when neither names one. */
const USUAL_ZONE = 'Europe/Kyiv';

/** A moment in UTC on the workspace's clock. */
type Clock = (moment: string) => string;

/** What happened, its moment on the workspace's clock; nothing stays nothing. */
function stampedBy<T extends { readonly at?: string | null }>(clock: Clock, what: T | null | undefined): T | null {
  if (!what) return null;
  return what.at ? { ...what, at: clock(what.at) } : what;
}

/** The version, when it was built and its channel chosen on this clock. */
function versionBy(clock: Clock, version: Shown<'version'>): Shown<'version'> {
  const { builtAt, channel } = version;
  return {
    ...version,
    builtAt: builtAt === null ? null : clock(builtAt),
    ...(channel ? { channel: stampedBy(clock, channel) } : {}),
  };
}

/** The clients, when each was let in and last called on this clock. */
function clientsBy(clock: Clock, mcp: Shown<'mcp'>): Shown<'mcp'> {
  const clients = mcp.clients.map((client) => ({
    ...client,
    at: clock(client.at),
    ...(client.last ? { last: clock(client.last) } : {}),
  }));
  return { ...mcp, clients };
}

/** The sign-in, when it was set, passed and failed on this clock. */
function signInBy(clock: Clock, signIn: Shown<'googleSignIn'>): Shown<'googleSignIn'> {
  const { set, tested, failed } = signIn;
  return {
    ...signIn,
    ...{ set: stampedBy(clock, set), tested: stampedBy(clock, tested), failed: stampedBy(clock, failed) },
  };
}

/** The last saving of the data on this clock, and the one made now. */
function savedBy(clock: Clock, { backupAt, onBackup }: Saved): Saved {
  if (!onBackup) return {};
  const save = async (): ReturnType<typeof onBackup> => {
    const saved = await onBackup();
    return saved && { ...saved, at: clock(saved.at) };
  };
  return { backupAt: backupAt ? clock(backupAt) : null, onBackup: save };
}

/** The clock of the workspace these props are of. */
function clockOf({ workspaceSetup, ...drawn }: Placed): Clock {
  const named = workspaceSetup === 'unread' ? undefined : workspaceSetup?.tz;
  const zone = named ?? drawn.data?.sync?.timezone ?? USUAL_ZONE;
  return (moment) => wallTimeOf(moment, zone);
}

/** Those of the props that are there, each moment in them on the clock of the workspace the props are of. */
export function momentsIn(props: Moments & Placed): Moments {
  const { version, mcp, googleSignIn, agentKey } = props;
  const clock = clockOf(props);
  return {
    ...savedBy(clock, props),
    ...(version ? { version: versionBy(clock, version) } : {}),
    ...(mcp ? { mcp: clientsBy(clock, mcp) } : {}),
    ...(googleSignIn ? { googleSignIn: signInBy(clock, googleSignIn) } : {}),
    ...(agentKey ? { agentKey: { ...agentKey, set: stampedBy(clock, agentKey.set) } } : {}),
  };
}
