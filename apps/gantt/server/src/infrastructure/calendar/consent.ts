// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The PM's consent to read the time off calendar, asked once in a browser and saved for the owner only.
 *
 * @remarks
 * The OAuth flow of an installed app (RFC 8252) with PKCE: the address to open is printed (there is no browser in the
 * container), Google comes back to `http://localhost:<port>/` with a code, the server listening on that port takes
 * it, and the code is exchanged for a refresh token. The token is saved as Google's «authorized user» JSON, which
 * `token.ts` reads.
 */
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { z } from 'zod';
import { body, HTTP_TIMEOUT, type Send } from '../http.ts';
import { TOKEN_ENDPOINT } from '../google/asking.ts';
import { parsed } from '../parse.ts';

/** Read the calendar's events, nothing else. */
const SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly';

/** Where Google asks the PM's consent unless the client's file names another address. */
const AUTH_URI = 'https://accounts.google.com/o/oauth2/auth';

/** The OAuth desktop client's keys and addresses. */
const INSTALLED = z.object({
  client_id: z.string(),
  client_secret: z.string(),
  auth_uri: z.string().default(AUTH_URI),
  token_uri: z.string().default(TOKEN_ENDPOINT),
});

/** The OAuth desktop client, as Google Cloud gives its file. */
const CLIENT = z.object({ installed: INSTALLED });

/** What the token endpoint answers for a code. */
const GRANT = z.object({ access_token: z.string(), refresh_token: z.string() });

/** Where a server that listens on a port says it is. */
const LISTENING = z.object({ port: z.number() });

/** Where a token sent to standard output goes: a copy's container has no folder of the person's to write into. */
export const STANDARD_OUTPUT = '-';

/**
 * The OAuth client the consent is asked with, and where the token it gives is saved: a file, or
 * {@link STANDARD_OUTPUT}, where it is handed to `print` (the process's standard output unless a test reads it).
 */
interface OAuthFiles {
  readonly client: string;
  readonly token: string;
  readonly print?: ((text: string) => unknown) | undefined;
}

/** What the flow needs from outside: the sender, and where the address to open is said. */
interface FlowWorld {
  readonly send: Send;
  say(line: string): void;
}

/** Random bytes as base64url. */
function random(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Wait on the port for Google's redirect; its code once the state matches.
 *
 * @remarks
 * `ready` runs once the port listens, with the port it listens on (a free one the system chose for port 0), so the
 * address is said only when the redirect can land; a port that cannot open fails the wait and `ready` never runs.
 */
function codeFrom(
  port: number,
  state: string,
  ready: (listening: number) => void,
): Promise<{ code: string; listening: number }> {
  let listening = port;
  return new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      const url = new URL(String(request.url), `http://localhost:${String(port)}`);
      const code = url.searchParams.get('code');
      const isGranted = code !== null && url.searchParams.get('state') === state;
      response.writeHead(isGranted ? 200 : 400, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(
        isGranted ? 'Done: the Gantt can read the time off calendar. You can close this tab.' : 'No consent given.',
      );
      server.close();
      if (isGranted) resolve({ code, listening });
      else reject(new Error(`the consent was not given: ${url.searchParams.get('error') ?? 'no code'}`));
    });
    server.on('error', reject);
    server.listen(port, '0.0.0.0', () => {
      listening = LISTENING.parse(server.address()).port;
      ready(listening);
    });
  });
}

/** Where Google sends the browser back to: this machine, on the port the flow listens on. */
function redirectTo(port: number): string {
  return `http://localhost:${String(port)}/`;
}

/** The client of the file. */
type Client = z.infer<typeof CLIENT>['installed'];

/** The address that asks the consent, for this redirect, state and verifier. */
function consentUrl(client: Client, redirect: string, secrets: { state: string; verifier: string }): string {
  const ask = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: redirect,
    response_type: 'code',
    scope: SCOPE,
    state: secrets.state,
    access_type: 'offline',
    prompt: 'consent',
    code_challenge: createHash('sha256').update(secrets.verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  return `${client.auth_uri}?${ask.toString()}`;
}

/** The code exchanged for the tokens, as the saved JSON. */
async function exchanged(
  client: Client,
  grant: { code: string; redirect: string; verifier: string },
  send: Send,
): Promise<string> {
  const form = new URLSearchParams({
    code: grant.code,
    client_id: client.client_id,
    client_secret: client.client_secret,
    redirect_uri: grant.redirect,
    grant_type: 'authorization_code',
    code_verifier: grant.verifier,
  });
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
  const request = {
    method: 'POST',
    url: client.token_uri,
    headers,
    body: form.toString(),
    timeout: HTTP_TIMEOUT,
  } as const;
  const tokens = parsed(GRANT, body(await send(request), client.token_uri));
  return JSON.stringify({
    token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    token_uri: client.token_uri,
    client_id: client.client_id,
    client_secret: client.client_secret,
    scopes: [SCOPE],
    type: 'authorized_user',
  });
}

/**
 * Ask the consent in the browser and exchange the code; the saved token's JSON.
 *
 * @remarks
 * In the container it listens on every interface of the published port; the browser on the Mac comes back to
 * localhost:<port>. Port 0 takes a free port, named in the address said.
 */
export async function localServerFlow(clientFile: string, port: number, world: FlowWorld): Promise<string> {
  const client = parsed(CLIENT, readFileSync(clientFile, 'utf8')).installed;
  const secrets = { state: random(), verifier: random() };
  const { code, listening } = await codeFrom(port, secrets.state, (at) => {
    world.say(
      `Open this address in the browser, signed in as your work account:\n${consentUrl(client, redirectTo(at), secrets)}`,
    );
  });
  return exchanged(client, { code, redirect: redirectTo(listening), verifier: secrets.verifier }, world.send);
}

/** The flow that gives the consent's JSON for a client file and a port. */
export type Flow = (clientFile: string, port: number) => Promise<string>;

/**
 * Ask the consent once and save the token readable by the owner only, before the secret goes in; or print it, for
 * the person to keep in the copy's folder.
 */
export async function authorize(files: OAuthFiles, port: number, flow: Flow): Promise<void> {
  const consent = await flow(files.client, port);
  if (files.token === STANDARD_OUTPUT) {
    (files.print ?? ((text: string) => process.stdout.write(text)))(`${consent}\n`);
    return;
  }
  writeFileSync(files.token, '', { mode: 0o600 });
  chmodSync(files.token, 0o600);
  writeFileSync(files.token, consent);
}
