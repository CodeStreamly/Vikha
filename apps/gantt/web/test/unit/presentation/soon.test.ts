// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What GanttApp is told Vikha cannot do yet: each act named is one the design system knows, is refused without the
 * server being asked, and the acts beside it in the same window are saved as ever.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GanttAppProps } from '../../../../design-system/index.d.ts';
import { prepare, type ServerPlan } from '../../../src/domain/plan.ts';
import { appProps } from '../../../src/presentation/ganttPage.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makePropDeps } from '../../drawing.ts';
import { makePayment, plan } from '../../fixtures.ts';
import { makeKeptTimeOff } from '../../timeOff.ts';

const { GanttOffChain, GanttOffTable, GanttSoon } = await openDesignSystem();

/** The saves GanttApp makes through a payment's window, by their action. */
type PaymentSave = NonNullable<GanttAppProps['onPaymentSave']>;

/** GanttApp's props while the plan loads, with a payment's save that answers the payment and notes each action it is asked. */
function makeProps(asked: string[]): GanttAppProps {
  const onPaymentSave: PaymentSave = (payment, { action }) => {
    asked.push(action);
    return Promise.resolve(payment);
  };
  return appProps('loading', { ...makePropDeps(), onPaymentSave }, null);
}

/** What these actions of a payment's window come to on the page: the action when it is saved, else the refusal's kind. */
async function outcomes(actions: readonly Parameters<PaymentSave>[1]['action'][]): Promise<unknown[]> {
  const asked: string[] = [];
  const props = makeProps(asked);
  const save = { ...props, ...GanttSoon.fill(props) }.onPaymentSave;
  assert.ok(save);
  const made = actions.map((action) =>
    save(makePayment(), { action, by: 'dev-1', comment: '', summary: 's' }).then(
      () => null,
      (error: unknown) => (error instanceof Error && 'kind' in error ? error.kind : error),
    ),
  );
  return [...(await Promise.all(made)).filter((kind) => kind !== null), ...asked];
}

void test('GanttApp is told by name what Vikha cannot do yet, and nothing it does', () => {
  assert.deepEqual(makeProps([]).soon, [
    'onStageSave',
    'onWaitSave',
    'links.waiting',
    'item.move',
    'project.pages',
    'project.presale',
    'timeOff.end',
    'timeOff.open',
    'timeOff.sickSelf',
    'work.links',
    'work.typeNote',
    'payment.forecast',
    'invoice.add',
    'invoice.edit',
    'invoice.delete',
    'invoice.restore',
    'settings.people',
    'settings.fields',
    'settings.resolutions',
    'settings.waiting',
    'settings.keyDay',
    'settings.connectors',
    'settings.code',
    'settings.assistant',
    'settings.openAway',
    'settings.offChain',
  ]);
});

void test('every name GanttApp is told is one the design system marks', () => {
  const told = makeProps([]).soon ?? [];
  assert.ok(told.length > 0);
  assert.deepEqual(
    told.filter((name) => !GanttSoon.NAMES.includes(name)),
    [],
  );
});

void test('an invoice and the day a payment is expected are refused as not there yet, with nothing asked of the server', async () => {
  const actions = ['invoice.add', 'invoice.edit', 'invoice.delete', 'invoice.restore', 'payment.forecast'] as const;
  assert.deepEqual(await outcomes(actions), ['soon', 'soon', 'soon', 'soon', 'soon']);
});

void test('a payment added, changed, taken out and put back is saved as before', async () => {
  const actions = ['payment.add', 'payment.edit', 'payment.out', 'payment.back'] as const;
  assert.deepEqual(await outcomes(actions), ['payment.add', 'payment.edit', 'payment.out', 'payment.back']);
});

/** Acme: Pat owns it, Lee leads the team Pat and Dana are on. */
function makeLedTeam(): ServerPlan {
  const ids = ['pat', 'lee', 'dana'] as const;
  const people = ids.map((id) => ({ id, name: id, short: id, norm: 40 }));
  const roles = { pat: 'owner', lee: 'member', dana: 'member' } as const;
  const members = ids.map((person) => ({ person, role: roles[person], state: 'active' as const }));
  const teams = [{ id: 'site', name: 'Site', lead: 'lee', members: [...ids], claimLimit: null, cap: null }];
  return { ...plan(), people, members, teams };
}

void test('GanttApp is told that one yes is enough for time off of any kind, and who may give it', () => {
  const read = GanttOffTable.said(prepare(makeLedTeam()), makeProps([]).soon);
  const asked = { ...makeKeptTimeOff(), person: 'dana' };
  assert.deepEqual([GanttOffTable.one(read), GanttOffChain.asked(read, 'dana')], [true, undefined]);
  assert.deepEqual(GanttOffChain.deciders(read, asked), ['pat']);
});
