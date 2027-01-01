// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the chart reads from a Jira issue the same way everywhere: its basics, its history in order, and the plain text of
 * a comment.
 */
import { byText, day } from '../../domain/days.ts';
import type { AdfNode, RawFields, RawHistory, RawItem } from './raw.ts';

/** The basics of an issue; empty text where Jira sent nothing. */
export interface Basics {
  readonly summary: string;
  readonly typeName: string;
  readonly statusName: string;
  /** `new`, `indeterminate` or `done`. */
  readonly category: string;
  /** An account id. */
  readonly assignee: string | null;
  /** A key. */
  readonly parent: string | null;
  readonly due: string | null;
  readonly updated: string | null;
}

/** The node types whose children are separate lines. */
const BLOCK_LISTS = new Set(['doc', 'bulletList', 'orderedList']);

/** The status's name and category, empty when Jira sent none. */
function statusOf(fields: RawFields): Pick<Basics, 'statusName' | 'category'> {
  const status = fields.status ?? {};
  return { statusName: status.name ?? '', category: status.statusCategory?.key ?? '' };
}

/** The basics of an issue's fields. */
export function basics(fields: RawFields): Basics {
  return {
    summary: fields.summary ?? '',
    typeName: fields.issuetype?.name ?? '',
    ...statusOf(fields),
    assignee: fields.assignee?.accountId ?? null,
    parent: fields.parent?.key ?? null,
    due: day(fields.duedate),
    updated: day(fields.updated),
  };
}

/** The item's history entries, oldest first. */
export function histories(raw: RawItem): RawHistory[] {
  return [...(raw.changelog?.histories ?? [])].sort((a, b) => byText(a.created ?? '', b.created ?? ''));
}

/** A value from a table, only when the table holds it as its own. */
export function own<T>(table: Readonly<Record<string, T>>, key: string | null | undefined): T | undefined {
  return typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined;
}

/** The plain text of an Atlassian Document Format body (a comment). */
export function adfText(node: AdfNode | string | null | undefined): string {
  if (node === null || node === undefined) return '';
  if (typeof node === 'string') return node;
  return node.type === 'text' ? (node.text ?? '') : children(node);
}

/** The text of a node's children: lines for a document or a list, else run together. */
function children(node: AdfNode): string {
  const parts = (node.content ?? []).map(adfText).filter((part) => part !== '');
  return parts.join(BLOCK_LISTS.has(node.type ?? '') ? '\n' : '').trim();
}
