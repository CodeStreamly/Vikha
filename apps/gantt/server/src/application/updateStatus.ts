// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What Settings is told of the copy's updates, what the service works with, and a read that may fail with its reason. */
import type { ChannelShown, NightShown, UpdateShown } from '@vikha/domain';
import type { ChannelChoice } from './channels.ts';
import type { BuildFeed, Clock, NightLog, ReleaseTimes, SettingsStore, Updater } from './ports.ts';
import { messageOf } from './refresh.ts';

/** How this copy is updated: by the button (it has an updater) or by a command run in its folder. */
type UpdateWay = 'button' | 'command';

/** A release, its notes, and whether it needs a person's steps. */
export interface Release {
  readonly version: string;
  readonly notesUrl: string;
  readonly manual: boolean;
}

/** What Settings shows about this copy's version and its updates. */
export interface UpdateStatus {
  /** The version running. */
  readonly current: string;
  /** The short commit it was built from; empty when not built from one. */
  readonly build: string;
  /** When its image was built (ISO 8601); empty when not built as an image. */
  readonly builtAt: string;
  /** The running release's notes. */
  readonly notesUrl: string;
  readonly by: UpdateWay;
  /** What the channel offers: a newer release, or on Edge a newer edge build; else null. */
  readonly latest: Release | null;
  /** The guide to updating by command. */
  readonly guideUrl: string;
  readonly update: UpdateShown;
  /** Night updates; null for a copy updated by command. */
  readonly night: NightShown | null;
  /** The update channel; null for a copy updated by command. */
  readonly channel: ChannelShown | null;
  /** What could not be read, readable; null when everything was. */
  readonly problem: string | null;
}

/**
 * The running copy, where releases' notes (the version appended) and commits (the short commit appended) are, and the
 * guide to updating.
 */
export interface RunningCopy {
  readonly version: string;
  readonly build: string;
  readonly builtAt: string;
  readonly notesBase: string;
  readonly commitBase: string;
  readonly guideUrl: string;
}

/**
 * A copy's button: its updater, the night updates it started, the copy's own word on them (null: none), the shared
 * settings, when releases came out, the team's clock, its channel and the builds published.
 */
export interface ButtonCopy {
  readonly updater: Updater;
  readonly channel: ChannelChoice;
  readonly builds: BuildFeed;
  readonly log: NightLog;
  readonly isOnByCopy: boolean | null;
  readonly settings: SettingsStore;
  readonly times: ReleaseTimes;
  readonly clock: Clock;
}

/** A value, or the reason it could not be read. */
export type Read<T> = { readonly value: T } | { readonly problem: string };

/** The value read, or the fallback. */
export function valueOf<T>(read: Read<T>, fallback: T): T {
  return 'value' in read ? read.value : fallback;
}

/** What the read gives, or why it could not be read: the reason after what is unknown. */
export async function readOf<T>(read: () => Promise<T>, unknown: string): Promise<Read<T>> {
  try {
    return { value: await read() };
  } catch (error: unknown) {
    return { problem: `${unknown}: ${messageOf(error)}` };
  }
}
