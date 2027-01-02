// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A file of the data as an answer: an attachment nobody keeps, with its moment, its length and what it holds told in the
 * header `X-Vikha-Backup`, so whoever saves it can tell a file cut short.
 */
import type { WorkspaceExport } from '@vikha/domain';
import type { DataCounts } from '../application/backup.ts';
import type { Ctx } from './answering.ts';

/** How much a file holds; `payments` null: none are shown to whom it is for. */
export interface Held extends Omit<DataCounts, 'payments'> {
  readonly payments: number | null;
}

/** A file to give: its content and type, its name (none: whoever saves it gives one), and what is told of it. */
interface ToAttach extends Held {
  readonly content: ReadableStream<Uint8Array> | Uint8Array<ArrayBuffer>;
  readonly type: string;
  readonly name?: string;
  readonly at: string;
  readonly bytes: number;
}

/** This second since the epoch as a file's moment is told: ISO 8601 in UTC. */
export function momentTold(seconds: number): string {
  return new Date(seconds * 1000).toISOString();
}

/** How much an exported file holds, the payments the chart could not place too. */
export function heldIn({ plan, money }: Pick<WorkspaceExport, 'plan' | 'money'>): Held {
  const payments = money === null ? null : money.payments.length + money.unplaced.length;
  return { items: plan.items.length, payments, people: plan.people.length };
}

/** The file as an answer, what is told of it in a header beside it. */
export function attached(c: Ctx, { content, type, name, at, bytes, items, payments, people }: ToAttach): Response {
  const headers = {
    'Content-Type': type,
    'Content-Length': String(bytes),
    'Content-Disposition': name === undefined ? 'attachment' : `attachment; filename="${name}"`,
    'Cache-Control': 'no-store',
    'X-Request-Id': c.get('requestId'),
    'X-Vikha-Backup': JSON.stringify({ at, bytes, items, payments, people }),
  };
  return new Response(content, { headers });
}
