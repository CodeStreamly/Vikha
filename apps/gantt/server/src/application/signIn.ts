// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing a person in and out: the sign-in started, its answer turned into a session, each request's session checked
 * with the sign-in server and renewed when its access token has expired.
 */
import { memberByEmail } from '../domain/team.ts';
import type { Identities, Secrets, TeamSource } from './ports.ts';
import type { Exchanged, Session, SignedIn } from './signInPorts.ts';

/** A sign-in begun: where the browser goes, and the verifier kept until its answer comes back. */
interface Begun {
  readonly url: string;
  readonly verifier: string;
}

/** What a request carries of a session: either token may be missing. */
export interface Carried {
  readonly access?: string | undefined;
  readonly refresh?: string | undefined;
}

/** Who a request comes from, and the new session when the old one had to be renewed. */
interface Known {
  readonly person: SignedIn;
  readonly renewed: Session | null;
}

/** The person signed in, as the page is told: their name, email and photo, and who they are in the team (null when nobody). */
interface Viewer {
  readonly name: string;
  readonly email: string;
  readonly picture: string | null;
  readonly member: string | null;
}

/** Signing in and out over the copy's sign-in server. */
export class SignInService {
  readonly #identities: Identities;
  readonly #secrets: Secrets;
  readonly #team: TeamSource;

  /** Sign-in over this server, its PKCE verifiers from these secrets, the people found in this team. */
  constructor(identities: Identities, secrets: Secrets, team: TeamSource) {
    this.#identities = identities;
    this.#secrets = secrets;
    this.#team = team;
  }

  /**
   * The person as the page is told, found in the team by their email.
   *
   * @remarks
   * Only an email the provider vouches for names a member, so an account that merely claims a colleague's address is
   * nobody in the team.
   */
  async viewer(person: SignedIn): Promise<Viewer> {
    const member = person.emailVerified ? memberByEmail(await this.#team.read(), person.email) : null;
    return { name: person.name, email: person.email, picture: person.picture, member };
  }

  /** The ways a person may sign in with. */
  ways(): readonly string[] {
    return this.#identities.ways();
  }

  /** Start a sign-in this way, its answer coming back to `back`; null when the copy does not offer the way. */
  begin(way: string, back: string): Begun | null {
    if (!this.#identities.ways().includes(way)) return null;
    const verifier = this.#secrets.secret();
    return { url: this.#identities.startUrl(way, back, this.#secrets.challenge(verifier)), verifier };
  }

  /**
   * The session for the code the provider sent back, only for someone on the copy's team.
   *
   * @remarks
   * Anyone with an account at the provider can come back with a code; a person whose verified email is not on the
   * team gets no session: the one just made is ended at once and the reason goes back to the page.
   */
  async finish(code: string, verifier: string): Promise<Exchanged> {
    const exchanged = await this.#identities.exchange(code, verifier);
    if (!exchanged.ok) return exchanged;
    const person = await this.#identities.person(exchanged.session.access);
    if (person !== null && (await this.#admits(person))) return exchanged;
    await this.#identities.end(exchanged.session.access);
    const who = person?.email ?? 'This account';
    return { ok: false, reason: `${who} may not sign in to this copy; ask its owner to add you` };
  }

  /** The team member a request comes from, its access token renewed when refused; null when nobody or a stranger. */
  async who(carried: Carried): Promise<Known | null> {
    const known = await this.#known(carried);
    return known !== null && (await this.#admits(known.person)) ? known : null;
  }

  /** The person the session's tokens name, renewing an expired access token; null when neither opens it. */
  async #known(carried: Carried): Promise<Known | null> {
    const person = carried.access === undefined ? null : await this.#identities.person(carried.access);
    if (person !== null) return { person, renewed: null };
    if (carried.refresh === undefined) return null;
    const renewed = await this.#identities.renew(carried.refresh);
    const again = renewed === null ? null : await this.#identities.person(renewed.access);
    return again === null ? null : { person: again, renewed };
  }

  /**
   * Is this person on the copy's team, signed in through a way the copy offers, by an email it vouches for?
   *
   * @remarks
   * The way matters: an account made at the sign-in server with a password and someone else's address is not that
   * person, whatever its email says.
   */
  async #admits(person: SignedIn): Promise<boolean> {
    const offered = this.#identities.ways();
    if (!person.emailVerified || !person.ways.some((way) => offered.includes(way))) return false;
    return memberByEmail(await this.#team.read(), person.email) !== null;
  }

  /** End the session at the server; a request without one has nothing to end. */
  async end(carried: Carried): Promise<void> {
    if (carried.access !== undefined) await this.#identities.end(carried.access);
  }
}
