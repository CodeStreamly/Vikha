// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Empty values read the way the payments file and the task source mean them: an empty text or a zero is no value.
 */

/** The text when it holds something; null for none or an empty one. */
export function filled(text: string | null | undefined): string | null {
  return text === undefined || text === null || text === '' ? null : text;
}

/** The number when it is not zero; null for none or zero. */
export function nonZero(value: number | null | undefined): number | null {
  return value === undefined || value === null || value === 0 ? null : value;
}
