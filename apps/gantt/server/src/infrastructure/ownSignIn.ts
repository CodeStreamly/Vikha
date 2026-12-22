// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Signing in with a copy's own client over its database: the client, the sessions it gives and the provider it is of. */
import type { Kysely } from 'kysely';
import { OwnSignIn } from '../application/ownSignIn.ts';
import type { ErrorReporter } from '../application/ports.ts';
import { SignInReturns } from '../application/signInReturns.ts';
import type { ReturnAddresses } from '../domain/copyAddress.ts';
import { DbCopyClients } from './database/copyClients.ts';
import type { Database } from './database/schema.ts';
import { DbSignInSessions } from './database/signInSessions.ts';
import { GoogleIdentities } from './google/identities.ts';
import type { Sealer } from './sealing.ts';
import { NodeSecrets, SystemMoment } from './secrets.ts';

/** What the copy brings to it: its key, where a secret it cannot open is reported, and its addresses. */
interface OwnParts {
  readonly sealer: Sealer;
  readonly reporter: ErrorReporter;
  readonly addresses: ReturnAddresses;
}

/** Signing in with the client kept in this database, as it stands at each moment. */
export function ownSignInOver(db: Kysely<Database>, { sealer, reporter, addresses }: OwnParts): Promise<OwnSignIn> {
  const moment = new SystemMoment();
  const returns = new SignInReturns(addresses, sealer, moment);
  const parts = { sessions: new DbSignInSessions(db), secrets: new NodeSecrets(), moment, returns };
  return OwnSignIn.open(new DbCopyClients(db, sealer, reporter), (client) => new GoogleIdentities(client, parts));
}
