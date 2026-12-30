// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A pg_dump of the tests' own: a script that writes down what it was told, then does with the file it is to write what
 * the test says.
 */
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vi } from 'vitest';

/** What a pg_dump that goes well does with its file. */
export const DUMPS = `printf 'invented data' > "$file"`;

/** What a pg_dump that takes long does: it writes a part of its file, says that it began, and goes on. */
export const GOES_ON = `printf 'inv' > "$file"; echo yes > "$folder/begun"; exec sleep 30`;

/** What one does that ends a moment after it is told to, writing down what its file's folder holds then. */
export const ENDS_SLOWLY = [
  `trap 'kill $!; sleep 0.2; ls "\${file%/*}" > "$folder/ended"; exit 1' TERM`,
  `${DUMPS}; sleep 30 & echo yes > "$folder/begun"; wait`,
].join('\n');

/** The address of an invented database, this password in it as a URL writes it; none: it has no password. */
export function makeDatabaseUrl(password = ''): string {
  const who = password === '' ? 'vikha' : `vikha:${password}`;
  return `postgresql://${who}@db.example:5432/postgres?sslmode=verify-full&sslrootcert=/app/ca.crt`;
}

/** Such a pg_dump. */
export interface PgDump {
  /** The folder it is in, as `PATH` names it. */
  readonly folder: string;
  /** Its whole path. */
  readonly command: string;
  /** An empty folder for what the server keeps while the file is made. */
  readonly disk: string;
  /** What it wrote down, line by line: its arguments, its environment, or what was there as it ended. */
  readonly told: (what: 'args' | 'env' | 'ended') => string[];
  /** Settles once it said that it began. */
  readonly begun: () => Promise<void>;
}

/** A pg_dump that does this in the shell, where `$file` is the file it is told to write and `$folder` its own. */
export function pgDump(does: string = DUMPS): PgDump {
  const folder = mkdtempSync(join(tmpdir(), 'vikha-pg-dump-'));
  const [command, disk] = [join(folder, 'pg_dump'), join(folder, 'disk')];
  mkdirSync(disk);
  const lines = [
    '#!/bin/sh',
    `folder='${folder}'`,
    `printf '%s\\n' "$@" > "$folder/args"`,
    `env > "$folder/env"`,
    'for last; do :; done',
    'file="${last#--file=}"',
    does,
  ];
  writeFileSync(command, `${lines.join('\n')}\n`);
  chmodSync(command, 0o755);
  const told = (what: string): string[] => readFileSync(join(folder, what), 'utf8').trimEnd().split('\n');
  const begun = (): Promise<void> => vi.waitFor(() => void told('begun'), { timeout: 10_000 });
  return { folder, command, disk, told, begun };
}
