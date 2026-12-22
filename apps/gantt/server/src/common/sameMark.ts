// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Comparing a mark a browser brought back with the copy's own, in a time that tells nothing about where they differ. */
import { timingSafeEqual } from 'node:crypto';

/** Whether the mark given is the copy's own. */
export function isSameMark(given: string, own: string): boolean {
  const [one, other] = [Buffer.from(given), Buffer.from(own)];
  return one.length === other.length && timingSafeEqual(one, other);
}
