// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's version and updates: read what the server runs, offer a reload when it runs a newer version than the
 * page or another build of the same one, and follow an update the person started until the page can reload onto the new
 * version.
 *
 * @remarks
 * The page's own version is the one it was built from (`version.txt`, put in by the build), so a page the browser
 * kept from before an upgrade knows it is older than the server from the first answer on. Between two releases every
 * build of the main line carries the same version, so there the commit tells the page from the server. Two commits have
 * no order, and the page is the one that is behind: it is the server that was updated, or taken back.
 * While an update restarts the app the server does not answer; those failures are expected and only the last one
 * is reported if the update is never seen to end.
 */
import { isNewer, type ChannelShown, type Release, type ServerUpdates } from '@vikha/domain';
import { hasEnded } from './version.ts';
import { orReported } from './fallback.ts';
import type { ErrorReporter } from './ports.ts';

/** The channel a copy updates on: released versions, or every build of the main line. */
type UpdateChannel = ChannelShown['value'];

/** The server's versions and updates (`/api/updates`). */
export interface UpdatesSource {
  /** What the server runs and how its updates stand; rejects when the server cannot be reached. */
  status(): Promise<ServerUpdates>;
  /** Start the update to the version; rejects with the server's reason when it refuses or fails. */
  start(version: string): Promise<void>;
  /** Have the server ask the releases now; rejects with its reason when they could not be read. */
  check(): Promise<ServerUpdates>;
  /** Keep the copy's update channel; rejects with the server's reason when it refuses. */
  choose(channel: UpdateChannel): Promise<void>;
  /** Turn the copy's night updates on or off; rejects with the server's reason when it refuses. */
  turnNight(isOn: boolean): Promise<void>;
}

/** Milliseconds between two looks at an update that runs. */
export const POLL_MS = 2000;

/** The most looks before an update that never ends is given up: ten minutes. */
export const MAX_POLLS = 300;

/** What following an update needs: the server, a wait, the page's reload, its redraw and the reporter. */
export interface Following {
  readonly source: UpdatesSource;
  readonly wait: (ms: number) => Promise<void>;
  readonly reload: () => void;
  /** Draw the page with this answer. */
  readonly draw: (updates: ServerUpdates) => void;
  readonly reporter: ErrorReporter;
}

/** The server's answer, or null once its failure is reported; a problem it names is reported too. */
export async function readUpdates(source: UpdatesSource, reporter: ErrorReporter): Promise<ServerUpdates | null> {
  const updates = await orReported(() => source.status(), reporter, { action: 'read the updates' });
  if (updates !== null && updates.problem !== null)
    reporter.report(new Error(updates.problem), { action: 'read the updates' });
  return updates;
}

/**
 * «Check for updates»: the server asks the releases now, and the page is drawn with what it found.
 *
 * @remarks
 * Rejects with the reason when the releases could not be read, so Settings says it; the server already reported it.
 */
async function checkUpdates(following: Pick<Following, 'source' | 'draw'>): Promise<void> {
  following.draw(await following.source.check());
}

/**
 * «Update channel»: the choice kept at the server, then the page drawn with the channel and what it offers now (#374).
 *
 * @remarks
 * Rejects with the reason when the choice was not kept, so Settings says it. Once kept, a failure to read what the
 * channel offers is reported and no refusal: the page shows it at its next read.
 */
async function chooseChannel(
  following: Pick<Following, 'source' | 'draw' | 'reporter'>,
  channel: UpdateChannel,
): Promise<void> {
  await following.source.choose(channel);
  const now = await readUpdates(following.source, following.reporter);
  if (now !== null) following.draw(now);
}

/** A build of Vikha: the product's version, and the short commit, empty when it was not built from one. */
type Build = Pick<ServerUpdates, 'current' | 'build'>;

/** An Edge build by the name its image and an update to it go by. */
function edgeName(build: string): string {
  return `edge-${build}`;
}

/** Whether the page is of the version the server runs, and built from another commit; false when either names none. */
function isOtherBuild(page: Build, server: Build): boolean {
  return page.current === server.current && page.build !== '' && server.build !== '' && page.build !== server.build;
}

/**
 * What the strip offers a reload onto: what the server runs, when it is newer than the page or another build of the
 * page's own version; else null.
 *
 * @remarks
 * Another build is named by its commit, as on the Edge channel; the notes are the release's, which the page has, so
 * none are offered with it.
 */
export function availableOver(page: Build, updates: ServerUpdates): Release | null {
  if (isOtherBuild(page, updates)) return { version: edgeName(updates.build), notesUrl: null };
  return isNewer(updates.current, page.current)
    ? { version: updates.current, notesUrl: updates.notesUrl ?? null }
    : null;
}

/** One look at a running update: true once it is over (the page reloads, or its end is drawn), else false. */
async function looked(following: Following, target: string, failures: unknown[]): Promise<boolean> {
  try {
    const updates = await following.source.status();
    if (target === updates.current || target === edgeName(updates.build)) {
      following.reload();
      return true;
    }
    following.draw(updates);
    return hasEnded(updates.update);
  } catch (error: unknown) {
    failures.push(error);
    return false;
  }
}

/**
 * Follow an update to the target until the server runs it (the page reloads) or the update ended without it.
 *
 * @remarks
 * Gives up after `MAX_POLLS` looks and reports why.
 */
export async function followUpdate(following: Following, target: string): Promise<void> {
  const failures: unknown[] = [];
  for (let polls = 0; polls < MAX_POLLS; polls += 1) {
    await following.wait(POLL_MS);
    if (await looked(following, target, failures)) return;
  }
  const last = failures.at(-1) ?? new Error(`the update to ${target} did not end`);
  following.reporter.report(last, { action: 'follow the update', target });
}

/**
 * Start the update to the newest release, then follow it; nothing when no newer release is offered.
 *
 * @remarks
 * A refusal or a failure to start is reported, and the page is drawn again with what the server says now.
 */
export async function startUpdate(following: Following, updates: ServerUpdates): Promise<void> {
  const target = updates.latest?.version;
  if (target === undefined) return;
  try {
    await following.source.start(target);
  } catch (error: unknown) {
    following.reporter.report(error, { action: 'start the update', target });
    const now = await readUpdates(following.source, following.reporter);
    if (now !== null) following.draw(now);
    return;
  }
  await followUpdate(following, target);
}

/** What a person does from «Updates». */
export interface UpdateActions {
  /** Start the update the server offers, when it offers one. */
  readonly onUpdate: () => void;
  /** Ask for a newer release now; rejects with the reason when the releases could not be read. */
  readonly onCheck: () => Promise<void>;
  /** Keep the copy's update channel; rejects with the reason when it was not kept. */
  readonly onChannel: (channel: UpdateChannel) => Promise<void>;
}

/** The actions of «Updates» over this server; `shown` gives its last answer, null before the first. */
export function updateActions(following: Following, shown: () => ServerUpdates | null): UpdateActions {
  return {
    onUpdate: () => {
      const updates = shown();
      if (updates !== null) void startUpdate(following, updates);
    },
    onCheck: () => checkUpdates(following),
    onChannel: (channel) => chooseChannel(following, channel),
  };
}
