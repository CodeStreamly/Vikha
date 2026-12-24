// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy's own client over its database: the client, the sessions it gives, the provider it is of and its calendars,
 * and setting it up.
 */
import type { Kysely } from 'kysely';
import { OwnSignIn } from '../application/ownSignIn.ts';
import type { ErrorReporter } from '../application/ports.ts';
import { SignInReturns } from '../application/signInReturns.ts';
import { SignInSetup } from '../application/signInSetup.ts';
import type { KeptTrial } from '../application/signInTrialPorts.ts';
import type { ReturnAddresses } from '../domain/copyAddress.ts';
import { GoogleAccounts } from './calendar/accounts.ts';
import { DbCopyClients } from './database/copyClients.ts';
import type { Database } from './database/schema.ts';
import { DbSignInSessions } from './database/signInSessions.ts';
import { DbSignInTrials } from './database/signInTrials.ts';
import { GoogleIdentities } from './google/identities.ts';
import { GoogleTrial } from './google/trial.ts';
import type { Sealer } from './sealing.ts';
import { NodeSecrets, SystemMoment } from './secrets.ts';

/** What the copy brings to it: its key, where a secret it cannot open is reported, and its addresses. */
interface OwnParts {
  readonly sealer: Sealer;
  readonly reporter: ErrorReporter;
  readonly addresses: ReturnAddresses;
}

/** Signing in and connecting calendars with the client kept in this database, as it stands at each moment. */
export function ownSignInOver(db: Kysely<Database>, { sealer, reporter, addresses }: OwnParts): Promise<OwnSignIn> {
  const moment = new SystemMoment();
  const returns = new SignInReturns(addresses, sealer, moment);
  const parts = { sessions: new DbSignInSessions(db), secrets: new NodeSecrets(), moment, returns };
  return OwnSignIn.open(new DbCopyClients(db, sealer, reporter), (client) => ({
    identities: new GoogleIdentities(client, parts),
    calendars: new GoogleAccounts(client, returns),
  }));
}

/** Setting up the client kept in this database, `own` the one in use. */
export function signInSetupOver(
  db: Kysely<Database>,
  { sealer, reporter, addresses }: OwnParts,
  own: OwnSignIn,
): SignInSetup {
  const returns = new SignInReturns(addresses, sealer, new SystemMoment());
  const trials = new DbSignInTrials(db, sealer, reporter);
  const over = { registered: returns.registered(), sessions: new DbSignInSessions(db) };
  const providerOf = (trial: KeptTrial): GoogleTrial => new GoogleTrial(trial, over);
  return new SignInSetup({ own, trials, providerOf, returns, secrets: new NodeSecrets(), reporter });
}
