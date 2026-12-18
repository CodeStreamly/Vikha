// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo workspace filled through the use cases the page and an agent call: its payments imported, its
 * procurements added, its members' access set by the owner.
 *
 * @remarks
 * Its tasks need no step: the demo's task source is the invented tracker. Each step records who did it, as any change
 * does, so the demo's history reads as a studio's would.
 */
import { workspaceMember } from '@vikha/domain';
import type { DemoContent } from './ports.ts';
import type { TeamAccess } from './teamAccess.ts';
import type { CostsService, PaymentsService } from './money.ts';
import type { PlanService } from './refresh.ts';

/** Why each change of the demo was made, as its history says. */
const SET_UP = 'Set up with the demo';

/** Where the demo is filled: its parts, its invented content, its members, its owner and the day it was made. */
interface DemoFilling {
  readonly parts: { readonly plans: PlanService; readonly money: PaymentsService; readonly costs: CostsService };
  readonly content: DemoContent;
  readonly team: TeamAccess;
  readonly owner: string;
  readonly made: string;
}

/** The money received on the demo's payments, each added to what its payment already holds, as the PM. */
async function receive({ parts, content, made }: DemoFilling): Promise<void> {
  for (const { payment: id, ...receipt } of content.receipts(made)) {
    const { plan } = await parts.plans.last();
    const payment = plan.payments?.find((one) => one.id === id);
    const held = payment?.received ?? [];
    const change = { action: 'receipt.add' as const, by: content.seat, summary: `Received on ${id}`, comment: SET_UP };
    await parts.money.save({ id, seen: payment?.log?.length ?? 0 }, [...held, receipt], change);
  }
}

/**
 * The demo's payments, money received, procurements and members, each through its use case; a member the studio
 * names with the owner's email is left out, since the owner is already in.
 */
export async function fillDemo(filling: DemoFilling): Promise<void> {
  const { parts, content, team, owner, made } = filling;
  await parts.money.importFile({ read: () => Promise.resolve(content.payments(made)) });
  await receive(filling);
  const { plan } = await parts.plans.last();
  const ids = new Map(plan.projects.map((project) => [project.name, project.id]));
  const idOf = (name: string): string | null => ids.get(name) ?? null;
  for (const cost of content.costs(made)) {
    const change = { action: 'cost.add' as const, by: content.seat, summary: `Added ${cost.title}`, comment: SET_UP };
    const project = cost.project === null ? null : idOf(cost.project);
    await parts.costs.save({ ...cost, id: null, project, log: [] }, change);
  }
  const others = content.members().filter((member) => member.email.toLowerCase() !== owner.toLowerCase());
  for (const { email, person, role, projects } of others) {
    const access = projects === null ? {} : { projects: projects.flatMap((name) => idOf(name) ?? []) };
    await team.change(owner, workspaceMember({ email, person, role, access }), SET_UP);
  }
}
