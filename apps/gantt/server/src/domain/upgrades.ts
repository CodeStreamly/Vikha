// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which steps a copy takes on its way from the version it runs to a newer one: the breaking releases' upgrade steps
 * between the two, in order, or why the copy must install another version first.
 *
 * @remarks
 * The steps come from the release's upgrade manifest (`deploy/upgrades/`, joined by `scripts/bundle.sh`).
 * `deploy/upgrade.sh` asks for the plan and runs each step only where its own check holds on the copy: the plan
 * never assumes what an older copy holds, it only picks the releases whose steps may apply.
 */
import { compareVersions, isRelease } from '@vikha/domain';

/** How a step's commands run: as statements on the copy's database, or as commands in the copy's folder. */
type UpgradeRunner = 'sql' | 'shell';

/** One action of an upgrade, checked against the copy before it runs. */
export interface UpgradeStep {
  /** Unique within its release. */
  readonly id: string;
  readonly runs: UpgradeRunner;
  /** The action, in the imperative. */
  readonly what: string;
  /** The read-only check that says whether the step applies to this copy. */
  readonly appliesIf: string;
  /** The action's commands, safe to run twice. */
  readonly action: string;
  /** The check that the action took. */
  readonly verify: string;
  /** The way back from the action. */
  readonly undo: string;
}

/** A check run once the new version answers. */
export interface UpgradeCheck {
  readonly id: string;
  readonly runs: UpgradeRunner;
  readonly what: string;
  readonly check: string;
}

/** What a copy must do to reach one breaking release. */
export interface ReleaseUpgrade {
  readonly version: string;
  /** The oldest version that may upgrade to this one at once; null when any may. */
  readonly minFrom: string | null;
  /** Whether a copy must install this release on its way to any later one. */
  readonly isStop: boolean;
  readonly steps: readonly UpgradeStep[];
  readonly postChecks: readonly UpgradeCheck[];
}

/** A step or a check together with the release it belongs to. */
export type Planned<T> = T & { readonly release: string };

/** The steps and checks a copy takes, oldest release first; or why it must not upgrade to the target at once. */
export type UpgradePlan =
  | {
      readonly ok: true;
      readonly steps: readonly Planned<UpgradeStep>[];
      readonly checks: readonly Planned<UpgradeCheck>[];
    }
  | { readonly ok: false; readonly reason: string };

/** The releases newer than `from` and not newer than `to`, oldest first. */
function between(releases: readonly ReleaseUpgrade[], from: string, to: string): ReleaseUpgrade[] {
  return releases
    .filter(({ version }) => compareVersions(version, from) > 0 && compareVersions(version, to) <= 0)
    .toSorted((a, b) => compareVersions(a.version, b.version));
}

/** Why a copy on `from` must install another version before `to`; null when nothing holds it back. */
function holdBack(due: readonly ReleaseUpgrade[], from: string, to: string): string | null {
  const floor = due
    .map(({ minFrom }) => minFrom)
    .filter((version): version is string => version !== null && compareVersions(from, version) < 0)
    .toSorted(compareVersions)
    .at(-1);
  if (floor !== undefined)
    return `${to} needs a copy on ${floor} or newer; this one runs ${from}: upgrade to ${floor} first`;
  const stop = due.find(({ version, isStop }) => isStop && version !== to)?.version;
  return stop === undefined ? null : `${stop} is a required stop: upgrade to ${stop} first, then to ${to}`;
}

/**
 * The plan from the version a copy runs to the target: every step and check of the breaking releases between them.
 *
 * @remarks
 * A target that is not newer gives an empty plan. Either version not a release's (`0.5.0`) is a refusal.
 */
export function planUpgrade(releases: readonly ReleaseUpgrade[], from: string, to: string): UpgradePlan {
  const wrong = [from, to].find((version) => !isRelease(version));
  if (wrong !== undefined) return { ok: false, reason: `${wrong} is not a release's version` };
  const due = between(releases, from, to);
  const reason = holdBack(due, from, to);
  if (reason !== null) return { ok: false, reason };
  return {
    ok: true,
    steps: due.flatMap(({ version, steps }) => steps.map((step) => ({ ...step, release: version }))),
    checks: due.flatMap(({ version, postChecks }) => postChecks.map((check) => ({ ...check, release: version }))),
  };
}

/**
 * The version an edge build is planned to (#374): the newest upgrade file's, or the copy's own version when there is
 * no file; a file not newer than the copy gives an empty plan (`planUpgrade`).
 *
 * @remarks
 * An edge build carries the upgrade files of the releases not cut yet; each of their steps still runs only where its
 * own check holds on the copy, so a copy that already took one on an earlier edge build skips it.
 */
export function edgePlanTarget(releases: readonly ReleaseUpgrade[], from: string): string {
  const versions = releases.map(({ version }) => version);
  return versions.toSorted(compareVersions).at(-1) ?? from;
}
