// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks of the studio's own website, which it keeps in Vikha: two milestones, the work under them on every level,
 * what its people said on it, the true days of what was under way before, one task that waits for an answer and one
 * cancelled.
 */
import type { NewTask } from '@vikha/domain';
import type { DemoTaskAsked } from '../../application/ports.ts';
import { addDays } from '../../domain/days.ts';
import { mondayFrom } from './calendar.ts';
import { OWN_PROJECT } from './ownProjects.ts';
import { studioFile } from './sources.ts';

/** A task of the studio before its project is said: it stands in the status work starts from unless told otherwise. */
type Asked = Pick<NewTask, 'title' | 'kind'> & Partial<NewTask>;

/** The titles other tasks name. */
const [SITE, BLOG, CASES, CALL] = [
  'New portfolio is online',
  'Studio blog is open',
  'Case study pages',
  'A visitor books a call',
];

/** Why the days of work older than the project's tasks are said. */
const BEFORE = 'It was under way before we kept it here';

/** The task made by this person, with these words said on it, its true days said and moved on afterwards or not. */
function asked(by: string, task: Asked, after: Partial<Omit<DemoTaskAsked, 'by' | 'task'>> = {}): DemoTaskAsked {
  return { by, task: { project: OWN_PROJECT, state: 'todo', ...task }, said: [], moved: null, ...after };
}

/** From one day to another, counted from the Monday of the week the day is in. */
function spanIn(day: string): (start: number, due: number) => { readonly start: string; readonly due: string } {
  const monday = mondayFrom(addDays(day, -6));
  return (start, due) => ({ start: addDays(monday, start), due: addDays(monday, due) });
}

/** The first milestone and the tasks under it. */
function portfolio(day: string, pm: string): DemoTaskAsked[] {
  const during = spanIn(day);
  const description = 'Each case tells what the client asked for, what we made and what came of it.';
  const criteria = ['Three cases are published', 'Every case opens in under two seconds'];
  const [whole, first] = [during(-14, 32), during(-7, 18)];
  const pages = { description, criteria, components: ['Portfolio'], assignee: 'acct-nadia', ...first };
  const phone = 'The phone number a visitor types is not in the letter we get.';
  return [
    asked(
      pm,
      { title: SITE, kind: 'epic', owner: pm, state: 'progress', ...whole },
      { days: { began: whole.start, comment: BEFORE } },
    ),
    asked(
      pm,
      { title: CASES, kind: 'story', parent: SITE, state: 'progress', priority: 'high', labels: ['Launch'], ...pages },
      {
        said: [
          { by: 'acct-lee', text: 'Do we show the budget of each project?' },
          { by: pm, text: 'No, only how long it took and who worked on it.' },
        ],
        days: { began: first.start, comment: BEFORE },
      },
    ),
    asked(pm, {
      ...{ title: CALL, kind: 'story', parent: SITE, assignee: 'acct-omar' },
      ...{ labels: ['Launch', 'Client feedback'], ...during(21, 30) },
    }),
    asked('acct-theo', {
      ...{ title: 'Contact form loses the phone number', kind: 'bug', parent: SITE, state: 'review' },
      ...{ priority: 'high', labels: ['Client feedback'] },
      ...{ assignee: 'acct-theo', description: phone, blocks: [CALL], ...during(-3, 4) },
    }),
  ];
}

/** The pieces of the case study pages. */
function pieces(day: string, pm: string): DemoTaskAsked[] {
  const [during, piece] = [spanIn(day), { kind: 'subtask', parent: CASES }];
  const [layout, page, done] = ['Page layout', 'The page itself', during(-7, -3)];
  return [
    asked(
      'acct-lee',
      { title: page, ...piece, assignee: 'acct-nadia', estimate: 16, ai: true, ...during(0, 11) },
      {
        moved: { state: 'progress', comment: 'The layout is agreed' },
      },
    ),
    asked(
      'acct-lee',
      {
        ...{ title: layout, ...piece, state: 'done', assignee: 'acct-lee', estimate: 12, remaining: 0 },
        ...{ blocks: [page], ...done },
      },
      { days: { began: done.start, closed: done.due, comment: BEFORE } },
    ),
    asked(pm, {
      title: 'Words of the first three cases',
      ...piece,
      assignee: 'acct-sofia',
      estimate: 10,
      ...during(7, 18),
    }),
  ];
}

/** The second milestone: its one task waits for an answer, and the other is given up. */
function blog(day: string, pm: string): DemoTaskAsked[] {
  const during = spanIn(day);
  const blockedNote = 'The client has not said yes to being named';
  return [
    asked(pm, { title: BLOG, kind: 'epic', owner: 'acct-sofia', ...during(28, 60) }),
    asked('acct-sofia', {
      ...{
        title: 'First article: how a brand book is made',
        kind: 'task',
        parent: BLOG,
        state: 'blocked',
        blockedNote,
      },
      ...{ assignee: 'acct-sofia', labels: ['Writing'], ...during(28, 39) },
    }),
    asked(
      pm,
      { title: 'Newsletter sign-up', kind: 'story', parent: BLOG, priority: 'low', labels: ['Writing'] },
      { moved: { state: 'canceled', comment: 'The blog comes first; we come back to it in the spring' } },
    ),
  ];
}

/** The tasks the studio keeps in Vikha as this day has them. */
export function studioOwnTasks(day: string): DemoTaskAsked[] {
  const { seat } = studioFile();
  return [...portfolio(day, seat), ...pieces(day, seat), ...blog(day, seat)];
}
