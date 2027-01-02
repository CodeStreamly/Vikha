// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo workspace's invented studio beyond its tasks: the team, and what a span of days adds to its books (the
 * payments that became known, the money received, the procurements booked), and who sees what.
 *
 * @remarks
 * The studio's life is one timeline from 1 January 2026 (`calendar.ts`). A planned record (a project's payments, a
 * procurement) becomes known six months before its day, money received on its day; so a demo caught up from one day
 * to the next gains exactly the records between them, and one made on a day holds what a demo caught up to it holds.
 * The use case puts each part in through the same use cases the page and an agent call (`application/demo.ts`).
 */
import type { DemoContent, DemoEvents, DemoMember, DemoSpan } from '../../application/ports.ts';
import type { Picture } from '../../domain/profile.ts';
import type { TeamToml } from '../../domain/team.ts';
import { ahead } from './calendar.ts';
import { studioCards } from './cards.ts';
import { moneyOf, studioOverheads, studioTools } from './ledger.ts';
import { OWN_PROJECT, studioOwnProjects } from './ownProjects.ts';
import { STUDIO_LINKS, studioOwnTasks } from './ownTasks.ts';
import { studioTeam } from './people.ts';
import { projectsUntil } from './projects.ts';
import { studioRequests } from './requests.ts';
import { photoBeside, studioFile } from './sources.ts';
import { studioUnsettled } from './unsettled.ts';

/** Whether a record of this day falls in the span, the span's days moved by `lead` (six months ahead, or none). */
function isIn(span: DemoSpan, day: string, lead: (day: string) => string): boolean {
  return (span.after === null || day > lead(span.after)) && day <= lead(span.upTo);
}

/** The same day. */
function itself(day: string): string {
  return day;
}

/** What the span adds: payments of the projects that became known, money received, procurements booked. */
function events(span: DemoSpan): DemoEvents {
  const books = projectsUntil(ahead(span.upTo)).map((project) => ({ project, money: moneyOf(project) }));
  const known = books.filter(({ project }) => isIn(span, project.start, ahead));
  const costs = [...studioTools(), ...studioOverheads(), ...books.flatMap(({ money }) => money.costs)];
  const { rates, paidShare } = studioFile();
  return {
    payments: {
      settings: { rates_to_usd: { ...rates }, paid_when_received_share: paidShare },
      payments: known.flatMap(({ money }) => money.payments.map(({ row }) => row)),
    },
    receipts: books.flatMap(({ money }) => money.receipts).filter((one) => isIn(span, one.date, itself)),
    costs: costs.filter((cost) => isIn(span, cost.from, ahead)),
  };
}

/** The studio's team, with the time off that starts up to six months after the day. */
function team(day: string): TeamToml {
  return studioTeam(ahead(day));
}

/** Who sees what besides the owner: the projects of their kinds known by the day, or every one. */
function members(day: string): readonly DemoMember[] {
  const projects = projectsUntil(ahead(day));
  return studioFile().members.map(([email, person, role, kinds]) => {
    const seen = kinds === null ? null : projects.filter((one) => kinds.includes(one.kind[0])).map((one) => one.name);
    return { email, person, role, projects: seen };
  });
}

/** The photo a person of the studio put in. */
function photoOf(file: string): Picture {
  return { type: 'image/png', bytes: photoBeside(file) };
}

/** The invented studio. */
export const STUDIO: DemoContent = {
  get seat(): string {
    return studioFile().seat;
  },
  team,
  events,
  members,
  requests: studioRequests,
  cards: studioCards,
  projects: studioOwnProjects,
  tasks: studioOwnTasks,
  links: STUDIO_LINKS,
  unsettled: studioUnsettled,
  decided: { off: 'dayOff', dismissed: 'duplicate' },
  work: [
    { action: 'work.add', list: 'statuses', entry: { name: 'With the client', means: 'waiting' } },
    { action: 'work.add', list: 'types', entry: { name: 'Design review', level: 'task', statuses: null } },
  ],
  priorities: [
    {
      action: 'priority.add',
      entry: { name: 'Someday', color: 'blue', note: 'An idea worth keeping, which nobody waits for' },
    },
  ],
  chosen: [
    {
      project: OWN_PROJECT,
      said: {
        priorities: ['high', 'normal', 'low'],
        first: 'normal',
        notes: [{ priority: 'high', note: 'The site cannot open without it' }],
      },
    },
  ],
  get photos() {
    return studioFile().photos.map(([email, file]) => ({ email, picture: photoOf(file) }));
  },
};
