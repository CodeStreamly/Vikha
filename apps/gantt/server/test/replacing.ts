// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether this text of a test file, or this line of it, puts something else in a module's place: a call of Vitest's
 * `mock` or `doMock`, by either name Vitest gives its helper.
 *
 * @remarks
 * `vitest.config.ts` runs such a file apart, before anything of it is loaded. Written otherwise (`renamed.doMock`), the
 * call is not found here; it is then refused as it is made (`test/leftBehind.ts`), so such a file fails and never shares
 * what it replaced.
 */
export function replacesModule(text: string): boolean {
  return /\b(?:vi|vitest)\s*\.\s*(?:mock|doMock)\b/u.test(text);
}
