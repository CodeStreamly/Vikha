// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window an outside AI client opens to connect to the copy: what it shows, and the person's Allow or
 * Cancel sending the browser back to the client.
 *
 * @remarks
 * The request is the query string the client opened the window with, handed to the server as is: the server checks
 * it again on every answer. A refusal by the server (an unknown client, a request already answered) is said to the
 * person and is no fault of the page; any other failure is also reported.
 *
 * A copy with sign-in asks a person not signed in to sign in on this window, by the ways it offers. A name entered loads
 * the window again on the same request. An account's sign-in ends on the window's own address, `/connect`, with that
 * request: `/mcp/authorize` may send the browser on to a client as it opens, so no sign-in ends there. A request too
 * long to be kept through that sign-in is not offered it, for it would be lost: the name alone is offered, and where
 * there is none the server's refusal says to sign in first.
 *
 * From the window the person may also sign in to a workspace it lists or to one it does not, by an account, on the same
 * terms: what they chose waits in this tab (`awayChoice.ts`) and is taken up when the window opens again. At a
 * workspace's own address, where that one alone is offered, there is no other to sign in to.
 */
import type { ClientConsentProps, ClientSpace } from '../../../design-system/index.d.ts';
import { CONSENT_PAGE, isPageKept } from '@vikha/domain';
import {
  backOf,
  cameBy,
  chosenIn,
  wayFrom,
  type AwayStore,
  type Came,
  type CameBack,
  type ChosenPlace,
} from './awayChoice.ts';
import type { ErrorReporter } from './ports.ts';
import { RequestRefusedError } from './ports.ts';
import { wordsOf } from './report.ts';
import { mustSignIn, readSession, type PageSession, type SessionSource } from './session.ts';
import { pageAt } from './signInPage.ts';
import { signInWays, signsIn } from './who.ts';

/**
 * What the consent window shows for a client's request: the client's own name, every workspace entered in this browser
 * with what the client may do there now, and the one open on the page, chosen first (null when none is).
 */
export interface ConsentAsk {
  /** The name the client gave itself. */
  readonly client: string;
  /** Where the access goes: the host the server sends the person back to. */
  readonly host: string;
  /** Who is signed in, whose access the client gets: no email when entered by name; null where nobody signs in. */
  readonly person: { readonly name: string; readonly email: string | null } | null;
  readonly workspaces: ClientSpace[];
  readonly workspace: string | null;
}

/** What the person chose for a client they allow: every workspace it works in, with its rights there; it leaves the rest. */
export interface ConsentChoice {
  readonly workspaces: readonly ChosenPlace[];
}

/** An Allow whose workspaces changed since they were shown: ClientConsent draws them as they are and asks again. */
export class ChoiceChangedError extends RequestRefusedError {
  readonly kind = 'changed';
  readonly workspaces: ClientSpace[];
  override readonly name = 'ChoiceChangedError';

  constructor(message: string, workspaces: ClientSpace[]) {
    super(message);
    this.workspaces = workspaces;
  }
}

/** A request whose client is not registered with the copy any more: nothing can be allowed, and it is said so. */
export class ClientGoneError extends RequestRefusedError {
  override readonly name = 'ClientGoneError';
}

/** The person's answer in the consent window: Allow with what they chose, or Cancel. */
export type ConsentAnswer = ({ readonly answer: 'allow' } & ConsentChoice) | { readonly answer: 'cancel' };

/**
 * The copy's authorization server as the consent window reaches it, for one client's request (the query string the
 * client opened the window with).
 */
export interface ConsentServer {
  /**
   * What to show for the request; rejects with a `RequestRefusedError` when the request is not one to ask, a
   * `ClientGoneError` when the client is not registered here.
   */
  ask(request: string): Promise<ConsentAsk>;
  /** Give the person's answer; resolves to where the browser goes next, back to the client. */
  answer(request: string, answer: ConsentAnswer): Promise<string>;
}

/**
 * What ClientConsent shows before the person answers: the client, who is signed in, the workspaces, the one chosen first
 * and what a sign-in brought back, or why it cannot ask.
 */
type ConsentShown = Pick<
  ClientConsentProps,
  'client' | 'person' | 'workspaces' | 'workspace' | 'chosen' | 'back' | 'state' | 'why'
>;

/** The window opened, and the way a person signs in from it to one more workspace; null where there is none. */
export interface ConsentOpened extends ConsentShown {
  readonly way: string | null;
}

/** The consent server, where the page's failures go, and how the browser is sent back to the client. */
interface ConsentPorts {
  readonly server: ConsentServer;
  readonly reporter: ErrorReporter;
  readonly go: (url: string) => void;
}

/** What opening the window takes: the consent server, the session, and the ways in shown on the window itself. */
interface OpeningPorts extends Pick<ConsentPorts, 'server' | 'reporter'> {
  readonly session: SessionSource;
  /** Offer the session's ways in; an account's sign-in ends on `page`. */
  readonly askToSignIn: (session: PageSession, page: string) => void;
}

/** Why a client cannot be let in by somebody who has no workspace to let it into. */
const IN_NONE = 'You are in no workspace yet. Open Vikha and make one, then connect this app again.';

/** Report a failure unless it is the server's refusal; a refusal that names where the client waits sends the browser there. */
function handOn(ports: Pick<ConsentPorts, 'reporter' | 'go'>, error: unknown, action: string): void {
  if (!(error instanceof RequestRefusedError)) ports.reporter.report(error, { action });
  else if (error.back !== null) ports.go(error.back);
}

/** The session with no account's way in: the name alone, where the copy offers it. */
function withoutAccounts(session: PageSession): PageSession {
  const accounts = signInWays(session);
  return { ...session, ways: session.ways.filter((way) => !accounts.includes(way)) };
}

/** The window that cannot ask, and why; a client the copy does not know any more is told to connect again. */
function failedFor(why: string, state: 'failed' | 'gone' = 'failed'): ConsentOpened {
  return { client: null, workspaces: [], state, why, way: null };
}

/** The window whose request could not be asked about; a failure that is no refusal is reported. */
function notOpened(reporter: ErrorReporter, error: unknown): ConsentOpened {
  if (!(error instanceof RequestRefusedError)) reporter.report(error, { action: 'open the consent window' });
  return failedFor(wordsOf(error), error instanceof ClientGoneError ? 'gone' : 'failed');
}

/**
 * What the window shows for the request: the client by the name it registered with, or failed with the reason; null
 * once the person is asked to sign in instead.
 *
 * @remarks
 * The kind is always `other`: the name is the client's own word, never checked, and ClientConsent shows Vikha's own
 * label in place of the name for a known kind, which would vouch for a name anyone can give. A copy without sign-in
 * asks nobody to sign in: its server takes the answer of whoever is on its machine. Somebody in no workspace who may
 * make one is told to: a client is let into a workspace, and entering again would lead back here. At a workspace's own
 * address that one alone is offered, so there is no way in to another.
 */
export async function openConsent(
  { server, reporter, session: sessions, askToSignIn }: OpeningPorts,
  request: string,
): Promise<ConsentOpened | null> {
  const session = await readSession(sessions, reporter);
  if (session.waiting?.canAdd === true) return failedFor(IN_NONE);
  const page = pageAt(CONSENT_PAGE, request);
  const offered = isPageKept(page) ? session : withoutAccounts(session);
  if (signsIn(session) && mustSignIn(offered)) {
    askToSignIn(offered, page);
    return null;
  }
  try {
    const { client, host, person, workspaces, workspace } = await server.ask(request);
    return {
      client: { kind: 'other', name: `${client} (${host})` },
      person,
      workspaces,
      workspace,
      way: session.copyAddress === undefined ? wayFrom(session, page) : null,
    };
  } catch (error: unknown) {
    return notOpened(reporter, error);
  }
}

/** Whom the window names, and the workspace open in it. */
function whoIn({ person, workspace = null }: ConsentOpened): Pick<Came, 'email' | 'workspace'> {
  return { email: person?.email ?? null, workspace };
}

/** The window with the choice that waited for it while the person signed in, and how that ended; as it is with none. */
export function withChoice(
  opened: ConsentOpened,
  store: Pick<AwayStore, 'take'>,
  at: CameBack & { readonly page: string },
): ConsentOpened {
  if (opened.state !== undefined) return opened;
  const away = store.take();
  if (away?.client !== null || away.page !== at.page) return opened;
  const came = away.came ?? cameBy(at, whoIn(opened));
  return { ...opened, chosen: chosenIn(away.chosen), back: backOf(away, came, opened.workspaces) };
}

/** Whether the client is not registered here any more, as the server says when asked of the request again. */
function isClientGone(server: ConsentServer, request: string): Promise<boolean> {
  return server.ask(request).then(
    () => false,
    (error: unknown) => error instanceof ClientGoneError,
  );
}

/**
 * Allow the client in the workspaces chosen, with the rights chosen in each, then send the browser back to it with its code.
 *
 * @remarks
 * Rejects when the server did not allow it, so ClientConsent says why; the browser goes back to the client only when
 * the refusal names where it waits, so the client hears it too. A refusal does not say that the client is gone, so the
 * request is asked about again.
 *
 * @throws ClientGoneError when the client is not registered here any more; else the server's refusal or the failure.
 */
export async function allowClient(ports: ConsentPorts, request: string, choice: ConsentChoice): Promise<void> {
  try {
    ports.go(await ports.server.answer(request, { answer: 'allow', ...choice }));
  } catch (error: unknown) {
    handOn(ports, error, 'allow a client');
    if (error instanceof ChoiceChangedError || !(error instanceof RequestRefusedError)) throw error;
    if (error.back === null && (await isClientGone(ports.server, request))) throw new ClientGoneError(error.message);
    throw error;
  }
}

/** Cancel: the client hears access_denied as the browser goes back to it; a failure is reported, never thrown. */
export async function cancelClient(ports: ConsentPorts, request: string): Promise<void> {
  try {
    ports.go(await ports.server.answer(request, { answer: 'cancel' }));
  } catch (error: unknown) {
    handOn(ports, error, 'cancel a client');
  }
}
