// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links between tasks in `@vikha/domain` are the design system's, for every plan: the kinds and their words, what
 * still holds a task and what it holds, the tasks a plan's days are read by, and why a link is refused.
 *
 * @remarks
 * The design system's `GanttLinks` runs from the vendored bundle's own source (`test/design.ts`), on plans drawn at random.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import {
  drawnMeaning,
  holdsOf,
  isLinkOpen,
  keysAfter,
  keysBefore,
  LINK_KINDS,
  linkCircle,
  linkKindOf,
  linkNote,
  linkRefusal,
  linkSaid,
  linksIn,
  linkTwice,
  takesLinks,
  waitsOf,
  WORK_MEANINGS,
  type GanttItem,
  type LinkEnds,
  type LinkSeen,
  type PlanLinks,
  type TaskLink,
  type WorkMeaning,
} from '@vikha/domain';
import { crossed, designed } from '../design.ts';
import { makeMilestone } from '../planning.ts';

/** The ids of the kinds, those by time first. */
const KINDS = LINK_KINDS.map(({ id }) => id);

/** The tasks of every plan drawn: two milestones, then tasks, then sub-tasks. */
const PLACES = ['epic', 'epic', 'task', 'story', 'bug', 'task', 'subtask', 'subtask', 'subtask', 'subtask'] as const;

/** Their keys. */
const KEYS = PLACES.map((_, place) => `K-${String(place)}`);

/** How a task stands: what its status means, when its work began, and what it is under. */
interface Standing extends Pick<GanttItem, 'began' | 'invoice' | 'loe'> {
  readonly means: WorkMeaning;
  /** The category a tracker gives its status, where that is another one than the meaning has. */
  readonly told: GanttItem['cat'] | null;
  readonly milestone: string | null;
  /** The task it is a part of, when it is a sub-task. */
  readonly whole: string;
}

/** How a task may stand, drawn at random. */
const standing: fc.Arbitrary<Standing> = fc.record({
  means: fc.constantFrom(...WORK_MEANINGS),
  ...{ told: fc.constantFrom(null, null, 'progress' as const), began: fc.constantFrom(null, null, '2026-11-20') },
  milestone: fc.constantFrom(null, 'K-0', 'K-1'),
  whole: fc.constantFrom('K-2', 'K-3', 'K-4', 'K-5'),
  ...{ invoice: fc.constantFrom(false, false, true), loe: fc.constantFrom(false, false, true) },
});

/** The task drawn at this place: a sub-task stands in a task, a task may stand under a milestone. */
function placed({ means, told, milestone, whole, ...drawn }: Standing, place: number): GanttItem {
  const type = PLACES[place] ?? 'task';
  const { status, cat } = drawnMeaning(means);
  const tied = type === 'epic' ? {} : { epic: milestone, parent: type === 'subtask' ? whole : milestone };
  const former = place === 5 ? { formerKeys: ['OLD-5'] } : {};
  return makeMilestone({ ...drawn, ...tied, ...former, status, cat: told ?? cat, type, key: `K-${String(place)}` });
}

/** The tasks of a plan, in any order. */
const items: fc.Arbitrary<GanttItem[]> = fc
  .array(standing, { minLength: PLACES.length, maxLength: PLACES.length })
  .chain((all) => fc.shuffledSubarray(all.map(placed), { minLength: PLACES.length }));

/** Two different tasks and how they are linked, some of them known by a former key, outside the plan or nowhere. */
const ends = fc
  .record({
    kind: fc.constantFrom(...KINDS, ...KINDS.slice(0, 4)),
    from: fc.constantFrom(...KEYS),
    to: fc.constantFrom(...KEYS, 'OLD-5', 'OPS-2', 'OPS-10', 'GONE-1'),
  })
  .filter(({ from, to }) => from !== to);

/** What else may be said of a link: its second task closed to the reader, or a tracker's word. */
const said: fc.Arbitrary<Partial<TaskLink>> = fc.oneof(
  { arbitrary: fc.constant({}), weight: 4 },
  fc.constantFrom({ tracker: true } as const, { tracker: true, open: false } as const),
  fc.constantFrom({ to: null, closed: true } as const, { to: null, closed: true, open: true } as const),
);

/** The links of a plan, each with its id. */
const links = fc
  .array(fc.tuple(ends, said), { maxLength: 12 })
  .map((all) =>
    all.map(([link, more], place): TaskLink => ({ id: `L-${String(place)}`, by: null, at: null, ...link, ...more })),
  );

/** A plan as far as its links read it. */
const plans = fc.record({ items, links });

/** The plan as the bundle reads it, and each link's other end. */
const READ = `const G = NS.GanttLinks, { items, links } = input.plan;
  const data = { today: '2026-12-03', items, links, projects: [], people: [], jiraOff: 'copy', byKey: Object.fromEntries(items.map((i) => [i.key, i])) };
  const ends = (list) => list.map((x) => [x.link.id, x.side, x.other]);`;

/** Each link as its task has it: which one, from which side, and the task at the other end. */
function endsOf(seen: readonly LinkSeen[]): unknown[] {
  return seen.map((end) => [end.link.id, end.side, end.other]);
}

/** What the links of a plan say of one of its tasks. */
function toldOf(read: PlanLinks, key: string): unknown {
  const { start, end } = holdsOf(read, key);
  return {
    of: endsOf(read.of(key)),
    waits: [waitsOf(read, key, 'start'), waitsOf(read, key, 'end'), waitsOf(read, key)].map(endsOf),
    holds: [start, end].map(endsOf),
    days: [keysBefore(read, key), keysAfter(read, key)],
  };
}

test('AC2: the kinds are the design system’s, in its order, with its words in English', () => {
  const script = `const L = NS.GanttI18n.make('en'), G = NS.GanttLinks;
    return G.READY.map((k) => ({ kind: k, words: [G.said(L, k, 'from'), G.said(L, k, 'to'), L.t('link.' + k.id + '.note')] }));`;
  const ours = LINK_KINDS.map((kind) => ({
    kind,
    words: [linkSaid(kind, 'from'), linkSaid(kind, 'to'), linkNote(kind)],
  }));
  assert.deepEqual(crossed(ours), designed(script, {}));
});

test.prop([plans], { numRuns: 1000 })(
  'AC3: what holds a task, what it holds and whose end it begins after are the design system’s',
  (plan) => {
    const script = `${READ} return { open: links.map((l) => G.open(data, l)), told: input.keys.map((k) => {
      const held = G.holding(data, k);
      return { of: ends(G.of(data, k)), waits: ['start', 'end', undefined].map((end) => ends(G.waits(data, k, end))),
        holds: [held.start, held.end].map(ends), days: [G.before(data, k), G.after(data, k)] }; }) };`;
    const read = linksIn(plan);
    const ours = {
      open: plan.links.map((link) => isLinkOpen(read, link)),
      told: KEYS.map((key) => toldOf(read, key)),
    };
    assert.deepEqual(crossed(ours), designed(script, { plan, keys: KEYS }));
  },
);

/** What the shared domain says of a link asked about. */
function weighed(read: PlanLinks, asked: LinkEnds): unknown {
  const rights = { mayLink: () => true, isTracked: () => false };
  return [linkTwice(read, asked), linkCircle(read, asked), linkRefusal(read, asked, rights)];
}

test.prop([plans, fc.array(ends, { minLength: 1, maxLength: 6 })], { numRuns: 1000 })(
  'AC6: the link two tasks have already, the circle a new one closes and why it is refused are the design system’s',
  (plan, asked) => {
    const script = `${READ} const work = NS.GanttReach.work; NS.GanttReach.work = () => true;
      try { return input.asked.map((l) => [G.twice(data, l), G.circle(data, l), G.refusal(data, l)]); }
      finally { NS.GanttReach.work = work; }`;
    const byKey = asked.filter(({ to }) => to !== 'OLD-5');
    const read = linksIn(plan);
    assert.deepEqual(crossed(byKey.map((link) => weighed(read, link))), designed(script, { plan, asked: byKey }));
  },
);

test.prop([items])('the tasks links are made on are the design system’s', (drawn) => {
  const script = 'return input.items.map(NS.GanttLinks.takes);';
  assert.deepEqual(drawn.map(takesLinks), designed(script, { items: drawn }));
});

test('a kind no one brings is none of ours', () => {
  assert.equal(linkKindOf('blocks'), undefined);
});
