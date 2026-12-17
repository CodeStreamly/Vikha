// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The note beside the chart: what the design system's Toast is given when a save was refused as stale.
 */
import type { ToastKind } from '../../../design-system/index.d.ts';

/** The design system's Toast: the note it shows (null shows none) and what closes it. */
export interface ToastProps {
  readonly toast: Notice | null;
  readonly onDone: () => void;
}

/** A note the Toast shows: its text, how it reads and the one action it offers. */
export interface Notice {
  readonly id: number;
  readonly text: string;
  readonly kind?: ToastKind;
  readonly action?: { readonly label: string; readonly run: () => void } | null;
}

/**
 * The note for a save refused as stale: the server's words, as a failure that stays until closed, with «Reload».
 *
 * @remarks
 * `id` tells the Toast a new note from the one it shows.
 *
 * @knownIssue design - the refusal is shown by the design system's Toast in its own root beside GanttApp, with an
 * English «Reload»: GanttApp takes no note from its host, project/dialogs/ask-2026-12-17-stale-save.json
 */
export function staleNotice(id: number, text: string, reload: () => void): Notice {
  return { id, text, kind: 'failed', action: { label: 'Reload', run: reload } };
}
