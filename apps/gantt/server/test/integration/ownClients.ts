// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The stores of a copy's two sign-in clients on a real PostgreSQL, and a client taken into use through them. */
import type { Kysely } from 'kysely';
import type { ClientInUse, KeptTrial } from '../../src/application/signInTrialPorts.ts';
import { DbCopyClients } from '../../src/infrastructure/database/copyClients.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbSignInTrials } from '../../src/infrastructure/database/signInTrials.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeCopyClient } from '../ownSignIn.ts';
import { KeptReports } from '../serving.ts';
import { makePassing, makeToTry } from '../signInClients.ts';
import { makeKey } from '../workspaces.ts';

/** The stores of the two clients, and where a secret they cannot open is reported. */
interface OwnClients {
  readonly clients: DbCopyClients;
  readonly trials: DbSignInTrials;
  readonly reports: KeptReports;
}

/** The clients of a copy with this key. */
export function clientsOver(db: Kysely<Database>, key = makeKey()): OwnClients {
  const [sealer, reports] = [new Sealer(key), new KeptReports()];
  return { clients: new DbCopyClients(db, sealer, reports), trials: new DbSignInTrials(db, sealer, reports), reports };
}

/** This client put on trial by Dana Reyes. */
export function tried({ trials }: Pick<OwnClients, 'trials'>, client: ClientInUse): Promise<KeptTrial> {
  const { id, audience } = client;
  return trials.keep(makeToTry({ id, audience: audience.kind, secret: client.secret() ?? '' }), 'Dana Reyes');
}

/** This client taken into use as a passed trial does: Dana saves it, and her account passes. */
export async function takenIntoUse(over: OwnClients, client = makeCopyClient()): Promise<ClientInUse | null> {
  const { audience } = client;
  const { attempt } = await tried(over, client);
  return over.clients.keep(attempt, makePassing({ domain: audience.kind === 'company' ? audience.domain : null }));
}
