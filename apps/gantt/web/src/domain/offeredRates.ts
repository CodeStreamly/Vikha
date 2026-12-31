// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The planning rates as GanttApp counts by them: the company's own and those offered for a currency it has none of.
 *
 * @remarks
 * GanttApp lets a sum be in the currencies of `rates` alone, and counts any other one to one.
 */
import type { GanttDataShape } from '../../../design-system/index.d.ts';

/** The money's settings as GanttApp takes them. */
type TakenFinance = NonNullable<GanttDataShape['finance']>;

/** The money's settings as the server sends them, beside the company's own rates those offered: dollars for one unit. */
export interface ServerFinance extends TakenFinance {
  readonly offered?: Readonly<Record<string, number>>;
}

/** The settings with the rates offered after the company's own among those a sum counts at; its own one always wins. */
export function withOffered(finance: ServerFinance): TakenFinance {
  const { rates, offered } = finance;
  return { ...finance, rates: { ...rates, ...offered, ...rates } };
}
