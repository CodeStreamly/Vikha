// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Time off over HTTP (#423): `POST /api/time-off` keeps what a person asks for, or what one who may edit time off
 * enters and decides, and answers it as kept, with its history.
 *
 * @remarks
 * Whoever sees the plan may ask; what each of them may do is judged by the use case, so a person limited to a look
 * reaches it too. Answers: 200, 400 a malformed body, 403 one who may not, 404 time off or a person they do not see,
 * 409 changed since it was opened, 422 days or a step that do not fit.
 */
import type { Hono } from 'hono';
import { keepTimeOff, timeOffSources } from '../application/keptTimeOff.ts';
import type { Bound, Ctx } from './answering.ts';
import { authored, saved } from './money.ts';
import { servicesIn } from './requestWorkspace.ts';
import { askerIn, roleOfAsker } from './rights.ts';
import { timeOffSave } from './timeOffBodies.ts';

/** What time off is called in its answer and its refusals. */
const SAVING = { name: 'timeOff', what: 'time off', missing: 'time off or person' } as const;

/** Time off kept as the body says, by the person of the plan the request comes from. */
function kept(c: Ctx): Promise<Response> {
  const services = servicesIn(c);
  return saved(c, SAVING, async (text) => {
    const { change, ...asked } = timeOffSave(text);
    const by = { asker: askerIn(c, services), role: roleOfAsker(c, services) };
    return keepTimeOff(timeOffSources(services), asked, { ...by, change: await authored(c, services, change) });
  });
}

/** The route of the time off. */
export function timeOffRoutes(app: Hono<Bound>): void {
  app.post('/api/time-off', (c) => kept(c));
}
