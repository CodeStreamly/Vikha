// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The routes that keep what people decide about the problems: a check, a problem that is not one, a mark on a task. */
import type { Change } from '@vikha/domain';
import type { Hono } from 'hono';
import type { Asker } from '../application/author.ts';
import { decideCheck, decideProblem, decidingSources, markItem } from '../application/decisions.ts';
import type { Bound, Ctx } from './answering.ts';
import { checkSave, markSave, problemSave } from './decisionBodies.ts';
import { authored, saved } from './money.ts';
import { servicesIn } from './requestWorkspace.ts';
import { askerIn } from './rights.ts';

/** What a decision is called in its answer and its refusals. */
type Said = Parameters<typeof saved>[1];

/** Keep what the body decides, by the person of the plan the request comes from. */
function deciding<Save extends { readonly change: Change<string> }>(
  c: Ctx,
  [read, said]: readonly [(text: string) => Save, Said],
  keep: (sources: ReturnType<typeof decidingSources>, save: Save, asker: Asker) => Promise<unknown>,
): Promise<Response> {
  const services = servicesIn(c);
  return saved(c, said, async (text) => {
    const save = read(text);
    const change = await authored(c, services, save.change);
    return keep(decidingSources(services), { ...save, change }, askerIn(c, services));
  });
}

/** A decision about a check, as it is read and called. */
const CHECK = [checkSave, { name: 'check', what: 'decision about a check', missing: 'project' }] as const;

/** A mark on a task, as it is read and called. */
const MARK = [markSave, { name: 'mark', what: 'mark on a task', missing: 'task' }] as const;

/** A decision about a problem, as it is read and called. */
const PROBLEM = [problemSave, { name: 'problem', what: 'decision about a problem', missing: 'problem' }] as const;

/** The routes of the decisions; what each of them needs is judged on the plan as the person sees it. */
export function decisionRoutes(app: Hono<Bound>): void {
  app.post('/api/problems/checks', (c) =>
    deciding(c, CHECK, (sources, { check, change }, asker) => decideCheck(sources, check, { asker, change })),
  );
  app.post('/api/problems/marks', (c) =>
    deciding(c, MARK, (sources, { mark, change }, asker) => markItem(sources, mark, { asker, change })),
  );
  app.post('/api/problems', (c) =>
    deciding(c, PROBLEM, (sources, { problem, change }, asker) => decideProblem(sources, problem, { asker, change })),
  );
}
