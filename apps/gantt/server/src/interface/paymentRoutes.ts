// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The routes of the payments: one added, and whatever is done to one already there - its receipts, its terms, what is
 * said of its money, that it is taken out or put back.
 *
 * @security whoever creates, changes or deletes payments on some project - the project of the payment is judged by the
 *   use case, what is typed is read strictly (`paymentBodies.ts`) and bound in every query, and who did it and when is
 *   the server's
 */
import type { GanttPayment } from '@vikha/domain';
import type { Hono } from 'hono';
import { NOT_REMEMBERED } from '../domain/naming.ts';
import type { Bound, Ctx } from './answering.ts';
import { authored, saved } from './money.ts';
import { paymentAdded, paymentSave } from './paymentBodies.ts';
import { servicesIn } from './requestWorkspace.ts';
import { namingRightsIn, rightsIn } from './rights.ts';
import type { Services } from './services.ts';

/** A payment added, recorded by the person the request comes from. */
function addedPayment(c: Ctx, services: Services): Promise<Response> {
  return saved(c, { name: 'payment', what: 'new payment' }, async (text) => {
    const { payment, change } = paymentAdded(text);
    return services.money.add(payment, { rights: rightsIn(c), change: await authored(c, services, change) });
  });
}

/** What was sent of the payment of this id kept, recorded by the person the request comes from. */
async function paymentKept(c: Ctx, services: Services, [id, text]: readonly [string, string]): Promise<GanttPayment> {
  const sent = paymentSave(text);
  const { money } = services;
  const opened = { id, seen: sent.seen, rights: rightsIn(c) };
  if ('said' in sent) return money.say(opened, await authored(c, services, sent.said));
  if ('kind' in sent) {
    const change = await authored(c, services, sent.change);
    return sent.kind === null ? money.putBack(opened, change) : money.takeOut(opened, sent.kind, change);
  }
  if ('received' in sent) return money.save(opened, sent.received, await authored(c, services, sent.change));
  if ('terms' in sent.asked && sent.asked.remember === true) namingRightsIn(c, NOT_REMEMBERED);
  return money.change(opened, sent.asked, await authored(c, services, sent.change));
}

/** The routes of the payments. */
export function paymentRoutes(app: Hono<Bound>): void {
  app.post('/api/payments', (c) => addedPayment(c, servicesIn(c)));
  app.post('/api/payments/:id{[A-Za-z0-9._-]{1,64}}', (c) =>
    saved(c, { name: 'payment', what: 'receipt or payment change' }, (text) =>
      paymentKept(c, servicesIn(c), [c.req.param('id'), text]),
    ),
  );
}
