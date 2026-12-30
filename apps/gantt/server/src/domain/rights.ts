// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What one person may do in the workspace, made once for a request and asked everywhere.
 *
 * @remarks
 * The answers are the shared rules of roles (`@vikha/domain`), asked of the plan's projects and people and the roles
 * the workspace keeps. Here it is only settled whom they are asked for: one who is in, and a client on no project.
 *
 * @security every right on the server - somebody invited, gone or unknown has none, and no place keeps a rule of its own
 */
import {
  everyProject,
  gives,
  isClientMember,
  may,
  MINE,
  peopleFor,
  PROJECT_TO_COME,
  projectsFor,
  seesProjectByRoles,
  ROLE_KINDS,
} from '@vikha/domain';
import type { GanttItem, GanttPlan, ProjectsSeen, RoleAct, RoleKind, RoleMember, RoleSpace } from '@vikha/domain';

/** A task as far as it puts somebody on a project. */
type Holding = Pick<GanttItem, 'project' | 'assignee' | 'invoice'>;

/** What the space of a plan is read from: its projects with the people on them, everybody on it, and its tasks. */
export interface PlanGround {
  readonly projects: readonly Pick<GanttPlan['projects'][number], 'id' | 'team'>[];
  readonly people: readonly Pick<GanttPlan['people'][number], 'id'>[];
  readonly items?: readonly Holding[];
}

/** A space that knows whom an invoice task alone puts on a project. */
interface RightsSpace extends RoleSpace {
  readonly billing?: readonly Holding[];
}

/** The invoice tasks whose holder has no other task on their project. */
function billingAlone(items: readonly Holding[]): Holding[] {
  const isAtWork = ({ project, assignee }: Holding): boolean =>
    items.some((item) => item.invoice !== true && item.project === project && item.assignee === assignee);
  return items.filter((item) => !isAtWork(item));
}

/** The space rights are read from: this plan's projects and people, and the roles the workspace keeps. */
export function spaceOf({ projects, people, items = [] }: PlanGround, roles: RoleSpace['roles']): RightsSpace {
  return {
    roles,
    projects: projects.map(({ id, team }) => ({ id, people: team })),
    people: people.map(({ id }) => id),
    billing: billingAlone(items),
  };
}

/** The space with each project whose payments are closed to the member without those its invoice tasks alone put there. */
function spaceTold(space: RightsSpace, member: RoleMember | null): RoleSpace {
  const { billing = [], projects } = space;
  const isPaid = (project: string): boolean => may(space, member, { kind: 'payments', act: 'see', project });
  const isUntold = (id: string, person: string): boolean =>
    billing.some(({ project, assignee }) => project === id && assignee === person);
  return {
    ...space,
    projects: projects.map(({ id, people }) =>
      isPaid(id) ? { id, people } : { id, people: people.filter((person) => !isUntold(id, person)) },
    ),
  };
}

/** A client on no project: what is opened to a client on one is not told yet. */
function onNoProject({ email, person, role, state }: RoleMember): RoleMember {
  return { email, person, role, state, roles: [], except: [] };
}

/** The member rights are asked for: nobody unless active, a client on no project. */
function memberAsked(member: RoleMember | null, isClient: boolean): RoleMember | null {
  if (member?.state !== 'active') return null;
  return isClient ? onNoProject(member) : member;
}

/** Whether these people, or everybody, hold this one; nobody in particular is among everybody alone. */
function holdsPerson(people: ProjectsSeen, person: string | null): boolean {
  return people === 'all' || (person !== null && people.includes(person));
}

/** The acts a role is asked for. */
const ACTS: readonly RoleAct[] = ['see', 'create', 'change', 'delete', 'decide'];

/** What a member may do, and who they are: what a digest of their rights is made of. */
interface RightsTold {
  readonly member: RoleMember | null;
  readonly seen: ProjectsSeen;
  readonly open: readonly (readonly [ProjectsSeen, ProjectsSeen])[];
}

/** One person's rights; `null` stands for a record of no project, which only a right on every project reaches. */
export class Rights {
  /** Who they are on the plan; null for nobody of it. */
  readonly person: string | null;
  /** The address they sign in with, lower case; empty for nobody. */
  readonly email: string;
  /** Whether their roles are a client's. */
  readonly isClient: boolean;
  /** Whether they are the workspace's owner. */
  readonly isOwner: boolean;
  readonly #space: RoleSpace;
  readonly #kept: RoleMember | null;
  readonly #member: RoleMember | null;
  readonly #within: readonly string[] | null;
  readonly #answers = new Map<string, boolean>();
  #seen: ProjectsSeen | undefined;

  /**
   * The rights of this member of the space, their `person` who they are on the plan; of null, none; those on these
   * projects alone when any are named.
   */
  constructor(space: RightsSpace, member: RoleMember | null, within: readonly string[] | null = null) {
    this.#within = within;
    this.#kept = member;
    this.person = member?.person ?? null;
    this.email = member?.email.toLowerCase() ?? '';
    this.isClient = member !== null && isClientMember(space.roles, member);
    this.#member = memberAsked(member, this.isClient);
    this.#space = spaceTold(space, this.#member);
    this.isOwner = this.#member?.role === 'owner';
  }

  /** Whether these are kept to some projects, whatever else the person may do ({@link within}). */
  get isKeptWithin(): boolean {
    return this.#within !== null;
  }

  /** The projects they see: `all` when it is every one there is and every one to come, else their ids. */
  get seen(): ProjectsSeen {
    this.#seen ??= this.#seenNow();
    return this.#seen;
  }

  /** Whether they see that this project exists; of no project, whether they see every one. */
  sees(project: string | null): boolean {
    return this.seen === 'all' || (project !== null && this.seen.includes(project));
  }

  /** Whether they may do this on the project; of no project, on every one; with none named, on any there is or will be. */
  may(kind: RoleKind, act: RoleAct, project?: string | null): boolean {
    return this.#asked(`may ${kind} ${act} ${JSON.stringify(project)}`, () =>
      this.#isOnEach(project, (at) => may(this.#space, this.#member, { kind, act, project: at })),
    );
  }

  /** Whether they may do this there with somebody else's records too, not with their own alone. */
  mayOthers(kind: RoleKind, act: RoleAct, project?: string | null): boolean {
    return this.#asked(`others ${kind} ${act} ${JSON.stringify(project)}`, () =>
      this.#isOnEach(project, (at) =>
        gives(this.#space, this.#member, { kind, act, project: at }).some(({ whose }) => whose !== 'own'),
      ),
    );
  }

  /** Whether they may do this with this person's records; of nobody in particular, with everybody's. */
  mayFor(kind: RoleKind, act: RoleAct, person: string | null): boolean {
    return this.#asked(`for ${kind} ${act} ${JSON.stringify(person)}`, () =>
      holdsPerson(peopleFor(this.#space, this.#member, { kind, act }), person),
    );
  }

  /** Whether they see records of this kind that are this person's; their own always. */
  seesOf(kind: RoleKind, person: string): boolean {
    return this.person === person || this.mayFor(kind, 'see', person);
  }

  /**
   * Whether a role gives them this for the person, so not by its being their own record.
   *
   * @remarks
   * Of what everybody does with their own, a role counts only when it reaches further than that; anything else a role
   * alone gives, one that reaches one's own records too.
   */
  mayByRole(kind: RoleKind, act: RoleAct, person: string | null): boolean {
    if (person !== this.person || MINE[kind]?.includes(act) !== true) return this.mayFor(kind, act, person);
    return this.#asked(`by role ${kind} ${act}`, () => {
      const nobody = this.#member && { ...this.#member, person: null };
      return holdsPerson(peopleFor(this.#space, nobody, { kind, act }), person);
    });
  }

  /** The projects where they may do this: `all`, or their ids. */
  projects(kind: RoleKind, act: RoleAct): ProjectsSeen {
    return this.#ofThese(projectsFor(this.#space, this.#member, { kind, act }));
  }

  /** What may change what they are sent: who they are, what they see and all they may do. */
  get told(): RightsTold {
    const open = ROLE_KINDS.flatMap(({ id: kind }) =>
      ACTS.map((act) => [this.projects(kind, act), peopleFor(this.#space, this.#member, { kind, act })] as const),
    );
    return { member: this.#kept, seen: this.seen, open };
  }

  /** The same rights on this project alone. */
  within(project: string): Rights {
    return new Rights(this.#space, this.#kept, [project]);
  }

  /** The same person's rights over another plan of the workspace. */
  over(plan: PlanGround): Rights {
    return new Rights(spaceOf(plan, this.#space.roles), this.#kept, this.#within);
  }

  /** The projects seen, asked one by one. */
  #seenNow(): ProjectsSeen {
    const every = everyProject(this.#space);
    const open = every.filter((project) => seesProjectByRoles(this.#space, this.#member, project));
    return this.#ofThese(open.length === every.length ? 'all' : open.filter((project) => project !== PROJECT_TO_COME));
  }

  /** Whether this holds on the project, one these rights are kept to; of no project, on every one and one to come. */
  #isOnEach(project: string | null | undefined, isMet: (project: string | undefined) => boolean): boolean {
    const isWithin = (at?: string): boolean => this.#within === null || at === undefined || this.#within.includes(at);
    const asked = project === null ? everyProject(this.#space) : [project];
    return asked.every((at) => isWithin(at) && isMet(at));
  }

  /** Those of these projects the rights are kept to. */
  #ofThese(projects: ProjectsSeen): ProjectsSeen {
    const within = this.#within;
    if (within === null) return projects;
    return projects === 'all' ? within : projects.filter((project) => within.includes(project));
  }

  /**
   * The answer to this question.
   *
   * @perf worked out once: a plan asks the same of each of its tasks
   */
  #asked(question: string, answer: () => boolean): boolean {
    const isGiven = this.#answers.get(question) ?? answer();
    this.#answers.set(question, isGiven);
    return isGiven;
  }
}

/** The owner's rights with nobody named: what the copy does by itself, and whoever holds the workspace's own key. */
export const OWNERS_RIGHTS = new Rights(
  { roles: [], projects: [], people: [] },
  { email: '', person: null, role: 'owner', access: {}, state: 'active' },
);
