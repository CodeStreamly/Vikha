// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An outside AI client registered and allowed in a real PostgreSQL, for the tests of agent access and of its queries.
 *
 * @remarks
 * The PKCE pair is RFC 7636 Appendix B's. The clock stands still at 15 Jan 2027.
 */
import { z } from 'zod';
import { AgentAccess } from '../../src/application/access.ts';
import { TokenService } from '../../src/application/tokens.ts';
import type { GrantPerson } from '../../src/domain/access.ts';
import { DbAgentAccess } from '../../src/infrastructure/database/access.ts';
import { DbAgentConnections } from '../../src/infrastructure/database/agentConnections.ts';
import { COPY_WORKSPACE, copyWorkspaceId } from './databases.ts';
import { NodeSecrets } from '../../src/infrastructure/secrets.ts';
import { makeCodePlace, StoppedMoment } from '../access.ts';
import { makeAuthorizationAsk, makeRegistration, RESOURCE } from '../factories.ts';
import type { withWorkspace } from './databases.ts';

/** RFC 7636 Appendix B's verifier and its S256 challenge. */
export const PAIR = {
  verifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
  challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
};

/** What the copy answers a client and the person who allows it: registered, asked, allowed and given its tokens. */
export const ANSWERS = {
  registered: z.object({ client_id: z.string() }),
  shown: z.object({ workspace: z.string() }),
  allowed: z.object({ redirect: z.string() }),
  tokens: z.object({ access_token: z.string(), refresh_token: z.string() }),
  listed: z.object({
    clients: z.array(z.object({ places: z.array(z.object({ name: z.string(), rights: z.string().nullable() })) })),
  }),
};

/** The use cases over the database, a client registered and a code issued for it: the code and the client's id. */
export async function issued(
  db: Parameters<Parameters<typeof withWorkspace>[0]>[0],
  person: GrantPerson | null = null,
): Promise<{
  readonly tokens: TokenService;
  readonly store: DbAgentAccess;
  readonly whole: DbAgentConnections;
  readonly code: string;
  readonly client: string;
  readonly moment: StoppedMoment;
}> {
  const parts = {
    store: new DbAgentAccess(db, COPY_WORKSPACE),
    whole: new DbAgentConnections(db),
    secrets: new NodeSecrets(),
    moment: new StoppedMoment(),
  };
  const access = new AgentAccess(parts);
  const client = (await access.register(makeRegistration())).id;
  const asked = await access.check(makeAuthorizationAsk({ clientId: client, challenge: PAIR.challenge }), RESOURCE);
  const place = makeCodePlace({ workspace: await copyWorkspaceId(db), rights: 'propose', person });
  const code = new URL(await access.allow(asked, [place])).searchParams.get('code') ?? '';
  return {
    tokens: new TokenService(parts),
    store: parts.store,
    whole: parts.whole,
    code,
    client,
    moment: parts.moment,
  };
}
