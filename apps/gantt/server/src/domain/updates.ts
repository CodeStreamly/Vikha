// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which version a copy may be updated to: only a published release newer than the one it runs.
 */
import {
  isNewer,
  isRelease,
  type NightRun,
  type NightShown,
  type Settings,
  type UpdateShown,
  type UpdateStep,
} from '@vikha/domain';
import { addDays } from './days.ts';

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

/**
 * The tag beside a release that may go in at night by itself: `0.7.0-night` marks 0.7.0.
 *
 * @remarks
 * Pushed last by the release workflow, and only for a release with no commit marked breaking: a release without it
 * (a breaking one, or one whose marking failed) waits for a person's button.
 */
const NIGHT_TAG = '-night';

/** What tonight's update is chosen from: the version running, the tags published and the updater's last run. */
interface NightCheck {
  readonly running: string;
  readonly published: readonly string[];
  readonly last: UpdateProgress;
}

/** Whether a release needs a person's button: its night tag is not published. */
export function isByHand(release: string, published: readonly string[]): boolean {
  return !published.includes(`${release}${NIGHT_TAG}`);
}

/** The releases newer than the running version, oldest first. */
export function newerReleases(running: string, published: readonly string[]): string[] {
  return published.filter((tag) => isRelease(tag) && isNewer(tag, running)).sort((a, b) => (isNewer(a, b) ? 1 : -1));
}

/**
 * The release a copy may install by itself, or null.
 *
 * @remarks
 * The newest release before the first one not marked for the night: that one waits for a person's button. Nothing
 * starts while an update runs, and a release that rolled back or failed is not tried again by itself.
 */
export function nightTarget(check: NightCheck): string | null {
  const { running, published, last } = check;
  if (last.state === 'running') return null;
  const newer = newerReleases(running, published);
  const unmarked = newer.findIndex((tag) => isByHand(tag, published));
  const target = (unmarked === -1 ? newer : newer.slice(0, unmarked)).at(-1) ?? null;
  const isFailed = last.state === 'rolledBack' || last.state === 'failed';
  return isFailed && last.target === target ? null : target;
}

/** The night's hours in the team's time zone, when nobody works: from 02:00 up to 05:00. */
const NIGHT = { from: 2, to: 5 } as const;

/** Whether a minute of the team's day (`2026-12-17T03:10`) is at night. */
export function isNight(minute: string): boolean {
  const hour = Number(minute.slice(11, 13));
  return hour >= NIGHT.from && hour < NIGHT.to;
}

/** An hour of the night's bounds as a minute's time, `02:00`. */
function hourMinute(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

/**
 * The end of the first whole night that begins at or after a minute of the team's day: `2026-12-18T05:00` for
 * `2026-12-17T21:40`, and for `2026-12-17T02:00`, `2026-12-17T05:00`.
 */
export function firstNightEnd(minute: string): string {
  const day = minute.slice(0, 10);
  const isBeforeTonight = minute.slice(11, 16) <= hourMinute(NIGHT.from);
  return `${isBeforeTonight ? day : addDays(day, 1)}T${hourMinute(NIGHT.to)}`;
}

/** What a missed night update is judged from: the switch, tonight's choice, when it came out, and now. */
interface MissCheck {
  /** Whether night updates are on. */
  readonly isOn: boolean;
  /** What tonight would install (`nightTarget`, on Edge `edgeNightTarget`); null when nothing. */
  readonly target: string | null;
  /** When it came out, to the minute in the team's time zone; null when unknown. */
  readonly released: string | null;
  /** Now, to the minute in the team's time zone. */
  readonly now: string;
}

/**
 * The update a night should have brought and did not, or null.
 *
 * @remarks
 * Missed when night updates are on, something may go in by itself (the target: none while an update runs, none that
 * just rolled back), and it was out over a whole night, 02:00 to 05:00: the night job ticks every ten minutes all
 * night, so only a machine off or asleep then leaves it out.
 */
export function nightMissed(check: MissCheck): string | null {
  const { isOn, target, released, now } = check;
  if (!isOn || released === null) return null;
  return firstNightEnd(released) <= now ? target : null;
}

/** The shared setting that switches night updates; absent means on. */
export const AUTO_UPDATE = 'autoUpdate';

/** Whether night updates are on: the copy's own word (null: none), else the shared setting `autoUpdate`, else on. */
export function isNightOn(isOnByCopy: boolean | null, autoUpdate: unknown): boolean {
  return isOnByCopy ?? autoUpdate !== false;
}

/** Whether these shared settings, kept in place of the ones before, turn the night updates on or off. */
export function turnsNight(before: Settings, asked: Settings): boolean {
  return isNightOn(null, before[AUTO_UPDATE]) !== isNightOn(null, asked[AUTO_UPDATE]);
}

/**
 * What the night updates are shown from: the copy's own word on them (null: none), the tags the running build is
 * published under (its version, its edge build's tag), the last night run, and what a night update missed (null:
 * none).
 */
interface NightFacts {
  readonly isOnByCopy: boolean | null;
  readonly running: readonly string[];
  readonly last: NightRun | null;
  readonly missed: string | null;
}

/**
 * The night updates as Settings shows them.
 *
 * @remarks
 * The last night update is shown only while the copy runs the version it brought: a version the button moved to
 * afterwards was not the night's.
 */
export function nightShown(facts: NightFacts): NightShown {
  const { isOnByCopy, running, last, missed } = facts;
  const lastShown = last !== null && running.includes(last.version) ? last : null;
  const shown = { last: lastShown, missed };
  return isOnByCopy === null ? { locked: false, ...shown } : { locked: true, on: isOnByCopy, ...shown };
}
