// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The queries each store sends for a list, on a real PostgreSQL: one row and twenty take the same number.
 *
 * @remarks
 * So no list asks the database once per row (an N+1). Each count is written out; the store is counted through the
 * database it is given (`queriesOf`), unchanged.
 */
import assert from 'node:assert/strict';
import { moneyOf, workspaceMember, type CostAction, type LogEntry, type WorkspaceMember } from '@vikha/domain';
import { sql } from 'kysely';
import { test } from 'vitest';
import type { IssuedToken } from '../../src/domain/access.ts';
import { termsOf } from '../../src/domain/stored.ts';
import { DbAgentConnections } from '../../src/infrastructure/database/agentConnections.ts';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbInvitations } from '../../src/infrastructure/database/invitations.ts';
import { DbRoles } from '../../src/infrastructure/database/keptRoles.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { DbTeam } from '../../src/infrastructure/database/team.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { NodeSecrets } from '../../src/infrastructure/secrets.ts';
import { seatOf } from '../memoryMembers.ts';
import { makeEmail, makeIssuedToken, makeLogEntry, makeReceipt, makeStoredTool } from '../factories.ts';
import { makeSentInvitation } from '../inviting.ts';
import { makeKnown, makeProjectStep, makeSites } from '../projects.ts';
import { importedDoc, storedPayment } from '../support.ts';
import { makeKey, makeTeamToml, makeWorkspaceDraft } from '../workspaces.ts';
import { issued } from './agentGrants.ts';
import { COPY_WORKSPACE, queriesOf, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';
import { keepRole } from './keptRoles.ts';
import { GIVING } from '../rights.ts';

/** Copies of the first imported payment, numbered from `from` to `to`, with its invoices, receipts and log. */
function makePayments(from: number, to: number): ReturnType<typeof importedDoc> {
  const imported = importedDoc();
  const first = storedPayment('PL-1', imported);
  const template = {
    ...first,
    invoices: [{ number: 'A-1', date: '2026-12-01', amount: moneyOf(1000, 'EUR') }],
    received: [makeReceipt()],
  };
  const ids = Array.from({ length: to - from + 1 }, (_, n) => `PL-${String(from + n)}`);
  return { ...imported, payments: ids.map((id) => ({ ...template, id })) };
}

/** The addition of a procurement, as its log keeps it. */
const ADDED = makeLogEntry<CostAction>('cost.add', { at: '2026-12-04T21:50', summary: 's', comment: 'c' });

/** People of a team file, `dev-1`... */
function makePeople(count: number): ReturnType<typeof makeTeamToml>['person'] {
  return Array.from({ length: count }, (_, n) => ({
    name: `Dev ${String(n + 1)}`,
    account: `dev-${String(n + 1)}`,
    week_hours: 30,
    aliases: [],
    away: [],
  }));
}

test('AC1: a counted database counts each statement sent, raw or in a transaction, not the transaction', async () => {
  await withMigrated(async (db) => {
    const counted = await queriesOf(db, async (counting) => {
      await sql`SELECT 1`.execute(counting);
      await counting.transaction().execute(async (trx) => {
        await trx.selectFrom('workspaces').select('id').execute();
      });
    });
    assert.equal(counted, 2);
  });
});

test('AC2: the payments are read in the same number of queries for one payment and for twenty', async () => {
  await withWorkspace(async (db) => {
    const store = new DbPayments(db, COPY_WORKSPACE);
    await store.load(makePayments(1, 1), '2026-12-01T10:00');
    const one = await queriesOf(db, (counting) => new DbPayments(counting, COPY_WORKSPACE).all());
    await store.load(makePayments(1, 20), '2026-12-01T10:00');
    const twenty = await queriesOf(db, (counting) => new DbPayments(counting, COPY_WORKSPACE).all());
    assert.deepEqual([one, twenty], [5, 5]);
  });
});

test('AC2: the procurements, their ids and their projects are read in the same number of queries for one and for twenty', async () => {
  await withWorkspace(async (db) => {
    const store = new DbCosts(db, COPY_WORKSPACE);
    const read = (): Promise<number> =>
      queriesOf(db, async (counting) => {
        const counted = new DbCosts(counting, COPY_WORKSPACE);
        await counted.all();
        await counted.ids();
        await counted.projectIds();
      });
    const keep = (n: number): Promise<unknown> =>
      store.keep(makeStoredTool({ id: `CO-${String(n).padStart(3, '0')}` }), ADDED, 0);
    await keep(1);
    const one = await read();
    for (let n = 2; n <= 20; n += 1) await keep(n);
    assert.deepEqual([one, await read()], [6, 6]);
  });
});

test('AC2: the members of a workspace are read in the same number of queries for one and for twenty', async () => {
  await withMigrated(async (db) => {
    const workspace = await new DbWorkspaces(db, new Sealer(makeKey())).keepFirst(makeWorkspaceDraft());
    const id = workspace?.id ?? '';
    const store = new DbMembers(db, assert.fail);
    const keep = (n: number): Promise<WorkspaceMember> =>
      store.change(
        id,
        seatOf({
          member: workspaceMember({ email: makeEmail(`dev${String(n)}`), person: `dev-${String(n)}`, role: 'member' }),
          by: makeEmail('nadia'),
          note: '',
        }),
      );
    await keep(1);
    const one = await queriesOf(db, (counting) => new DbMembers(counting, assert.fail).kept(id));
    for (let n = 2; n <= 20; n += 1) await keep(n);
    assert.deepEqual([one, await queriesOf(db, (counting) => new DbMembers(counting, assert.fail).kept(id))], [1, 1]);
  });
});

test('AC2: the roles of a workspace are read in the same number of queries for one and for twenty', async () => {
  await withMigrated(async (db) => {
    const id = (await new DbWorkspaces(db, new Sealer(makeKey())).keepFirst(makeWorkspaceDraft()))?.id ?? '';
    const read = (): Promise<number> => queriesOf(db, (counting) => new DbRoles(counting, assert.fail).kept(id));
    await keepRole(db, id, GIVING);
    const one = await read();
    for (let n = 2; n <= 20; n += 1) await keepRole(db, id, { ...GIVING, id: `R-${String(n)}` });
    assert.deepEqual([one, await read()], [1, 1]);
  });
});

test('AC2: the team is read in the same number of queries for one person and for twenty', async () => {
  await withMigrated(async (db) => {
    const workspaces = new DbWorkspaces(db, new Sealer(makeKey()));
    const id = (await workspaces.keepFirst(makeWorkspaceDraft()))?.id ?? '';
    await workspaces.keepTeam(id, makeTeamToml({ person: makePeople(1) }));
    const one = await queriesOf(db, (counting) => new DbTeam(counting, id).read());
    await workspaces.keepTeam(id, makeTeamToml({ person: makePeople(20) }));
    assert.deepEqual([one, await queriesOf(db, (counting) => new DbTeam(counting, id).read())], [1, 1]);
  });
});

test('AC3: importing one payment and importing twenty take the same number of queries', async () => {
  await withWorkspace(async (db) => {
    const load = (from: number, to: number): Promise<number> =>
      queriesOf(db, (counting) =>
        new DbPayments(counting, COPY_WORKSPACE).load(makePayments(from, to), '2026-12-01T10:00'),
      );
    assert.deepEqual([await load(1, 1), await load(2, 21)], [10, 10]);
    assert.equal((await new DbPayments(db, COPY_WORKSPACE).all()).length, 21);
  });
});

test('AC3: saving one receipt of a payment and saving twenty take the same number of queries', async () => {
  const step = makeLogEntry('receipt.add', { comment: 'bank', by: 'dev-1', summary: 'Received' });
  await withWorkspace(async (db) => {
    await new DbPayments(db, COPY_WORKSPACE).load(makePayments(1, 1), '2026-12-01T10:00');
    const save = (seen: number, count: number): Promise<number> =>
      queriesOf(db, (counting) =>
        new DbPayments(counting, COPY_WORKSPACE).keepReceipts(
          { id: 'PL-1', seen },
          Array.from({ length: count }, () => makeReceipt()),
          step,
        ),
      );
    assert.deepEqual([await save(0, 1), await save(1, 20)], [12, 12]);
  });
});

test('AC3: keeping a team of one person and of twenty take the same number of queries', async () => {
  await withMigrated(async (db) => {
    const id = (await new DbWorkspaces(db, new Sealer(makeKey())).keepFirst(makeWorkspaceDraft()))?.id ?? '';
    const keep = (count: number): Promise<number> =>
      queriesOf(db, (counting) =>
        new DbWorkspaces(counting, new Sealer(makeKey())).keepTeam(id, makeTeamToml({ person: makePeople(count) })),
      );
    assert.deepEqual([await keep(1), await keep(20)], [5, 5]);
  });
});

test('AC2: deleting a procurement with one step in its log and with twenty takes as many queries', async () => {
  const entry = (action: CostAction): LogEntry<CostAction> => makeLogEntry(action, { summary: 's', comment: 'c' });
  await withWorkspace(async (db) => {
    const store = new DbCosts(db, COPY_WORKSPACE);
    const remove = (seen: number): Promise<number> =>
      queriesOf(db, (counting) =>
        new DbCosts(counting, COPY_WORKSPACE).remove({ id: 'CO-002', seen }, entry('cost.delete')),
      );
    await store.keep(makeStoredTool(), ADDED, 0);
    const one = await remove(1);
    for (let seen = 2; seen < 20; seen += 2) {
      await store.restore({ id: 'CO-002', seen }, entry('cost.restore'));
      await store.remove({ id: 'CO-002', seen: seen + 1 }, entry('cost.delete'));
    }
    await store.restore({ id: 'CO-002', seen: 20 }, entry('cost.restore'));
    assert.deepEqual([one, await remove(21)], [7, 7]);
  });
});

/** Tokens numbered from `from` to `to`, the first a refresh token. */
function makeTokens(from: number, to: number): IssuedToken[] {
  return Array.from({ length: to - from + 1 }, (_, n) =>
    makeIssuedToken(from + n, { kind: n === 0 ? 'refresh' : 'access' }),
  );
}

test('AC3: starting a grant and turning its refresh token take as many queries for one token as twenty', async () => {
  await withWorkspace(async (db) => {
    const counted = (call: (whole: DbAgentConnections) => Promise<unknown>): Promise<number> =>
      queriesOf(db, (counting) => call(new DbAgentConnections(counting)));
    const started = async (from: number, to: number): Promise<number> => {
      const digest = new NodeSecrets().digest((await issued(db)).code);
      return counted((whole) => whole.redeem(digest, 1_800_000_000, makeTokens(from, to)));
    };
    const turned = (refresh: number, from: number, to: number): Promise<number> =>
      counted((whole) => whole.rotate(makeIssuedToken(refresh).digest, makeTokens(from, to), 1_800_000_000));
    const counts = [await started(1, 1), await started(2, 21), await turned(1, 22, 22), await turned(2, 23, 42)];
    assert.deepEqual(counts, [9, 9, 6, 6]);
  });
});

test('a project is changed in the same number of queries beside one and beside twenty', async () => {
  await withWorkspace(async (db) => {
    const run = async (count: number): Promise<number> => {
      await new DbProjects(db, COPY_WORKSPACE).keep(() => makeSites(count));
      const changed = { project: makeKnown({ id: `new${String(count)}` }), step: makeProjectStep() };
      const opened = { id: changed.project.id, seen: 0 };
      return queriesOf(db, (counting) => new DbProjects(counting, COPY_WORKSPACE).change(opened, () => changed));
    };
    assert.deepEqual([await run(1), await run(20)], [9, 9]);
  });
});

test('assigning a payment with its name remembered takes as many queries among one project as twenty', async () => {
  await withWorkspace(async (db) => {
    await new DbPayments(db, COPY_WORKSPACE).load(makePayments(1, 2), '2026-12-01T10:00');
    const run = async (id: string, count: number): Promise<number> => {
      await new DbProjects(db, COPY_WORKSPACE).keep(() => makeSites(count));
      const terms = termsOf(storedPayment('PL-1'));
      const step = { ...makeLogEntry('payment.assign', { summary: 'Assigned', comment: 'annex' }), before: terms };
      const named = { project: makeKnown({ id: `new${String(count)}` }), step: makeProjectStep() };
      return queriesOf(db, (counting) =>
        new DbPayments(counting, COPY_WORKSPACE).keepAssigned({ id, seen: 0 }, { terms, step }, () => named),
      );
    };
    assert.equal(await run('PL-1', 1), await run('PL-2', 20));
  });
});

test('the projects are read and kept in the same number of queries for one and for twenty', async () => {
  await withWorkspace(async (db) => {
    const run = (count: number): Promise<number> =>
      queriesOf(db, async (counting) => {
        const store = new DbProjects(counting, COPY_WORKSPACE);
        await store.keep(() => Array.from({ length: count }, (_, n) => makeKnown({ id: `site${String(n)}` })));
        await store.all();
      });
    assert.deepEqual([await run(1), await run(20)], [8, 8]);
  });
});

test('AC3: the invitations that wait for an address are read in one query, for one workspace as for two', async () => {
  await withMigrated(async (db) => {
    const ids = await twoWorkspaces(db);
    const read = (): Promise<number> =>
      queriesOf(db, (counting) => new DbInvitations(counting).openTo(makeEmail('omar'), 1_800_000_000));
    await new DbInvitations(db).send(ids[0], makeSentInvitation('one'));
    const one = await read();
    await new DbInvitations(db).send(ids[1], makeSentInvitation('two'));
    assert.deepEqual([one, await read()], [1, 1]);
  });
});
