// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What GanttApp lets a person do and Vikha cannot keep yet: refused before the server is asked. */

/**
 * An act Vikha cannot do yet, with the reason.
 *
 * @remarks
 * By its `kind` GanttApp's windows say «Coming later» and keep what the person typed.
 */
export class ComingLaterError extends Error {
  override readonly name = 'ComingLaterError';
  readonly kind: 'soon';

  /** The refusal, with the reason the person reads. */
  constructor(reason: string) {
    super(reason);
    this.kind = 'soon';
  }
}
