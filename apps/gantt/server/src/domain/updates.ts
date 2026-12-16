// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which version a copy may be updated to: only a published release newer than the one it runs.
 */
import { isNewer, isRelease, type UpdateShown, type UpdateStep } from '@vikha/domain';

/** Where an update stands, as the updater reports it. */
export type UpdateState = 'idle' | 'running' | 'done' | 'rolledBack' | 'failed';

/** The steps in the order they run. */
const UPDATE_STEPS: readonly UpdateStep[] = ['download', 'backup', 'restart'];

/** An update's progress: its state, the versions it moves from and to, its step, and what it said so far. */
export interface UpdateProgress {
  readonly state: UpdateState;
  /** The version asked for; null before any update. */
  readonly target: string | null;
  /** The version the copy ran when it was asked; null before any update. */
  readonly from: string | null;
  /** The step it is at; null before the first one is said. */
  readonly step: UpdateStep | null;
  /** What the steps said, oldest first, the last ones only. */
  readonly lines: readonly string[];
}

/** No update asked for yet. */
export const IDLE: UpdateProgress = { state: 'idle', target: null, from: null, step: null, lines: [] };

/** The step a line of the upgrade announces (`upgrade: step backup`), or null for any other line. */
export function stepOf(line: string): UpdateStep | null {
  const named = /^upgrade: step (\w+)$/u.exec(line)?.[1];
  return UPDATE_STEPS.find((step) => step === named) ?? null;
}

/**
 * The progress as Settings shows it.
 *
 * @remarks
 * A run that failed before it changed the copy leaves the previous version running, as a roll back does, so both
 * are shown as rolled back; what went wrong is in the lines.
 */
export function shownUpdate(progress: UpdateProgress): UpdateShown {
  const { target, from } = progress;
  return target === null || from === null ? null : shownRun({ ...progress, target, from });
}

/** A run that has a target and the version it started from. */
type Run = UpdateProgress & { readonly target: string; readonly from: string };

/** How Settings shows a run in each state; the record's type names every state. */
const SHOWN: Readonly<Record<UpdateState, (run: Run) => UpdateShown>> = {
  idle: () => null,
  running: ({ step, target }) => ({ step: step ?? 'download', version: target }),
  done: ({ from }) => ({ outcome: 'done', from }),
  rolledBack: ({ target }) => ({ outcome: 'rolledBack', version: target }),
  failed: ({ target }) => ({ outcome: 'rolledBack', version: target }),
};

/** A run that has a target and a version it started from, as Settings shows it. */
function shownRun(run: Run): UpdateShown {
  return SHOWN[run.state](run);
}

/** What an update to a version is checked against: the version running and the releases published. */
interface UpdateCheck {
  readonly target: string;
  readonly running: string;
  readonly published: readonly string[];
}

/**
 * Why the update may not run, or null when the target is a published release newer than the running version.
 *
 * @remarks
 * A copy is never moved back: a downgrade would run newer migrations' data on older code.
 */
export function updateRefusal(check: UpdateCheck): string | null {
  const { target, running, published } = check;
  if (!isRelease(target) || !published.includes(target)) return `${target} is not a published release`;
  if (!isNewer(target, running)) return `${target} is not newer than the running ${running}`;
  return null;
}
