// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * All of the copy's data at the local server (`GET`, `POST` and `PUT /api/backup`,
 * `apps/gantt/server/src/interface/backups.ts`) as the page's BackupSource.
 */
import type { BackupSource, BackupTold } from '../application/backup.ts';
import {
  answered,
  bodyOf,
  failureOf,
  fieldOf,
  holds,
  isTextOrNull,
  jsonRequest,
  readRequest,
  type Reply,
} from './serverAnswer.ts';

/** What of fetch's response a file is read from. */
interface FileReply extends Reply {
  readonly headers: { get(name: string): string | null };
  readonly body: ReadableStream<Uint8Array> | null;
}

/** The server's answer about the last time. */
interface Last {
  backup: unknown;
  error?: string;
}

/** Whether this tells all there is to tell of a file: when it was made, how long it is and how much is in it. */
function isTold(told: unknown): told is BackupTold {
  const counts = ['bytes', 'items', 'payments', 'people'].map((key) => fieldOf(told, key));
  return typeof fieldOf(told, 'at') === 'string' && counts.every((count) => typeof count === 'number');
}

/** A request about the data: its method, its headers and, of the one that tells a moment, its JSON body. */
interface Asked {
  method: 'GET' | 'POST' | 'PUT';
  headers: Record<string, string>;
  body?: string;
}

/**
 * GET /api/backup says when the data was last saved, POST /api/backup makes a file of it now, PUT /api/backup tells the
 * moment of a file the person has.
 */
export function httpBackup(fetchFn: (input: string, init: Asked) => Promise<FileReply>): BackupSource {
  return {
    last: async () => {
      const { backup } = await answered(await fetchFn('/api/backup', readRequest('GET')), holds<Last>('backup'));
      const at = fieldOf(backup, 'at');
      return isTextOrNull(at) ? { at } : null;
    },
    make: async () => {
      const reply = await fetchFn('/api/backup', readRequest('POST'));
      if (!reply.ok) throw failureOf(reply.status, await bodyOf(reply));
      const told: unknown = JSON.parse(reply.headers.get('X-Vikha-Backup') ?? 'null');
      if (!isTold(told) || reply.body === null) throw failureOf(reply.status, null);
      return { told, content: reply.body };
    },
    kept: async (at) => {
      await answered(await fetchFn('/api/backup', jsonRequest('PUT', { at })), holds<Last>('backup'));
    },
  };
}
