// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The time off the invented studio's people asked for when the demo was made, each through its use case: every one asks
 * for their own, and the PM decides on some of it.
 */
import { ROLE_TEMPLATES, type KeptTimeOff, type TimeOffAction } from '@vikha/domain';
import { keepTimeOff, type TimeOffAsked, type TimeOffSources } from './keptTimeOff.ts';
import type { Clock, DemoContent, DemoRequest, TeamSource, TimeOffStore } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** The parts the time off is asked for through. */
export interface AskingParts {
  readonly plans: PlanService;
  readonly timeOff: TimeOffStore;
  readonly clock: Clock;
  readonly team: TeamSource;
}

/** One step of a request: who takes it, what it is, in words. */
interface Step {
  readonly by: string;
  readonly action: TimeOffAction;
  readonly summary: string;
}

/** The PM's step on the request; null when it still waits. */
function decisionOn({ decided }: DemoRequest, seat: string): Step | null {
  if (decided === null) return null;
  const isDeclined = decided === 'declined';
  const summary = isDeclined ? 'Declined the time off' : 'Approved the time off';
  return { by: seat, action: isDeclined ? 'timeOff.decline' : 'timeOff.approve', summary };
}

/** Ask for the demo's time off as each person, and decide on it as the PM, for this reason. */
export async function askDemo(parts: AskingParts, content: DemoContent, comment: string): Promise<void> {
  const { plans, timeOff, clock, team } = parts;
  const copy = { held: () => null, team: () => team.read() };
  const sources: TimeOffSources = { plans, timeOff, clock, copy };
  const who = { asker: { access: ROLE_TEMPLATES.owner, email: null }, role: 'owner' as const };
  const take = (step: Step, of: TimeOffAsked): Promise<KeptTimeOff> =>
    keepTimeOff(sources, of, { ...who, change: { ...step, comment } });
  for (const request of content.requests(clock.today())) {
    const { off } = request;
    const asking = { by: off.person, action: 'timeOff.ask', summary: 'Asked for time off' } as const;
    const { id, log } = await take(asking, { id: null, seen: 0, off });
    const decision = decisionOn(request, content.seat);
    if (decision !== null) await take(decision, { id, seen: log.length, off });
  }
}
