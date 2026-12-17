// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The factories of `test/factories.ts`: each one's defaults written out, a fresh object on every call, an override
 * that changes only its field, and the Jira shapes passing the parser the real answers pass.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { moneyOf } from '@vikha/domain';
import { ITEM } from '../../src/infrastructure/parse.ts';
import { isChallenge, isVerifier, redirectProblem } from '../../src/domain/access.ts';
import { COST, RECEIPT } from '../../src/interface/agentRecords.ts';
import {
  makeAgentCost,
  makeAgentReceipt,
  makeAuthorizationAsk,
  makeChange,
  makeEmail,
  makeFields,
  makeInvoicedReceipt,
  makeIssuedCode,
  makeLogEntry,
  makeMember,
  makeReceipt,
  makeRegistration,
  makeReleaseUpgrade,
  makeRequest,
  makeStoredFee,
  makeStoredTool,
  makeTimeOff,
  makeTokenAsk,
  makeUpgradeStep,
  makeWorld,
} from '../factories.ts';

test('an email is invented, at Acme', () => {
  assert.deepEqual([makeEmail(), makeEmail('pm')], ['dana@acme.example', 'pm@acme.example']);
});

test('a member is Dana, full time, never away', () => {
  assert.deepEqual(makeMember(), { id: 'dev-1', name: 'Dana', weekHours: 40, aliases: [], email: '', away: [] });
});

test('a time off is one whole day that names Danka', () => {
  assert.deepEqual(makeTimeOff(), {
    summary: 'Vacation — Danka',
    first: '2026-12-02',
    last: '2026-12-02',
    creator: '',
    hours: null,
  });
});

test('a log entry is a change of Dana with its action and no comment', () => {
  assert.deepEqual(makeLogEntry('cost.add'), {
    at: '2026-12-03T14:05',
    by: 'dev-1',
    action: 'cost.add',
    summary: 'Received',
    comment: '',
  });
});

test('the receipts are of euros, by hand and against an invoice at the NBU rate', () => {
  assert.deepEqual(
    [makeReceipt(), makeInvoicedReceipt()],
    [
      { date: '2026-12-02', amount: moneyOf(1000, 'EUR'), rate: 1.15, rateSource: 'manual' },
      { date: '2026-12-03', amount: moneyOf(150.5, 'EUR'), invoice: 'A-1', rate: 1.0749, rateSource: 'nbu' },
    ],
  );
});

test('a tool is a monthly plan of 30 USD for three seats of project alpha through 2026', () => {
  const tool = makeStoredTool();
  assert.deepEqual(
    [tool.kind, tool.billing, tool.amount, tool.seats, tool.project, tool.from, tool.to, tool.owner],
    ['tool', 'month', moneyOf(30, 'USD'), 3, 'alpha', '2026-01-01', '2026-12-31', null],
  );
});

test("a fee is 300 EUR paid once by Dana for the fixtures' first payment, at the NBU rate", () => {
  const fee = makeStoredFee();
  assert.deepEqual(
    [fee.kind, fee.billing, fee.amount, fee.payments, fee.owner, fee.rate, fee.rateSource, fee.seats, fee.to],
    ['fee', 'once', moneyOf(300, 'EUR'), ['PL-1'], 'dev-1', 1.08, 'nbu', null, null],
  );
});

test('a request is a GET with no headers and five seconds to answer', () => {
  assert.deepEqual(makeRequest('http://127.0.0.1:1/a'), {
    method: 'GET',
    url: 'http://127.0.0.1:1/a',
    headers: {},
    timeout: 5,
  });
});

test('a Jira item made of the factories passes the parser of real answers unchanged', () => {
  const item = { key: 'AC-1', fields: makeFields(), changelog: { histories: [{ items: [makeChange()] }] } };
  assert.deepEqual(ITEM.parse(item), item);
  assert.deepEqual(
    [
      item.fields.summary,
      item.fields.status?.name,
      item.fields.duedate,
      item.changelog.histories[0]?.items[0]?.toString,
    ],
    ['Launch', 'In Progress', '2026-12-04', 'Done'],
  );
});

test('each call is a fresh object, so a test that changes one leaves the next untouched', () => {
  const first = makeMember();
  assert.notEqual(makeMember(), first);
  assert.notEqual(makeMember().aliases, first.aliases);
  assert.notEqual(makeStoredFee().payments, makeStoredFee().payments);
});

test('an override changes only its own field', () => {
  const half = makeTimeOff({ hours: 2 });
  assert.deepEqual(
    [half.hours, half.summary, half.first, half.last],
    [2, 'Vacation — Danka', '2026-12-02', '2026-12-02'],
  );
});

test('what an agent sends for a receipt is 100 on PL-1 for Dev One, and passes the tool’s schema', () => {
  const sent = makeAgentReceipt({ rate: 1.1 });
  assert.deepEqual(
    [makeAgentReceipt(), RECEIPT.parse(sent), makeAgentReceipt() === makeAgentReceipt()],
    [
      { payment: 'PL-1', date: '2026-12-02', amount: 100, by: 'dev-1', comment: 'from the bank statement' },
      { payment: 'PL-1', date: '2026-12-02', amount: 100, rate: 1.1, by: 'dev-1', comment: 'from the bank statement' },
      false,
    ],
  );
});

test('what an agent sends for a procurement is a monthly 30 USD tool for Dev One, and passes the tool’s schema', () => {
  const sent = makeAgentCost({ title: 'Hosting' });
  assert.deepEqual(
    [makeAgentCost(), COST.parse(sent).title, makeAgentCost() === makeAgentCost()],
    [
      {
        ...{ kind: 'tool', title: 'Design seats', vendor: 'Acme', project: null, amount: 30, currency: 'USD' },
        ...{ billing: 'month', from: '2026-12-01', by: 'dev-1', comment: 'new seat' },
      },
      'Hosting',
      false,
    ],
  );
});

test('a registration is the Acme Agent with one callback on its own machine, which the domain lets it register', () => {
  const registration = makeRegistration();
  assert.deepEqual(
    [registration, redirectProblem(registration.redirectUris[0] ?? '')],
    [{ name: 'Acme Agent', redirectUris: ['http://localhost:4100/callback'] }, null],
  );
});

test('an authorization ask is the first client asking for a code with an S256 challenge of the PKCE shape', () => {
  const ask = makeAuthorizationAsk();
  assert.deepEqual(
    [ask, isChallenge(ask.challenge ?? '')],
    [
      {
        responseType: 'code',
        clientId: 'client-1',
        redirectUri: 'http://localhost:4100/callback',
        challenge: 'c'.repeat(43),
        challengeMethod: 'S256',
        state: 'state-1',
        resource: 'https://vikha.acme.example/mcp',
      },
      true,
    ],
  );
});

test('a token ask exchanges the first code with a verifier of the PKCE shape', () => {
  const ask = makeTokenAsk();
  assert.deepEqual(
    [ask, isVerifier(ask.verifier ?? '')],
    [
      {
        clientId: 'client-1',
        code: 'secret-1',
        redirectUri: 'http://localhost:4100/callback',
        verifier: `${'c'.repeat(43)}-verifier`,
        resource: 'https://vikha.acme.example/mcp',
      },
      true,
    ],
  );
});

test('an issued code is read only, kept as a SHA-256 in hex, for five minutes from the stopped clock', () => {
  assert.deepEqual(makeIssuedCode(), {
    digest: 'a'.repeat(64),
    client: 'client-1',
    redirectUri: 'http://localhost:4100/callback',
    challenge: 'c'.repeat(43),
    resource: 'https://vikha.acme.example/mcp',
    rights: 'read',
    expiresAt: 1_800_000_300,
  });
});

test('each access factory makes a fresh object, and an override changes only its own field', () => {
  const [first, second] = [makeRegistration(), makeRegistration()];
  assert.deepEqual(
    [first === second, first.redirectUris === second.redirectUris, makeTokenAsk({ code: 'secret-9' })],
    [false, false, { ...makeTokenAsk(), code: 'secret-9' }],
  );
});

test('an upgrade step renames 0001_acme, checked first, and a release upgrade is 1.2.0 with that one step', () => {
  const step = makeUpgradeStep({ id: 'other' });
  assert.deepEqual(
    [makeUpgradeStep(), step.id, step.what, makeUpgradeStep() === makeUpgradeStep()],
    [
      {
        ...{ id: 'rename-acme', runs: 'sql', what: 'Rename the recorded migration 0001_acme.' },
        appliesIf: "SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '0001_acme')",
        action: "UPDATE schema_migrations SET version = '20270101000000_acme' WHERE version = '0001_acme'",
        verify: "SELECT NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '0001_acme')",
        undo: "UPDATE schema_migrations SET version = '0001_acme' WHERE version = '20270101000000_acme'",
      },
      'other',
      'Rename the recorded migration 0001_acme.',
      false,
    ],
  );
  const release = makeReleaseUpgrade({ isStop: true });
  assert.deepEqual(
    [makeReleaseUpgrade(), [release.isStop, release.version], makeReleaseUpgrade() === makeReleaseUpgrade()],
    [
      { version: '1.2.0', minFrom: null, isStop: false, steps: [makeUpgradeStep()], postChecks: [] },
      [true, '1.2.0'],
      false,
    ],
  );
});

test('the world of a run reads nothing and prints nowhere unless a test gives its own, keeping the parts it is given', async () => {
  const printed: string[] = [];
  const world = makeWorld({ env: {} });
  world.print('plan');
  const own = makeWorld({ print: (text: string) => printed.push(text) });
  own.print('plan');
  assert.deepEqual(
    [await world.input(), world.env, printed, makeWorld({}) === makeWorld({})],
    ['', {}, ['plan'], false],
  );
});
