// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The invented studio a demo is filled with, as the use cases ask for it; `ports.ts` hands it on. */
import type {
  GanttCost,
  GanttReceipt,
  LinkEnds,
  NewTask,
  PriorityAdding,
  ProblemRule,
  WorkAdding,
  WorkDays,
} from '@vikha/domain';
import type { PaymentSent } from '../domain/addingPayment.ts';
import type { GivingSaid } from '../domain/givingSaid.ts';
import type { CardSent } from '../domain/keepingCards.ts';
import type { TimeOffSent } from '../domain/keepingTimeOff.ts';
import type { ProjectAsked } from '../domain/makingProjects.ts';
import type { Picture } from '../domain/profile.ts';
import type { RawPayment, RawPaymentsDoc } from '../domain/raw.ts';
import type { TeamToml } from '../domain/team.ts';

/** A procurement of the demo, its project named by name (the plan gives its id). */
export type DemoCost = Omit<GanttCost, 'id' | 'log'>;

/** Money received on one of the demo's payments, by the payment's id. */
export type DemoReceipt = GanttReceipt & { readonly payment: string };

/** A member of the demo besides its owner: their email, id on the team, role and the projects they see by name. */
export interface DemoMember {
  readonly email: string;
  readonly person: string;
  readonly role: string;
  /** The projects they see by name; null: every one. */
  readonly projects: readonly string[] | null;
}

/** The days a demo is caught up over: after the day it was last caught up to (null: a demo being made), up to today. */
export interface DemoSpan {
  readonly after: string | null;
  readonly upTo: string;
}

/** What a span of days adds to a demo's books, each part through its use case. */
export interface DemoEvents {
  /** The payments that became known, as the PM's payments file holds them. */
  readonly payments: RawPaymentsDoc & { readonly payments: RawPayment[] };
  /** The money received on the demo's payments. */
  readonly receipts: readonly DemoReceipt[];
  /** What the studio booked to pay for. */
  readonly costs: readonly DemoCost[];
}

/** Time off one of the studio's people asks for, and what the PM decides on it (null: it waits). */
export interface DemoRequest {
  readonly off: TimeOffSent;
  readonly decided: 'approved' | 'declined' | null;
}

/** What the card of one of the studio's people says. */
export interface DemoCard {
  readonly person: string;
  readonly card: CardSent;
}

/** What one of the studio's people says on a task of its own. */
interface DemoSaid {
  readonly by: string;
  readonly text: string;
}

/** A task the studio keeps in Vikha: its project by its name, the one over it by the title of one made before it. */
export interface DemoTaskAsked {
  /** Who makes it. */
  readonly by: string;
  readonly task: NewTask;
  /** What is said on it, the second an answer to the first and so on. */
  readonly said: readonly DemoSaid[];
  /** The status it is put in afterwards, with the reason; null when it stays as it was made. */
  readonly moved: { readonly state: string; readonly comment: string } | null;
  /** The true days of its work, with the reason; absent when it began and closed as Vikha counts it. */
  readonly days?: Partial<WorkDays> & { readonly comment: string };
}

/** A link of one of the studio's own tasks, each end named by its title, a task of the tracker by its key, and who says it. */
export interface DemoLinkAsked extends LinkEnds {
  readonly by: string;
}

/** The priorities a project the studio keeps in Vikha works with, by its name, said as an agent says them. */
interface DemoChoice {
  readonly project: string;
  readonly said: GivingSaid;
}

/** The invented studio a demo is filled with: one timeline, of which a day (`YYYY-MM-DD`) shows up to six months ahead. */
export interface DemoContent {
  /** The id of the PM's seat: the newcomer takes it, and the demo's changes are theirs. */
  readonly seat: string;
  /** The team, with the time off known on the day. */
  team(day: string): TeamToml;
  /** What the span of days adds to the demo's books. */
  events(span: DemoSpan): DemoEvents;
  /** Who sees what besides the owner, the projects named as known on the day. */
  members(day: string): readonly DemoMember[];
  /** The time off its people ask for on the day the demo is made. */
  requests(day: string): readonly DemoRequest[];
  /** The cards its people have on that day. */
  cards(day: string): readonly DemoCard[];
  /** The projects it keeps in Vikha alone on that day. */
  projects(day: string): readonly ProjectAsked[];
  /** The rule of the check the studio switched off, and of the problem it said is not one. */
  readonly decided: { readonly off: ProblemRule; readonly dismissed: ProblemRule };
  /** The statuses and types it added to those every workspace starts with. */
  readonly work: readonly WorkAdding[];
  /** The priorities it added to those every workspace starts with. */
  readonly priorities: readonly PriorityAdding[];
  /** The priorities its own projects work with, each project by its name. */
  readonly chosen: readonly DemoChoice[];
  /** The photos its people put in, each by their email. */
  readonly photos: readonly { readonly email: string; readonly picture: Picture }[];
  /** The tasks of the projects it keeps in Vikha alone as that day has them, each after the one over it. */
  tasks(day: string): readonly DemoTaskAsked[];
  /** The links of those tasks, with one another and with the tracker's. */
  readonly links: readonly DemoLinkAsked[];
  /** The payments it has not settled as that day has them, each of a project by its name. */
  unsettled(day: string): readonly PaymentSent[];
}
