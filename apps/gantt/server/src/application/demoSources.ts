// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the steps that put the invented studio in read, and who takes them: made once for all of them (`demo.ts`). */
import { BY_ITSELF, type AuthoredCopy, type ReadingAsker, type SavingAsker } from './author.ts';
import type { Clock, TeamSource } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** The parts every step reads. */
export interface DemoStepParts {
  readonly plans: PlanService;
  readonly clock: Clock;
  readonly team: TeamSource;
}

/** Who takes each step: one with the owner's rights and no address, so a change is recorded by the person it names. */
export const DEMO_ASKER: ReadingAsker & SavingAsker = {
  ...BY_ITSELF,
  email: null,
  again: () => Promise.resolve(DEMO_ASKER),
};

/** The parts as the use cases read them: beside a copy that knows its team and holds no workspace yet. */
export function demoSources<Given extends DemoStepParts>(parts: Given): Given & { readonly copy: AuthoredCopy } {
  return { ...parts, copy: { held: () => null, team: () => parts.team.read() } };
}
