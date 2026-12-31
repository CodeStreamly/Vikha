// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo's invented studio beyond its tasks: its team and time off, and what a span of days adds to its books.
 *
 * @remarks
 * The books are the payments that became known, the money received and the procurements booked, each in the shape its
 * use case takes and consistent with the tracker's tasks. The days are fixed (Friday 2026-12-18, a month on, a year on); the names are
 * Faker's, so the tests assert the rules, never a name.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { DemoSpan } from '../../src/application/ports.ts';
import { monthStart } from '../../src/infrastructure/demo/calendar.ts';
import { companyName, SEEDS, seeded } from '../../src/infrastructure/demo/random.ts';
import { STUDIO } from '../../src/infrastructure/demo/content.ts';
import { workOn } from '../../src/infrastructure/demo/work.ts';
import { parsed, PAYMENTS } from '../../src/infrastructure/parse.ts';

const TODAY = '2026-12-18';
const A_MONTH_ON = '2027-01-18';
const A_YEAR_ON = '2027-12-17';

/** What a demo holds once made on the day: everything up to it. */
function madeOn(day: string): ReturnType<typeof STUDIO.events> {
  return STUDIO.events({ after: null, upTo: day });
}

/** Each part of the books as one line per record, to compare two of them. */
function linesOf(span: DemoSpan): string[][] {
  const { payments, receipts, costs } = STUDIO.events(span);
  return [
    payments.payments.map((payment) => JSON.stringify(payment)),
    receipts.map((receipt) => JSON.stringify(receipt)),
    costs.map((cost) => JSON.stringify(cost)),
  ];
}

test('a demo made on one day and caught up a month later holds exactly what one made a month later holds', () => {
  const caught = [linesOf({ after: null, upTo: TODAY }), linesOf({ after: TODAY, upTo: A_MONTH_ON })];
  const merged = [0, 1, 2].map((part) => [...(caught[0]?.[part] ?? []), ...(caught[1]?.[part] ?? [])].toSorted());
  const whole = linesOf({ after: null, upTo: A_MONTH_ON }).map((lines) => lines.toSorted());
  const doubled = (caught[1] ?? []).map((lines, part) => lines.filter((line) => caught[0]?.[part]?.includes(line)));
  assert.deepEqual([merged, doubled], [whole, [[], [], []]]);
});

test('a span with no new day adds nothing', () => {
  assert.deepEqual(linesOf({ after: TODAY, upTo: TODAY }), [[], [], []]);
});

test('every month from January 2026 to a day a year on has money received or a payment falling due', () => {
  const { payments, receipts } = madeOn(A_YEAR_ON);
  const months = new Set([
    ...receipts.map((receipt) => receipt.date.slice(0, 7)),
    ...payments.payments.flatMap((payment) => payment.due_by_contract?.slice(0, 7) ?? []),
  ]);
  const quiet: string[] = [];
  for (let month = 0; monthStart(month) <= A_YEAR_ON; month += 1) quiet.push(monthStart(month).slice(0, 7));
  assert.deepEqual([quiet.filter((month) => !months.has(month)), quiet.length], [[], 24]);
});

test('no money is received after the day, and payments are expected and procurements booked up to six months ahead', () => {
  const { payments, receipts, costs } = madeOn(TODAY);
  const dues = payments.payments.map((payment) => payment.due_by_contract ?? '').toSorted();
  const froms = costs.map((cost) => cost.from).toSorted();
  assert.deepEqual(
    [
      receipts.filter((receipt) => receipt.date > TODAY),
      (dues.at(-1) ?? '') > '2027-04-18',
      (froms.at(-1) ?? '') > TODAY,
    ],
    [[], true, true],
  );
  assert.deepEqual([froms.filter((from) => from > '2027-06-18'), froms[0]], [[], '2026-01-01']);
});

test("the payments pass the payments file's own check unchanged, with the studio's planning rates", () => {
  const doc = madeOn(TODAY).payments;
  const checked: unknown = JSON.parse(JSON.stringify(parsed(PAYMENTS, JSON.stringify(doc))));
  assert.deepEqual(
    [checked, doc.settings],
    [doc, { rates_to_usd: { USD: 1, EUR: 1.08, GBP: 1.27 }, paid_when_received_share: 0.95 }],
  );
});

test('every payment is paid in full in the end: some late, some in two parts, the rest about their due day', () => {
  const { payments, receipts } = madeOn(A_YEAR_ON);
  const settled = payments.payments.filter((payment) => (payment.due_by_contract ?? '') < '2027-09-01');
  const kinds = settled.map((payment) => {
    const own = receipts.filter((receipt) => receipt.payment === payment.id);
    const paid = own.reduce((sum, receipt) => sum + receipt.amount, 0);
    const delay = Math.max(
      ...own.map((receipt) => Date.parse(receipt.date) - Date.parse(payment.due_by_contract ?? '')),
    );
    if (paid !== payment.amount) return 'short';
    if (delay > 40 * 86_400_000) return 'late';
    return own.length === 2 ? 'in two parts' : 'on time';
  });
  assert.deepEqual([...new Set(kinds)].toSorted(), ['in two parts', 'late', 'on time']);
});

test("every milestone and invoice task a payment names is one of the tracker's tasks, and its project's", () => {
  const items = new Map(workOn(TODAY).map((task) => [task.item.key, task]));
  const named = madeOn(TODAY).payments.payments.flatMap((payment) =>
    [payment.milestone_epic, payment.invoice_task].flatMap((key) =>
      typeof key === 'string' ? [[key, payment.project]] : [],
    ),
  );
  const missing = named.filter(([key]) => !items.has(key ?? ''));
  const epics = named.filter(([key, project]) => items.get(key ?? '')?.project === project);
  assert.deepEqual([missing, epics.length], [[], named.length / 2]);
});

test('the studio pays monthly and yearly tools, its rent and accounting, contractors once, and one referral fee for the payment it brought', () => {
  const { costs, payments } = madeOn(TODAY);
  const kinds = [...new Set(costs.map((cost) => `${cost.kind} ${cost.billing}`))].toSorted();
  const fees = costs.filter((cost) => cost.kind === 'fee');
  const ids = new Set(payments.payments.map((payment) => payment.id));
  assert.deepEqual(
    [kinds, fees.length, fees.flatMap((fee) => fee.payments ?? []).filter((id) => ids.has(id)).length],
    [['contractor once', 'fee once', 'overhead month', 'tool month', 'tool year'], 1, 1],
  );
});

test("the team's time off starts from January 2026 up to six months ahead; the PM's seat has no hours of its own", () => {
  const people = STUDIO.team(TODAY).person ?? [];
  const days = people
    .flatMap((person) => person.away ?? [])
    .map((range) => range.slice(0, 10))
    .toSorted();
  assert.deepEqual(
    [
      people.map((person) => [person.account, person.week_hours]),
      days[0]?.slice(0, 7),
      (days.at(-1) ?? '') <= '2027-06-18',
    ],
    [
      [
        ['acct-pm', undefined],
        ['acct-nadia', 40],
        ['acct-omar', 32],
        ['acct-lee', 40],
        ['acct-sofia', 40],
        ['acct-theo', 24],
      ],
      '2026-01',
      true,
    ],
  );
  assert.equal(STUDIO.seat, 'acct-pm');
});

test('a later day keeps the earlier time off and adds to it', () => {
  const before = (STUDIO.team(TODAY).person ?? []).map((person) => person.away ?? []);
  const after = (STUDIO.team(A_YEAR_ON).person ?? []).map((person) => person.away ?? []);
  assert.deepEqual(
    after.map((ranges, index) => ranges.slice(0, before[index]?.length)),
    before,
  );
});

test("each member is a person of the team, under the team's own email; Omar sees only the apps and data platforms", () => {
  const emails = new Map((STUDIO.team(TODAY).person ?? []).map((person) => [person.account, person.email]));
  const [nadia, omar] = STUDIO.members(TODAY);
  const kinds = [...new Set((omar?.projects ?? []).map((name) => name.replace(/^.* — /u, '')))].toSorted();
  assert.deepEqual(
    [nadia, [omar?.email, emails.get(omar?.person ?? ''), omar?.role], kinds],
    [
      { email: 'nadia@studio.example', person: 'acct-nadia', role: 'manager', projects: null },
      ['omar@studio.example', 'omar@studio.example', 'member'],
      ['Data platform', 'Mobile app'],
    ],
  );
});

test('#434: the studio’s photo is a small PNG of a person of its team, for the page to show', () => {
  const emails = (STUDIO.team(TODAY).person ?? []).map((person) => person.email);
  const told = STUDIO.photos.map(({ email, picture }) => [emails.includes(email), picture.type, picture.bytes.length]);
  const begins = STUDIO.photos.map(({ picture }) => Buffer.from(picture.bytes).toString('latin1', 1, 4));
  assert.deepEqual([told, begins], [[[true, 'image/png', 1585]], ['PNG']]);
});

test('money received on the last day of a span is in it, and not in the span that starts after it', () => {
  const on = (span: DemoSpan): string[] =>
    STUDIO.events(span)
      .receipts.filter((one) => one.date === '2026-03-06')
      .map((one) => one.payment);
  assert.deepEqual(
    [on({ after: null, upTo: '2026-03-06' }), on({ after: '2026-03-06', upTo: TODAY })],
    [['PAY-21'], []],
  );
});

test("an invented company's name is one company: of Faker's list of three people, the first", () => {
  const names = Array.from({ length: 5 }, (_, part) => companyName(seeded(0, SEEDS.project, part)));
  assert.deepEqual(names, ['Corwin - Willms', 'Heller', 'Anderson - Denesik', 'Donnelly - Dickens', 'Thompson']);
});
