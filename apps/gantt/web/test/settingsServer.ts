// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The server's shared settings for the tests of a page that stays open: a version, refused when it is stale. */
import { ConflictError, type SettingsDocument, type SettingsStore } from '../src/application/ports.ts';
import { makeShared } from './fixtures.ts';

/** The server's settings, and what a test does to them. */
interface SettingsServer {
  readonly store: SettingsStore;
  /** Someone else saves these. */
  readonly change: (settings: SettingsDocument) => void;
  /** The next save fails with this. */
  readonly failNext: (failure: Error) => void;
  /** The settings kept now. */
  readonly kept: () => SettingsDocument;
}

/** A server that keeps the default settings at version 1. */
export function makeSettingsServer(): SettingsServer {
  let [kept, version, failure]: [SettingsDocument, number, Error | null] = [makeShared(), 1, null];
  const change = (settings: SettingsDocument): void => {
    kept = settings;
    version += 1;
  };
  const store: SettingsStore = {
    read: () => Promise.resolve({ settings: kept, version }),
    save: async (settings, over) => {
      const refusal = failure ?? (over === version ? null : new ConflictError('The settings changed'));
      failure = null;
      if (refusal !== null) throw refusal;
      change(settings);
      return version;
    },
  };
  return {
    store,
    change,
    failNext: (next) => {
      failure = next;
    },
    kept: () => kept,
  };
}
