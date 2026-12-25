// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's own sign-in, set up from the page (#430): how it stands as the server last said, and each change of it.
 *
 * @remarks
 * Who may is the server's to say, at the read and at every act: a person it does not answer has none here.
 */
import type { CopySignIn, CopySignInSave } from '@vikha/domain';
import { LastRead } from './again.ts';
import { orReported } from './fallback.ts';
import { RequestRefusedError, type ErrorReporter } from './ports.ts';
import { reportedUnless } from './reporting.ts';

/** The copy's sign-in at the server; an act it refuses rejects with a {@link RequestRefusedError}. */
export interface CopySignInStore {
  /** How it stands; null when it is not this person's to set up, or the copy's environment sets it. */
  read(): Promise<CopySignIn | null>;
  /** Put this client on trial, and say how it stands. */
  save(client: CopySignInSave): Promise<CopySignIn>;
  /** Keep none on trial; the one in use stays. */
  drop(): Promise<CopySignIn>;
  /** Keep no client, in use or on trial. */
  remove(): Promise<CopySignIn>;
}

/** Told to one who tries where there is no client, or one whose secret no longer opens. */
const NOTHING_TO_TRY = 'There is no client to try: save its id and its secret first';

/** Told to one whose page showed another client, or the same one standing otherwise, than is kept now. */
const CHANGED = 'What is saved here changed meanwhile: look at it, then test again';

/** Told to one who may set the sign-in up no more. */
const NOT_YOURS = 'The sign-in of this copy is not yours to set up any more';

/** The client a person sees as they ask to try it: its id, and when it was set. */
export interface SeenClient {
  readonly clientId: string;
  readonly setAt: string;
}

/** Whether the two answers show one client, saved at one moment and standing the same. */
function isShownSame(one: CopySignIn | null, other: CopySignIn): boolean {
  return one?.state === other.state && one.clientId === other.clientId && one.setAt === other.setAt;
}

/** The copy's sign-in as last read or changed. */
export class CopySignInKeeper {
  readonly #store: CopySignInStore;
  readonly #reporter: ErrorReporter;
  readonly #last: LastRead<CopySignIn | null>;

  /** Over this server; nothing is asked before `open`. */
  constructor(store: CopySignInStore, reporter: ErrorReporter) {
    this.#store = store;
    this.#reporter = reporter;
    this.#last = new LastRead(() => store.read(), null);
  }

  /** How it stands; null for one it is not to be shown to. */
  shown(): CopySignIn | null {
    return this.#last.value();
  }

  /** Read it for the first draw; one that cannot be read is reported and shown to nobody. */
  async open(): Promise<void> {
    const context = { action: 'read the sign-in of the copy' };
    this.#last.keep(await orReported(() => this.#store.read(), this.#reporter, context));
  }

  /** Read it again; what is returned takes it up. */
  again(): Promise<() => void> {
    return this.#last.again();
  }

  /** Put this client on trial. */
  save(client: CopySignInSave): Promise<CopySignIn> {
    return this.#changed('save the sign-in of the copy', () => this.#store.save(client));
  }

  /** Keep none on trial. */
  drop(): Promise<CopySignIn> {
    return this.#changed('drop the sign-in on trial', () => this.#store.drop());
  }

  /** Keep no client. */
  remove(): Promise<CopySignIn> {
    return this.#changed('remove the sign-in of the copy', () => this.#store.remove());
  }

  /**
   * The client to try: the one shown, while the server keeps it as it is shown and it is this person's to try.
   *
   * @remarks
   * Asked right before the browser leaves the page, where a refusal could no longer be told on it. What the page says
   * before a test, whom it signs out among it, is of the client shown: when another is kept by now, that one is shown
   * from then on and the test refused. One no longer this person's stays shown, since the reason is said beside it.
   *
   * @throws The {@link RequestRefusedError} when it is not to be tried, with why.
   */
  async toTry(): Promise<SeenClient> {
    const reads = { kind: RequestRefusedError, action: 'read the sign-in of the copy' };
    const [shown, now] = [this.shown(), await reportedUnless(this.#reporter, reads, () => this.#store.read())];
    if (now === null) throw new RequestRefusedError(NOT_YOURS);
    this.#last.keep(now);
    if (!isShownSame(shown, now)) throw new RequestRefusedError(CHANGED);
    const { state, clientId, setAt } = now;
    if (clientId === null || setAt === null || state === 'unreadable') throw new RequestRefusedError(NOTHING_TO_TRY);
    return { clientId, setAt };
  }

  /** The change made and kept as shown; one that failed, rather than was refused, is reported. */
  async #changed(action: string, change: () => Promise<CopySignIn>): Promise<CopySignIn> {
    const now = await reportedUnless(this.#reporter, { kind: RequestRefusedError, action }, change);
    this.#last.keep(now);
    return now;
  }
}
