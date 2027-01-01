// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which test files a mutation run of the page starts for a mutant: those that can reach the file it is in.
 *
 * @remarks
 * Node runs each test file in a process of its own, so a file that no import leads to from a test cannot change what
 * the test sees. Stryker's command runner hands on only the mutant's id, by the variable its docs' `command` runner
 * sets; the file is the one where its instrumenter left that id. A file counts as reaching every other once it loads
 * anything but the files given and the packages known here to read none of them (`isOpen`), so what is new to this list
 * starts more tests, not fewer. `lint/reachingTests.ts` runs it over the disk.
 */
import { posix } from 'node:path';

/** How Stryker's instrumenter opens the question whether a mutant is the active one; the mutant's id follows. */
const MARK = 'stryMutAct_9fa48("';

/**
 * An import or export of types alone, which is gone before a test runs, up to the quote that opens its path: the whole
 * clause as it is written, since the words alone stand in comments too.
 */
const TYPES = /(?:import|export) type (?:[\w$]+|\*(?: as [\w$]+)?|\{[^{}]*\}) from ['"]/u;

/** A relative path written out, whatever reads it: an import, an import made as the code runs, an address. */
const PATH = /(?<=['"`])\.{1,2}\/[^'"`\s]+(?=['"`])/gu;

/** What a file loads by a name written out, a package or a file. */
const LOADED = /(?<=\b(?:from |import |import\()['"])[^'"\s]+(?=['"])/gu;

/** The packages known to read no file by a name they are given. */
const HARMLESS = /^(?:node:test|node:assert|react|react-dom|echarts|@vikha\/domain)(?:\/|$)/u;

/** What may load any file by a name made as the code runs. */
const ANY = /\bimport\((?!['"])|\bgetBuiltinModule\b/u;

/** The address of the design system's bundle, which stands outside the page and reads nothing of it. */
const BUNDLE = /const BUNDLE = `[^`]*\/design-system\/bundle\.js`;/u;

/** A file as it runs: its path from the page's folder, its text without types, and the files it names. */
interface Read {
  readonly path: string;
  readonly code: string;
  readonly reads: readonly string[];
}

/** The file a relative path leads to from the file it is written in; what follows `?` or `#` is no part of its name. */
function leadsTo(from: string, path: string): string {
  return posix.join(posix.dirname(from), path.replace(/[?#].*/u, ''));
}

/** A file read as it runs. */
function readAs([path, text]: readonly [string, string]): Read {
  const code = text.split(TYPES).join();
  return { path, code, reads: [...code.matchAll(PATH)].map(([to]) => leadsTo(path, to)) };
}

/** Whether a file may reach one it does not name: by a name made as it runs, or through what is not read here. */
function isOpen({ path, code }: Read, files: ReadonlyMap<string, string>): boolean {
  if (ANY.test(BUNDLE.test(code) ? code.split('import(BUNDLE)').join() : code)) return true;
  const isKnown = (name: string): boolean =>
    name.startsWith('.') ? files.has(leadsTo(path, name)) : HARMLESS.test(name);
  return [...code.matchAll(LOADED)].some(([name]) => !isKnown(name));
}

/**
 * Of these tests, the ones to start for a mutant, or for the run before any mutant when there is none; no test at all
 * when no file carries a mark.
 *
 * @remarks
 * A mutant no test reaches gets the tests of that first run: they pass, so it is told of as one that lives.
 */
export function testsReaching(files: ReadonlyMap<string, string>, tests: readonly string[], mutant?: string): string[] {
  const mark = mutant === undefined ? MARK : `${MARK}${mutant}")`;
  const all = [...files].map(readAs);
  const mutated = all.filter(({ path, code }) => path.startsWith('src/') && code.includes(mark));
  if (mutated.length === 0) return [];
  const reached = new Set([...mutated, ...all.filter((file) => isOpen(file, files))].map(({ path }) => path));
  for (const file of reached) for (const { path, reads } of all) if (reads.includes(file)) reached.add(path);
  const found = tests.filter((path) => reached.has(path));
  return found.length > 0 || mutant === undefined ? found : testsReaching(files, tests);
}
