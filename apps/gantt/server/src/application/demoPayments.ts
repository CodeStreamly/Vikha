// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The invented studio's payments not settled yet, added when the demo was made, through the use case the page calls. */
import { BY_ITSELF } from './author.ts';
import type { DemoStepParts } from './demoSources.ts';
import type { PaymentsService } from './money.ts';
import type { DemoContent } from './ports.ts';

/** What the payments are added through, the plan that knows their projects, and the clock that says the day. */
interface AddingSources extends Pick<DemoStepParts, 'plans' | 'clock'> {
  readonly money: Pick<PaymentsService, 'add'>;
}

/**
 * Add the demo's payments not settled yet as the PM, for this reason.
 *
 * @throws RefusedError when the plan has no project of the name one is of.
 */
export async function payDemo(
  { money, plans, clock }: AddingSources,
  content: DemoContent,
  comment: string,
): Promise<void> {
  const { plan } = await plans.last();
  const ids = new Map(plan.projects.map(({ name, id }) => [name, id]));
  const asked = { ...BY_ITSELF, change: { action: 'payment.add', by: content.seat, comment } } as const;
  for (const payment of content.unsettled(clock.today())) {
    await money.add({ ...payment, project: ids.get(payment.project) ?? payment.project }, asked);
  }
}
