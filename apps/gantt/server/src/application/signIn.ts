// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing a person in and out: the sign-in started, its answer turned into a session, each request's session checked
 * with the sign-in server and renewed when its access token has expired.
 */
import { memberByEmail } from '../domain/team.ts';
import type { WorkspaceRole } from '../domain/workspace.ts';
import type { Identities, Secrets } from './ports.ts';
import type {
  Admission,
  Door,
  Entrance,
  Finished,
  NotSignedIn,
  Session,
  SignedIn,
  SignInAnswer,
  SignInProof,
} from './signInPorts.ts';
import { notAdmitted, unproven } from './signInRefusals.ts';

/** A sign-in begun: where the browser goes, and the proof it keeps until its answer comes back. */
interface Begun {
  readonly url: string;
  readonly proof: SignInProof;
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

/**
 * The person signed in, as the page is told: their name, email and photo, who they are in the team (null when
 * nobody) and their role in the workspace.
 */
interface Viewer {
  readonly name: string;
  readonly email: string;
  readonly picture: string | null;
  readonly member: string | null;
  readonly role: WorkspaceRole;
}

/** What signing in asks of the whole copy: who belongs to any of its workspaces, and whom one of them invited. */
type CopyAsked = Pick<Door, 'belongs' | 'isInvited'>;

/**
 * The copy's door as signing in meets it: the workspace served lets the person in, and who belongs anywhere is asked
 * of the whole copy, as its rights guard asks it, as is who is invited.
 */
export function doorOf(served: Omit<Door, keyof CopyAsked>, { belongs, isInvited }: CopyAsked): Door {
  return {
    team: () => served.team(),
    isEmpty: () => served.isEmpty(),
    welcome: (newcomer) => served.welcome(newcomer),
    ...{ belongs, isInvited },
    enter: (email) => served.enter(email),
    roleOf: (email) => served.roleOf(email),
  };
}

/** Signing in and out over the copy's sign-in server. */
export class SignInService {
  readonly #identities: Identities;
  readonly #secrets: Secrets;
  readonly #door: Door;

  /** Sign-in over this server, its proofs from these secrets, into the copy through this door. */
  constructor(identities: Identities, secrets: Secrets, door: Door) {
    this.#identities = identities;
    this.#secrets = secrets;
    this.#door = door;
  }

  /** Whether the copy holds no workspace yet, so the first person to sign in makes one. */
  isEmpty(): boolean {
    return this.#door.isEmpty();
  }

  /**
   * The person as the page is told, found in the team by their email.
   *
   * @remarks
   * Only an email the provider vouches for names a member, so an account that merely claims a colleague's address is
   * nobody in the team.
   */
  async viewer(person: SignedIn): Promise<Viewer> {
    const member = person.emailVerified ? memberByEmail(await this.#door.team(), person.email) : null;
    const role = person.emailVerified ? this.#door.roleOf(person.email) : 'member';
    return { name: person.name, email: person.email, picture: person.picture, member, role };
  }

  /** The ways a person may sign in with. */
  ways(): readonly string[] {
    return this.#identities.ways();
  }

  /**
   * Start a sign-in this way at the address `back`, where its answer ends up; null when the copy does not offer the
   * way.
   */
  begin(way: string, back: string): Begun | null {
    if (!this.#identities.ways().includes(way)) return null;
    const [verifier, secret, nonce] = [this.#secrets.secret(), this.#secrets.secret(), this.#secrets.secret()];
    const state = this.#identities.returns?.state(secret, back) ?? secret;
    const asked = { challenge: this.#secrets.challenge(verifier), state, nonce };
    return { url: this.#identities.startUrl(way, this.#answered(back), asked), proof: { verifier, state, nonce } };
  }

  /** The address the provider answers a sign-in begun at `back`: the registered one, where there is one. */
  #answered(back: string): string {
    return this.#identities.returns?.registered() ?? back;
  }

  /** Where an answer with this state that came to `back` belongs: the address its sign-in began at; null when to none. */
  belongsAt(state: string | undefined, back: string): string | null {
    const { returns } = this.#identities;
    if (returns === null) return back;
    return state === undefined ? null : returns.backOf(state);
  }

  /**
   * The session for the code the provider sent back, and whose it is, only for someone who belongs to a workspace of
   * the copy or has an open invitation into one, or for the first person into an empty copy, who gets a workspace as
   * its owner.
   *
   * @remarks
   * Anyone with an account at the provider can come back with a code; a person whose verified email belongs nowhere
   * in the copy and is invited nowhere gets no session: one already made is ended at once and the reason goes back to the page. Somebody who
   * comes by an `entrance` (an invitation) is let in by it alone, never as a member besides.
   */
  async finish(answer: SignInAnswer, proof: SignInProof, entrance: Entrance | null = null): Promise<Finished> {
    const { admits, enters } = this.#by(entrance);
    const came = { ...answer, back: this.#answered(answer.back) };
    const exchanged = await this.#identities.exchange(came, proof, admits);
    if (!exchanged.ok) return exchanged;
    const person = await this.#identities.person(exchanged.session.access);
    const refusal = person === null ? null : await enters(person);
    if (person !== null && refusal === null) return { ...exchanged, person };
    await this.#identities.end(exchanged.session.access);
    return refusal ?? notAdmitted('This account');
  }

  /** The entrance a person comes in by, on an address vouched for only; without one, the copy's own word, twice. */
  #by(entrance: Entrance | null): Entrance {
    const own: Admission = (person) => this.#refusal(person);
    if (entrance === null) return { admits: own, enters: own };
    const vouched = (word: Admission): Admission => {
      return (person) => (this.#vouched(person) ? word(person) : Promise.resolve(unproven(person.email)));
    };
    return { admits: vouched(entrance.admits), enters: vouched(entrance.enters) };
  }

  /** Why this person may not come in; null when they are the first into an empty copy, belong to it, or are invited. */
  async #refusal(person: SignedIn): Promise<NotSignedIn | null> {
    const isIn = (await this.#welcomed(person)) || (await this.#admits(person)) || (await this.#invited(person));
    return isIn ? null : notAdmitted(person.email);
  }

  /** Does an open invitation wait for this vouched-for person? */
  async #invited(person: SignedIn): Promise<boolean> {
    return this.#vouched(person) && this.#door.isInvited(person.email);
  }

  /** The person a request comes from, its access token renewed when refused; null when nobody or a stranger. */
  async who(carried: Carried): Promise<Known | null> {
    const known = await this.#known(carried);
    return known !== null && (await this.#admits(known.person)) ? known : null;
  }

  /**
   * The vouched-for account a live session is of, renewed as `who` renews it, in a workspace or in none (#388); null
   * for a session that names nobody now, or an address nobody vouches for.
   *
   * @security an account in no workspace - known only to be told so, to be shown the invitations sent to its address
   * and accept one, and, on a copy on its own machine, to make a workspace; everything else asks `who`
   */
  async account(carried: Carried): Promise<Known | null> {
    const known = await this.#known(carried);
    return known !== null && this.#vouched(known.person) ? known : null;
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
   * Did this person sign in through a way the copy offers, by an email it vouches for?
   *
   * @remarks
   * The way matters: an account made at the sign-in server with a password and someone else's address is not that
   * person, whatever its email says.
   */
  #vouched(person: SignedIn): boolean {
    const offered = this.#identities.ways();
    return person.emailVerified && person.ways.some((way) => offered.includes(way));
  }

  /**
   * Is this vouched-for person on the team of the copy's first workspace, or in any of the copy's workspaces?
   *
   * @remarks
   * The first of the first workspace's team in becomes its owner when it has none; nobody else ever does.
   */
  async #admits(person: SignedIn): Promise<boolean> {
    if (!this.#vouched(person)) return false;
    if (memberByEmail(await this.#door.team(), person.email) === null) return this.#door.belongs(person.email);
    await this.#door.enter(person.email);
    return true;
  }

  /** Is this vouched-for person the first into an empty copy, given its workspace now? */
  async #welcomed(person: SignedIn): Promise<boolean> {
    return this.#vouched(person) && this.#door.welcome({ id: person.id, email: person.email, name: person.name });
  }

  /**
   * End at the server a session the browser keeps no more; one the server no longer knows has ended already.
   *
   * @remarks
   * The server ends a session by a live access token only. One that has run out is refused while its refresh token
   * still works, so it is renewed first.
   */
  async endLeft(session: Session): Promise<void> {
    const isLive = (await this.#identities.person(session.access)) !== null;
    const live = isLive ? session : await this.#identities.renew(session.refresh);
    if (live !== null) await this.#identities.end(live.access);
  }

  /** End the session at the server; a request without one has nothing to end. */
  async end(carried: Carried): Promise<void> {
    if (carried.access !== undefined) await this.#identities.end(carried.access);
  }
}
