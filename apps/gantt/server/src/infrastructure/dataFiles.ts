// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Files of all the copy's data, made by pg_dump in the form of the copy's nightly dumps (`deploy/compose.yaml`), so
 * `scripts/restore.sh` brings back either (#260).
 *
 * @security the copy's whole data and its database's password - the password is never among pg_dump's arguments, which
 * any process of the machine may read, and the file has no name on the disk by the time it is read
 */
import { execFile } from 'node:child_process';
import { mkdtemp, open, rm, type FileHandle } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DataFile, DataFiles } from '../application/backup.ts';

/** The longest pg_dump may take, in milliseconds: under the five minutes a hosted copy's request may last. */
const LONGEST = 240_000;

/**
 * How long pg_dump waits for a table, in milliseconds.
 *
 * @remarks
 * It takes every table before it reads any and holds those it has, so while it waits for one that a migration changes,
 * the next change of the others waits for it. With no limit it would stand there until {@link LONGEST}.
 */
const FOR_A_TABLE = 10_000;

/** What PostgreSQL says of a table pg_dump was not given in time: it waits by a limit on the statement that asks. */
const NOT_GIVEN = 'canceling statement due to statement timeout';

/** The most of a file read at once, in bytes. */
const PIECE = 65_536;

/** How pg_dump is run: its command, and the longest it may take in milliseconds. */
interface Running {
  readonly command: string;
  readonly longest: number;
}

/** One run of it, stopped once the signal is aborted. */
interface Run extends Running {
  readonly signal: AbortSignal;
}

/** What pg_dump is told of the database: its address without the password, and the environment that holds it. */
interface Told {
  readonly address: string;
  readonly env: NodeJS.ProcessEnv;
}

/** The database at this URL as pg_dump is told of it. */
function toldOf(url: string): Told {
  const target = new URL(url);
  const password = decodeURIComponent(target.password);
  target.password = '';
  const env = { PATH: process.env['PATH'], PGCONNECT_TIMEOUT: '15' };
  return { address: target.toString(), env: password === '' ? env : { ...env, PGPASSWORD: password } };
}

/** Why pg_dump made no file: that it is not here, that it was stopped, that a table was busy, or what it said first. */
function reasonOf(error: Error & { readonly killed?: boolean; readonly code?: unknown }, said: string): string {
  if (error.code === 'ENOENT') return 'this copy has no pg_dump to save the data with';
  if (error.killed === true) return 'pg_dump was stopped: it took longer than it may';
  const first = said.replace(/\n[\s\S]*/u, '');
  if (first.endsWith(NOT_GIVEN)) return 'a table of the database was busy for too long: try again in a minute';
  return first === '' ? `pg_dump ended with code ${String(error.code)}` : first;
}

/** What the making of a file fails with: that it was called off, as it is, or why pg_dump made none. */
function failureOf(error: Error, said: string): Error {
  return error.name === 'AbortError' ? error : new Error(reasonOf(error, said), { cause: error });
}

/**
 * Run pg_dump on the database into the file at this path; settles once pg_dump has ended.
 *
 * @remarks
 * `execFile` tells of an aborted signal at once, while pg_dump is still ending and may write to its file.
 */
function dumped({ address, env }: Told, path: string, { command, longest, signal }: Run): Promise<void> {
  const waiting = `--lock-wait-timeout=${String(FOR_A_TABLE)}`;
  const what = [
    '--format=custom',
    '--schema=public',
    '--no-password',
    waiting,
    `--dbname=${address}`,
    `--file=${path}`,
  ];
  return new Promise((resolve, reject) => {
    let failure: Error | null = null;
    const running = execFile(command, what, { env, timeout: longest, signal }, (error, _out, said) => {
      if (error !== null) failure = failureOf(error, said);
    });
    running.once('close', () => {
      if (failure === null) resolve();
      else reject(failure);
    });
  });
}

/**
 * The bytes of an open file, which is closed once they are read or left.
 *
 * @knownIssue performance - a piece that cannot be read, or a reader who stops taking them, leaves the file open (VH-969)
 */
function contentOf(file: FileHandle): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    pull: async (controller) => {
      const { bytesRead, buffer } = await file.read(new Uint8Array(PIECE), 0, PIECE);
      if (bytesRead > 0) {
        controller.enqueue(buffer.subarray(0, bytesRead));
        return;
      }
      await file.close();
      controller.close();
    },
    cancel: () => file.close(),
  });
}

/** Files of the data of one database. */
export class PgDumpFiles implements DataFiles {
  readonly #told: Told;
  readonly #running: Running;

  /** Of the database at this URL, by the pg_dump of the machine unless another is given. */
  constructor(url: string, running: Partial<Running> = {}) {
    this.#told = toldOf(url);
    this.#running = { command: 'pg_dump', longest: LONGEST, ...running };
  }

  /**
   * A new file of the data as it is now, its folder gone from the disk already; pg_dump is stopped once the signal is
   * aborted, and never started after that.
   *
   * @throws Error saying why pg_dump made none, one named `AbortError` when it was called off.
   */
  async make(signal: AbortSignal): Promise<DataFile> {
    const folder = await mkdtemp(join(tmpdir(), 'vikha-data-'));
    try {
      const path = join(folder, 'data.dump');
      signal.throwIfAborted();
      await dumped(this.#told, path, { ...this.#running, signal });
      const file = await open(path);
      const { size } = await file.stat();
      return { bytes: size, content: contentOf(file) };
    } finally {
      await rm(folder, { recursive: true });
    }
  }
}
