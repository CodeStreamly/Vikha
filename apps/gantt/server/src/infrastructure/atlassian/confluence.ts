// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The Confluence page that ranks the projects: its table, project name to priority.
 *
 * @remarks
 * The first cell of a row is the project; the second starts with its priority (the leading number; a row whose
 * priority is not set yet is left out).
 */
import { z } from 'zod';
import type { Priorities } from '../../application/ports.ts';
import { PrioritiesUnreadError } from '../../domain/pullFailure.ts';
import { parsed } from '../parse.ts';
import { failureOf } from './failure.ts';
import { readText, type Atlassian } from './site.ts';

/** A page of Confluence's REST API v2, as far as the table is read. */
const PAGE = z.object({
  body: z.object({ storage: z.object({ value: z.string().optional() }).optional() }).optional(),
});

/** The named entities a Confluence page writes; any other is left as written. */
const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  laquo: '«',
  raquo: '»',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
};

/** One entity as its character. */
function entity(found: string, name: string): string {
  if (name.startsWith('#x') || name.startsWith('#X')) return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
  if (name.startsWith('#')) return String.fromCodePoint(Number(name.slice(1)));
  return ENTITIES[name] ?? found;
}

/** HTML text with its entities as characters. */
function unescapeHtml(text: string): string {
  return text.replaceAll(/&(#\d+|#[xX][\da-fA-F]+|[A-Za-z]+);/gu, entity);
}

/** The text of a cell: tags dropped, entities read, trimmed. */
function cellText(html: string): string {
  return unescapeHtml(html.replaceAll(/<[^>]+>/gu, '')).trim();
}

/** Rows of the page's table: the first cell is the project, the second starts with its priority. */
export function parsePriorities(storage: string): Record<string, number> {
  const found: Record<string, number> = {};
  for (const row of storage.matchAll(/<tr[^>]*>(.*?)<\/tr>/gsu)) {
    const cells = [...(row[1] ?? '').matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/gsu)].map((cell) => cellText(cell[1] ?? ''));
    const [project, priority] = cells;
    const number = /^\s*(\d+)/u.exec(priority ?? '')?.[1];
    if (project !== undefined && number !== undefined) found[project] = Number(number);
  }
  return found;
}

/** The page that ranks the projects. */
export class ConfluencePriorities implements Priorities {
  readonly #account: Atlassian;
  readonly #path: string;
  /** The page on its site. */
  readonly address: string;

  /** The page with this id, read with this account. */
  constructor(account: Atlassian, page: string) {
    this.#account = account;
    this.#path = `/wiki/api/v2/pages/${page}`;
    this.address = `${account.site}${this.#path}`;
  }

  /**
   * Project name to priority, as the page says now.
   *
   * @throws PrioritiesUnreadError when it was not read, its `cause` what the page answered.
   */
  async read(): Promise<Record<string, number>> {
    try {
      return await this.#ranked();
    } catch (error) {
      throw new PrioritiesUnreadError(failureOf(error), { cause: error });
    }
  }

  /** The page asked for and its table read. */
  async #ranked(): Promise<Record<string, number>> {
    const read = { path: this.#path, params: { 'body-format': 'storage' }, what: 'Confluence priorities' };
    const page = parsed(PAGE, await readText(this.#account, read));
    return parsePriorities(page.body?.storage?.value ?? '');
  }
}
