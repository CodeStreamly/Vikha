// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The studio a demo is filled with, invented and in memory, and the fixtures' team it is of. */
import type { WorkAdding } from '@vikha/domain';
import type {
  DemoCard,
  DemoContent,
  DemoCost,
  DemoEvents,
  DemoMember,
  DemoReceipt,
  DemoRequest,
  DemoSpan,
} from '../src/application/ports.ts';
import type { PaymentSent } from '../src/domain/addingPayment.ts';
import type { ProjectAsked } from '../src/domain/makingProjects.ts';
import type { TeamToml } from '../src/domain/team.ts';
import { paymentsDoc, teamFile } from './support.ts';

/** The fixtures' team as its file is written: Dana (dev-1, with her email) and Pat (pm-1, with none). */
export function makeSeedTeam(): TeamToml {
  return teamFile().document();
}

/** Whether the day falls in the span. */
function isIn(span: DemoSpan, day: string): boolean {
  return (span.after === null || day > span.after) && day <= span.upTo;
}

/** The studio a demo is filled with: the fixtures' team with Pat's seat, their payments, two tools, two members. */
export class MemoryStudio implements DemoContent {
  readonly seat = 'pm-1';
  /** What it decided about its problems. */
  readonly decided = { off: 'lowEvm', dismissed: 'blockedLong' } as const;
  /** The photos its people put in: none unless a test puts one in. */
  readonly photos: DemoContent['photos'] = [];
  /** The time off its people ask for: none unless a test says. */
  readonly asked: DemoRequest[] = [];
  /** The cards its people have: none unless a test says. */
  readonly carded: DemoCard[] = [];
  /** The statuses and types it adds: none unless a test says. */
  readonly work: WorkAdding[] = [];
  /** The priorities it adds: none unless a test says. */
  readonly priorities: DemoContent['priorities'] = [];
  /** The priorities its own projects work with: every one unless a test says. */
  readonly chosen: DemoContent['chosen'] = [];
  /** The projects it keeps in Vikha alone: none unless a test says. */
  readonly owned: ProjectAsked[] = [];
  /** The days its team was asked for. */
  readonly days: string[] = [];
  /** The spans its events were asked for. */
  readonly spans: DemoSpan[] = [];
  /** What reading its events fails with, when it fails. */
  failure: Error | null = null;
  /** A payment, which the plan may not show, that five more are received on 2027-01-10, after the rest. */
  strayPayment: string | null = null;
  /** The owner of one more procurement from 2027-01-10, put in after the rest, when there is one. */
  strayOwner: string | null = null;
  /** A second amount received on the hundred-dollar payment on 2027-01-04, beside the thirty, when there is one. */
  secondPart: number | null = null;
  /** The day Lee starts to see the website, when it is not from the start. */
  websiteFrom: string | null = null;

  /** The time off its people ask for. */
  readonly requests = (): readonly DemoRequest[] => this.asked;
  /** The cards its people have. */
  readonly cards = (): readonly DemoCard[] => this.carded;
  /** The projects it keeps in Vikha alone. */
  readonly projects = (): ReturnType<DemoContent['projects']> => this.owned;
  /** The tasks it keeps in them: none unless a test says. */
  readonly tasks: DemoContent['tasks'] = () => [];
  /** The links between those: none unless a test says. */
  readonly links: DemoContent['links'] = [];
  /** The payments it has not settled yet: none unless a test says. */
  readonly open: PaymentSent[] = [];
  /** The payments it has not settled yet, by the use case's name for them. */
  readonly unsettled = (): readonly PaymentSent[] => this.open;

  /** The fixtures' team. */
  team(day: string): TeamToml {
    this.days.push(day);
    return makeSeedTeam();
  }

  /**
   * What the span adds, unless reading it fails: the fixtures' payments to a demo being made; forty of the
   * hundred-dollar payment on 2026-12-03 and thirty on 2027-01-04 (and the second part, when set), then the stray
   * receipts; a design tool and the studio's code hosting from 2026-12-03, and the website's hosting from 2027-01-04.
   */
  events(span: DemoSpan): DemoEvents {
    if (this.failure !== null) throw this.failure;
    this.spans.push(span);
    const receipts: DemoReceipt[] = [
      { payment: 'PL-5', date: '2026-12-03', amount: 40, rate: 1, rateSource: 'manual' },
      { payment: 'PL-5', date: '2027-01-04', amount: 30, rate: 1, rateSource: 'manual' },
      ...(this.secondPart === null
        ? []
        : [{ payment: 'PL-5', date: '2027-01-04', amount: this.secondPart, rate: 1, rateSource: 'manual' as const }]),
      ...(this.strayPayment === null
        ? []
        : [{ payment: this.strayPayment, date: '2027-01-10', amount: 5, rate: 1, rateSource: 'manual' as const }]),
    ];
    const costs = [
      makeDemoCost(),
      makeDemoCost({ title: 'Code hosting', vendor: 'Repohub', project: null }),
      makeDemoCost({ title: 'Website hosting', vendor: 'Cloudnest', from: '2027-01-04' }),
      ...(this.strayOwner === null
        ? []
        : [makeDemoCost({ title: 'Fonts', owner: this.strayOwner, from: '2027-01-10' })]),
    ];
    const file = span.after === null ? paymentsDoc() : { payments: [] };
    return {
      payments: { ...file, payments: file.payments ?? [] },
      receipts: receipts.filter((one) => isIn(span, one.date)),
      costs: costs.filter((one) => isIn(span, one.from)),
    };
  }

  /** Dana, a manager over everything; Lee, who sees two projects the plan has not, and the website from `websiteFrom`. */
  members(day: string): readonly DemoMember[] {
    const website = this.websiteFrom === null || day >= this.websiteFrom ? ['Acme — Website', 'Acme — Archive'] : [];
    return [
      { email: 'dana@acme.example', person: 'dev-1', role: 'manager', projects: null },
      { email: 'lee@acme.example', person: 'dev-2', role: 'member', projects: [...website, 'Nowhere'] },
    ];
  }
}

/** A tool the studio pays for monthly, for the fixtures' project «Acme — Website» (by name), owned by Pat. */
function makeDemoCost(over: Partial<DemoCost> = {}): DemoCost {
  const money = { amount: 15, currency: 'USD', billing: 'month' as const };
  return {
    kind: 'tool',
    title: 'Design tool',
    vendor: 'Canvasly',
    project: 'Acme — Website',
    ...money,
    from: '2026-12-03',
    to: null,
    seats: 2,
    owner: 'pm-1',
    note: '',
    ...over,
  };
}
