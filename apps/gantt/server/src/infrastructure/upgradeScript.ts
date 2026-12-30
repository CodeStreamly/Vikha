// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The upgrade's steps as `upgrade.sh` runs them, and the copy's version as its `.env` names it: the updater's
 * adapters.
 *
 * @remarks
 * `upgrade.sh <version> <folder>` ends with 0 when the copy runs the version, with 4 when the version did not start
 * and the copy runs the previous one again on the dump, and with anything else when it stopped before changing the
 * copy or could not go back (its lines say which).
 */
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { RunningVersion, Upgrade, UpgradeEnd } from '../application/ports.ts';

/** The exit code of `upgrade.sh` after it went back to the previous version. */
const ROLLED_BACK = 4;

/** How the script ended, from its exit code. */
export function endOf(code: number | null): UpgradeEnd {
  if (code === 0) return 'done';
  return code === ROLLED_BACK ? 'rolledBack' : 'failed';
}

/** Where the script is, the copy's folder it moves, and what it is told besides (the compose file, /health). */
export interface Script {
  /** The program that runs it: `bash`. */
  readonly shell: string;
  readonly path: string;
  readonly folder: string;
  /** Variables the script reads: `VIKHA_COMPOSE_FILE`, `VIKHA_HEALTH_URL`. */
  readonly env: Readonly<Record<string, string>>;
}

/** The steps of `upgrade.sh`, each line of its output said as it comes. */
export class ScriptUpgrade implements Upgrade {
  readonly #script: Script;

  /** The script as described; nothing runs yet. */
  constructor(script: Script) {
    this.#script = script;
  }

  /** Run it to the end; rejects only when it cannot be started at all. */
  run(version: string, say: (line: string) => void): Promise<UpgradeEnd> {
    const { shell, path, folder, env } = this.#script;
    const child = spawn(shell, [path, version, folder], { env: { ...process.env, ...env }, stdio: 'pipe' });
    child.stdin.end();
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on('line', say);
    }
    return new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code) => {
        resolve(endOf(code));
      });
    });
  }
}

/** What stands after the key and its sign in a line of `.env` that names the version, in each form Compose takes. */
const VERSION_LINE = /^\s*(?:export\s+)?VIKHA_VERSION\s*[=:](.*)/u;

/** A value in quotes, whatever comes after them. */
const QUOTED = /^\s*(["'])(.*?)\1/u;

/** A value of `.env` as Compose reads it: what the quotes hold, else the text with no comment and no spaces around it. */
function valueOf(text: string): string {
  return QUOTED.exec(text)?.[2] ?? text.replace(/\s#.*/u, '').trim();
}

/** The version in the copy's `.env` (`VIKHA_VERSION=0.5.0`), the one its compose file runs. */
export class EnvFileVersion implements RunningVersion {
  readonly #folder: string;

  /** The `.env` of this folder. */
  constructor(folder: string) {
    this.#folder = folder;
  }

  /** The last `VIKHA_VERSION` line's value as Compose reads it; rejects when there is none. */
  async read(): Promise<string> {
    const text = await readFile(join(this.#folder, '.env'), 'utf8');
    const values = text.split('\n').flatMap((line) => VERSION_LINE.exec(line)?.[1] ?? []);
    const value = valueOf(values.at(-1) ?? '');
    if (value === '') throw new Error(`${join(this.#folder, '.env')} names no VIKHA_VERSION`);
    return value;
  }
}
