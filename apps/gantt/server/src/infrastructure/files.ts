// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The files the chart reads: the team file config.toml, the PM's payments file, and the product's version.
 *
 * @remarks
 * The team file and the payments file are mounted read-only into the container; nothing here writes either. Both are
 * validated (`parse.ts`) before the domain sees them. version.txt is written by release-please and built into the
 * image.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parse as parseToml } from 'smol-toml';
import type { Clock, PaymentsFile, TeamSource } from '../application/ports.ts';
import type { RawPaymentsDoc } from '../domain/raw.ts';
import { teamFrom, type Team, type TeamToml } from '../domain/team.ts';
import { parsed, PAYMENTS, TEAM } from './parse.ts';
import { dayIn, minuteIn } from './zone.ts';

/** A SemVer version, with a pre-release and build metadata allowed. */
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;

/** True when the error says the file is not there. */
export function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

/**
 * The file's text; null when there is no such file.
 *
 * @throws Error the file system's own, when the file is there but cannot be read: it never passes for an absent one.
 */
function textOrNull(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch (error: unknown) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** The team file's text, validated. */
function teamIn(text: string): TeamToml {
  return TEAM.parse(parseToml(text));
}

/**
 * The product's version in the file (version.txt).
 *
 * @throws RangeError when the file holds no SemVer version.
 */
export function productVersion(path: string): string {
  const version = readFileSync(path, 'utf8').trim();
  if (!SEMVER.test(version)) throw new RangeError(`${path} holds no SemVer version: '${version}'`);
  return version;
}

/** The last line of git's log of a checkout (`.git/logs/HEAD`): the commit it was at, and the one it is at. */
const LAST_MOVE = /(?:^|\n)[0-9a-f]{40} ([0-9a-f]{8})[0-9a-f]{32} [^\n]*\n$/u;

/**
 * The short commit a checkout is at, from git's own log of it.
 *
 * @throws RangeError when the log ends in no commit.
 */
export function checkedOut(log: string): string {
  const commit = LAST_MOVE.exec(readFileSync(log, 'utf8'))?.[1];
  if (commit === undefined) throw new RangeError(`${log} ends in no commit of the checkout`);
  return commit;
}

/**
 * The path of the file in the nearest folder, from this one up, that holds it.
 *
 * @throws RangeError when no folder up to the root holds it.
 */
export function foundUp(name: string, from: string): string {
  for (let folder = from; ; folder = dirname(folder)) {
    const path = join(folder, name);
    if (existsSync(path)) return path;
    if (dirname(folder) === folder) throw new RangeError(`no ${name} in ${from} or above`);
  }
}

/** The team file, config.toml. */
export class TomlTeamFile implements TeamSource {
  readonly #path: string;

  /** The file at this path; nothing is read yet. */
  constructor(path: string) {
    this.#path = path;
  }

  /** The team as the file says now; throws when it is not one, naming the person when a day is wrong. */
  read(): Promise<Team> {
    return Promise.resolve(this.readNow());
  }

  /** The same, at once: the composition root needs the time zone before anything runs. */
  readNow(): Team {
    return teamFrom(this.document());
  }

  /** The file as it is written, validated; null when there is no file, an error when it cannot be read. */
  documentOrNull(): TeamToml | null {
    const text = textOrNull(this.#path);
    return text === null ? null : teamIn(text);
  }

  /** The file as it is written, validated. */
  document(): TeamToml {
    return teamIn(readFileSync(this.#path, 'utf8'));
  }
}

/** The PM's payments file, read once to import it. */
export class JsonPaymentsFile implements PaymentsFile {
  readonly #path: string;

  /** The file at this path; nothing is read yet. */
  constructor(path: string) {
    this.#path = path;
  }

  /** The file, validated; null when there is none, an error when it cannot be read. */
  read(): Promise<RawPaymentsDoc | null> {
    return Promise.resolve().then(() => {
      const text = textOrNull(this.#path);
      return text === null ? null : parsed(PAYMENTS, text);
    });
  }
}

/** Now, in the team's time zone. */
export class SystemClock implements Clock {
  readonly #zone: string;

  /** A clock of this zone. */
  constructor(zone: string) {
    this.#zone = zone;
  }

  /** Today there. */
  today(): string {
    return dayIn(new Date(), this.#zone);
  }

  /** Now there, to the minute. */
  minute(): string {
    return minuteIn(new Date(), this.#zone);
  }
}
