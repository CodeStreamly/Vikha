// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The command `upgrade-plan <from> <to>`: the release's upgrade manifest on standard input, the steps a copy on
 * `from` takes to reach `to` on standard output, for `deploy/upgrade.sh`.
 *
 * @remarks
 * `upgrade.sh` runs it in the new release's own image (`docker run ... node src/main.ts upgrade-plan`), so a copy's
 * machine needs nothing but Docker. The plan is written as records of seven fields, each field ended by a NUL byte, so
 * the shell reads commands with any character but NUL as they are (`read -r -d ''`):
 * `step <release>/<id> <runs> <what> <applies_if> <do> <verify>`, and a check after the start in the same shape,
 * `check <release>/<id> <runs> <what>`, two empty fields (it always applies and does nothing) and the check as its
 * verify. The manifest is `{"releases": [...]}`, one entry per upgrade file (`scripts/checks/upgrade_files.py` holds
 * their shape); fields the plan needs not are left alone. A target of `edge` plans an edge build (#374): to the
 * newest upgrade file newer than `from`.
 */
import { z } from 'zod';
import { EDGE } from '../domain/channels.ts';
import {
  edgePlanTarget,
  planUpgrade,
  type Planned,
  type ReleaseUpgrade,
  type UpgradeCheck,
  type UpgradeStep,
} from '../domain/upgrades.ts';

/** How a step runs. */
const RUNNER = z.enum(['sql', 'shell']);

/** A step as an upgrade file writes it. */
const STEP = z
  .object({
    id: z.string(),
    runs: RUNNER,
    what: z.string(),
    applies_if: z.string(),
    do: z.string(),
    verify: z.string(),
    undo: z.string(),
  })
  .transform(({ applies_if: appliesIf, do: action, ...rest }) => ({ ...rest, appliesIf, action }));

/** A check after the start. */
const CHECK = z.object({ id: z.string(), runs: RUNNER, what: z.string(), check: z.string() });

/** The manifest: one entry per breaking release. */
const MANIFEST: z.ZodType<readonly ReleaseUpgrade[]> = z
  .object({
    releases: z.array(
      z
        .object({
          version: z.string(),
          min_from: z.string().nullable(),
          stop: z.boolean(),
          steps: z.array(STEP),
          post_checks: z.array(CHECK),
        })
        .transform(({ version, min_from: minFrom, stop, steps, post_checks: postChecks }) => ({
          version,
          minFrom,
          isStop: stop,
          steps,
          postChecks,
        })),
    ),
  })
  .transform(({ releases }) => releases);

/** One record: its fields, each ended by a NUL byte. */
function record(fields: readonly string[]): string {
  return fields.map((field) => `${field}\0`).join('');
}

/** A step as the shell reads it. */
function stepRecord(step: Planned<UpgradeStep>): string {
  const { release, id, runs, what, appliesIf, action, verify } = step;
  return record(['step', `${release}/${id}`, runs, what, appliesIf, action, verify]);
}

/** A check as the shell reads it: it always applies, does nothing, and its check is its verify. */
function checkRecord(check: Planned<UpgradeCheck>): string {
  return record(['check', `${check.release}/${check.id}`, check.runs, check.what, '', '', check.check]);
}

/** Where the command reads the manifest and writes the plan, and where it says why it refuses. */
interface PlanIo {
  readonly input: () => Promise<string>;
  readonly print: (text: string) => void;
  readonly say: (line: string) => void;
}

/** The releases in the manifest's text, or why it is not a manifest. */
function releasesIn(text: string): readonly ReleaseUpgrade[] | string {
  try {
    return MANIFEST.parse(JSON.parse(text));
  } catch (error) {
    return `the manifest does not read: ${String(error)}`;
  }
}

/** `upgrade-plan <from> <to>`: the plan printed, 0; a refusal or a wrong manifest said, 1; wrong arguments, 2. */
export async function upgradePlanCommand(args: readonly string[], io: PlanIo): Promise<number> {
  const [from, to, ...rest] = args;
  if (from === undefined || to === undefined || rest.length > 0) {
    io.say('usage: node src/main.ts upgrade-plan <from> <to, or edge> < upgrade-manifest.json');
    return 2;
  }
  const releases = releasesIn(await io.input());
  const plan =
    typeof releases === 'string'
      ? { ok: false as const, reason: releases }
      : planUpgrade(releases, from, to === EDGE ? edgePlanTarget(releases, from) : to);
  if (!plan.ok) {
    io.say(`upgrade: ${plan.reason}`);
    return 1;
  }
  io.print([...plan.steps.map(stepRecord), ...plan.checks.map(checkRecord)].join(''));
  return 0;
}
