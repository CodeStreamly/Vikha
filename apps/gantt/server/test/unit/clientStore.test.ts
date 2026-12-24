// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The secret of a sign-in client read from the database: opened at each call, and reported once for each reading of the
 * client when the copy's key does not open it, however many ask for it; and the client its trial is begun with.
 *
 * @remarks
 * The database is a stand-in that answers every query with one row; the real one is in
 * `test/integration/copySignIn.test.ts` and `signInTrials.test.ts`.
 */
import assert from 'node:assert/strict';
import type { Kysely, KyselyPlugin } from 'kysely';
import { test } from 'vitest';
import { returnAddresses } from '../../src/domain/copyAddress.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbSignInTrials } from '../../src/infrastructure/database/signInTrials.ts';
import { ownSignInOver, signInSetupOver } from '../../src/infrastructure/ownSignIn.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { KeptReports } from '../serving.ts';
import { openDatabase } from '../servingEmpty.ts';
import { makeKey } from '../workspaces.ts';

/** What a secret that cannot be opened is reported with. */
const ABOUT = { source: 'sign-in client' };

/** A row of a client whose secret this key sealed, as either table of the clients gives it: in use, or on trial. */
function makeClientRow(key: Buffer): Record<string, unknown> {
  return {
    ...{ client_id: 'client-1', sealed_secret: new Sealer(key).seal('client-secret-1'), audience: null },
    ...{ set_by: 'Dana Reyes', at: '2027-01-15T08:00:00Z', tested_name: null, tested_email: null, passed: null },
    ...{ attempt: 'attempt-1', failure: null, reason: '' },
  };
}

/** A database that answers every query with this row. */
function openOver(row: Record<string, unknown>): Kysely<Database> {
  const answering: KyselyPlugin = {
    transformQuery: ({ node }) => node,
    transformResult: () => Promise.resolve({ rows: [row] }),
  };
  return openDatabase(() => undefined).withPlugin(answering);
}

/** A copy that starts with this key over a client that `sealedBy` sealed: its sign-in, its setup, what it reported. */
async function startedWith(key: Buffer, sealedBy: Buffer) {
  const [db, reports] = [openOver(makeClientRow(sealedBy)), new KeptReports()];
  const parts = { sealer: new Sealer(key), reporter: reports, addresses: returnAddresses([], '63300') };
  const own = await ownSignInOver(db, parts);
  return { own, setup: signInSetupOver(db, parts, own), reports };
}

test('a copy whose key does not open its client reports it once at its start, and no more when it is asked for', async () => {
  const { own, reports } = await startedWith(makeKey(), makeKey(9));
  const atStart = reports.reports.map(([error, about]) => [error instanceof Error, about]);
  const asked = [own.inUse()?.secret(), own.inUse()?.secret()];
  assert.deepEqual([atStart, asked, reports.reports.length], [[[true, ABOUT]], [null, null], 1]);
});

test('a copy whose key opens its client gives the secret at each call and reports nothing', async () => {
  const { own, reports } = await startedWith(makeKey(), makeKey());
  const asked = [own.inUse()?.secret(), own.inUse()?.secret()];
  assert.deepEqual([asked, reports.reports], [['client-secret-1', 'client-secret-1'], []]);
});

test('a client on trial that the key does not open is reported once for each time it is read', async () => {
  const reports = new KeptReports();
  const trials = new DbSignInTrials(openOver(makeClientRow(makeKey(9))), new Sealer(makeKey()), reports);
  const [first, second] = [await trials.kept(), await trials.kept()];
  const asked = [first?.secret(), first?.secret(), second?.secret()];
  assert.deepEqual(
    [asked, reports.reports.map(([, about]) => about)],
    [
      [null, null, null],
      [ABOUT, ABOUT],
    ],
  );
});

test('a trial begins at Google with the client kept on trial, to be answered at the one registered address', async () => {
  const { setup } = await startedWith(makeKey(), makeKey());
  const begun = await setup.trial.begin('https://vikha.local/auth/back');
  const { origin, searchParams } = new URL(begun?.url ?? '');
  assert.deepEqual(
    [begun?.attempt, origin, searchParams.get('client_id'), searchParams.get('redirect_uri')],
    ['attempt-1', 'https://accounts.google.com', 'client-1', 'http://127.0.0.1:63300/auth/back'],
  );
});
