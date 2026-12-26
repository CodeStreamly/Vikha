// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What Acme's person and AI client ask of the copy to connect and to be managed, while Quillbrook's client sits beside
 * it: every route of a client's sign-in and of Settings → Connections, Quillbrook's tried on each.
 */
import { z } from 'zod';
import { authorizeQuery, exchangeFields, posted, toCopy, tokenRequest } from '../authorizing.ts';
import { CALLBACK } from '../factories.ts';
import { sent } from './acmeCalls.ts';
import type { AcmeBrowser } from './acmeCopy.ts';
import { ANSWERS, PAIR } from './agentGrants.ts';
import type { Planted } from './quillbrook.ts';

/** A connected client's route, after its method. */
const GRANT = '/api/connections/:grant{[A-Za-z0-9-]{1,64}}';

/** The connected clients as Settings lists them. */
const CONNECTED = z.object({
  clients: z.array(z.object({ id: z.string(), places: z.array(z.object({ id: z.string() })) })),
});

/** Acme's id, and what of Quillbrook's is tried beside it. */
interface Where {
  readonly acme: string;
  readonly quillbrook: Planted;
}

/** Register Acme's client, allow it and exchange its code; then ask with Quillbrook's client. */
export async function connectEverything(browser: AcmeBrowser, quillbrook: Planted): Promise<void> {
  const registration = { client_name: 'Acme Agent', redirect_uris: [CALLBACK] };
  const registered = await browser.send('POST /mcp/register', posted('/mcp/register', registration));
  const client = ANSWERS.registered.parse(JSON.parse(registered)).client_id;
  const query = authorizeQuery({ client_id: client, code_challenge: PAIR.challenge });
  await browser.send('GET /mcp/authorize', toCopy(`/mcp/authorize?${query}`));
  const shown = await browser.send('GET /mcp/consent', toCopy(`/mcp/consent?${query}`));
  const { workspace } = ANSWERS.shown.parse(JSON.parse(shown));
  const answer = { request: query, answer: 'allow', rights: 'propose', workspace };
  const allowed = ANSWERS.allowed.parse(
    JSON.parse(await browser.send('POST /mcp/consent', posted('/mcp/consent', answer))),
  );
  const code = new URL(allowed.redirect).searchParams.get('code') ?? '';
  await browser.send(
    'POST /mcp/token',
    tokenRequest(exchangeFields({ client_id: client, code, code_verifier: PAIR.verifier })),
  );
  const theirs = authorizeQuery({ client_id: quillbrook.client, code_challenge: PAIR.challenge });
  await browser.send('GET /mcp/consent', toCopy(`/mcp/consent?${theirs}`), "GET /mcp/consent of Quillbrook's client");
}

/** Move Acme's client and end it everywhere; the same on Quillbrook's, and Quillbrook added to Acme's. */
async function manageEverywhere(browser: AcmeBrowser, grant: string, at: Where): Promise<void> {
  const [ours, theirs] = [grant, at.quillbrook.grant].map((id) => `/api/connections/${id}`);
  const was = [{ id: at.acme, rights: 'read' }];
  const moved = (path: string | undefined, workspaces: unknown): Request =>
    sent('PUT', `${path ?? ''}/places`, { workspaces, was });
  const ended = (path: string | undefined): Request => toCopy(`${path ?? ''}/everywhere`, { method: 'DELETE' });
  await browser.send(`PUT ${GRANT}/places`, moved(theirs, was), "PUT Quillbrook's places");
  const both = [...was, { id: at.quillbrook.id, rights: 'read' }];
  await browser.send(`PUT ${GRANT}/places`, moved(ours, both), 'PUT places with Quillbrook');
  await browser.send(`PUT ${GRANT}/places`, moved(ours, [{ id: at.acme, rights: 'propose' }]));
  await browser.send(`DELETE ${GRANT}/everywhere`, ended(theirs), "DELETE Quillbrook's everywhere");
  await browser.send(`DELETE ${GRANT}/everywhere`, ended(ours));
}

/**
 * List the connected clients, change and disconnect Quillbrook's by its grant, change Acme's own, move and end both, ask to open
 * Quillbrook.
 */
export async function manageConnections(browser: AcmeBrowser, quillbrook: Planted): Promise<void> {
  const listed = await browser.send('GET /api/connections', toCopy('/api/connections'), 'GET /api/connections after');
  const [client] = CONNECTED.parse(JSON.parse(listed)).clients;
  const ours = client?.id ?? '';
  const theirs = `/api/connections/${quillbrook.grant}`;
  await browser.send(`PUT ${GRANT}`, sent('PUT', theirs, { rights: 'read' }), "PUT Quillbrook's grant");
  await browser.send(`DELETE ${GRANT}`, toCopy(theirs, { method: 'DELETE' }), "DELETE Quillbrook's grant");
  await browser.send(`PUT ${GRANT}`, sent('PUT', `/api/connections/${ours}`, { rights: 'read' }));
  await manageEverywhere(browser, ours, { acme: client?.places[0]?.id ?? '', quillbrook });
  const opening = sent('PUT', '/api/session', { workspace: quillbrook.id });
  await browser.send('PUT /api/session', opening, 'PUT /api/session to Quillbrook');
}
