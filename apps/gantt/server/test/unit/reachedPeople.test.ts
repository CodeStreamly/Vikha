// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a person reads and changes of others through the use cases: of those whose records they are sent, and nothing
 * of one who is on their plan by name alone, as the author of a history.
 *
 * @remarks
 * Dana (`dev-1`) edits people and time off, of the app alone and without the money area. Pat (`pm-1`) holds a task of
 * the app; Lee (`dev-9`) approved Pat's time off and is named by nothing else Dana is sent.
 */
import assert from 'node:assert/strict';
import { taskPlacesOf, type KeptTimeOff, type TimeOffAction } from '@vikha/domain';
import { test } from 'vitest';
import { keepTimeOff } from '../../src/application/keptTimeOff.ts';
import { NotFoundError } from '../../src/application/money.ts';
import { readPeople } from '../../src/application/people.ts';
import { keepCard } from '../../src/application/personCards.ts';
import { keepNote } from '../../src/application/personNotes.ts';
import { readPlan } from '../../src/application/planReading.ts';
import { pictureSeen } from '../../src/application/profiles.ts';
import { keepSettings, readSettings } from '../../src/application/sharedSettings.ts';
import { exported } from '../../src/domain/exporting.ts';
import { builtAsked } from '../../src/domain/planAsk.ts';
import { planSeen } from '../../src/domain/seen.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeCardChange, makeCardSent, MemoryCards, MemoryNotes } from '../cards.ts';
import { makeKeptWorkspace, makeSeedTeam } from '../copying.ts';
import { makeCheckDecision, makeDismissed } from '../decisions.ts';
import { makeUnplaced, makeWorkspaceView } from '../exporting.ts';
import { makeEmail, makeLogEntry } from '../factories.ts';
import { MemorySettings } from '../memorySettings.ts';
import {
  DECIDING,
  makeApproved,
  makeDecidedPlan,
  makeLeeByName,
  makeMemberAccess,
  makePeoplePlan,
  TEAM,
} from '../namedPeople.ts';
import { makeMilestone, makeMove, makeViewer } from '../planning.ts';
import { makePicture, MemoryProfiles, profilesOver } from '../profiles.ts';
import { makeKeptTimeOff, makeSentTimeOff, makeTimeOffChange, MemoryTimeOff } from '../timeOff.ts';
import { rightsTo } from '../rights.ts';
import { ROLE_TEMPLATES } from '../setAreas.ts';
import { BY_ITSELF } from '../../src/application/author.ts';
import { askerWith } from '../savers.ts';

/** Dana's rights. */
const ACCESS = makeMemberAccess(['app'], { people: 'edit', timeOff: 'edit' });

/** Dana, asking. */
const DANA = askerWith(rightsTo(ACCESS, 'dev-1', makeDecidedPlan()), makeEmail());

/** What every use case here is run over: the plan as last built, the copy and the clock. */
function makeSources() {
  const last = () => Promise.resolve({ plan: makeDecidedPlan(), notes: [] });
  const plans = { last, timeOffKept: () => Promise.resolve() };
  const copy = { held: () => makeKeptWorkspace(), team: () => Promise.resolve(teamFrom(makeSeedTeam())) };
  return { plans, copy, clock: { minute: () => '2026-12-09T14:05' } };
}

/** Dana doing this to the time off with this id (null: it begins), of this person. */
function movedBy(timeOff: MemoryTimeOff, action: TimeOffAction, [id, person]: [string | null, string]) {
  const by = { asker: DANA, change: makeTimeOffChange(action) };
  const off = makeSentTimeOff({ person, reason: 'We ship' });
  return keepTimeOff({ ...makeSources(), timeOff }, { id, seen: 0, off }, by);
}

test('time off is entered and decided on for one whose records are sent, and not found for one there by name', async () => {
  const waiting = makeKeptTimeOff({ id: 'ill', person: 'dev-9' });
  const timeOff = new MemoryTimeOff(waiting);
  await assert.rejects(movedBy(timeOff, 'timeOff.add', [null, 'dev-9']), new NotFoundError('dev-9'));
  await assert.rejects(movedBy(timeOff, 'timeOff.approve', ['ill', 'dev-9']), new NotFoundError('ill'));
  await assert.rejects(movedBy(timeOff, 'timeOff.decline', ['ill', 'dev-9']), new NotFoundError('ill'));
  const left: readonly KeptTimeOff[] = await timeOff.all();
  const entered = await movedBy(timeOff, 'timeOff.add', [null, 'pm-1']);
  assert.deepEqual([left, entered.person, entered.state], [[waiting], 'pm-1', 'approved']);
});

test('a card is changed for one whose records are sent, and not found for one there by name', async () => {
  const cards = new MemoryCards();
  const save = (person: string) =>
    keepCard(
      { ...makeSources(), cards },
      { person, seen: 0, card: makeCardSent() },
      { asker: DANA, change: makeCardChange({ by: 'dev-1' }) },
    );
  await assert.rejects(save('dev-9'), new NotFoundError('dev-9'));
  const { id } = await save('pm-1');
  assert.deepEqual([id, (await cards.all()).map(({ person }) => person)], ['pm-1', ['pm-1']]);
});

test('a note is kept on one whose records are sent, and not found for one there by name', async () => {
  const notes = new MemoryNotes();
  const note = (person: string) => keepNote({ ...makeSources(), notes }, { person, text: 'Likes a call' }, DANA);
  await assert.rejects(note('dev-9'), new NotFoundError('dev-9'));
  await note('pm-1');
  assert.deepEqual(Object.keys(await notes.of(makeEmail())), ['pm-1']);
});

test.each([
  ['the app', ['app'], 'edit'],
  ['every project', 'all', 'none'],
] as const)(
  'to one who sees %s, no setting of one there by name is told, and a save leaves it as kept',
  async (_seen, projects, timeOff) => {
    const rights = rightsTo(makeMemberAccess(projects, { timeOff }), 'dev-1', makeDecidedPlan());
    const asker = askerWith(rights, makeEmail());
    const plan = makePeoplePlan({
      ...makeDecidedPlan(),
      timeOff: [makeApproved('pm-1', 'dev-9'), makeApproved('dev-1', 'dev-9')],
    });
    const plans = { last: () => Promise.resolve({ plan, notes: [] }) };
    const sources = { ...makeSources(), plans, settings: new MemorySettings() };
    const hours = { 'pm-1': { hours: 100 }, 'dev-9': { hours: 90 } };
    await sources.settings.keep(
      JSON.stringify({ people: hours, peopleOrder: ['dev-9', 'pm-1'], hiddenPeople: ['dev-9', 'dev-8'] }),
      null,
    );
    const shown = await readSettings(sources, asker);
    const settings = {
      people: { 'pm-1': { hours: 80 }, 'dev-9': { hours: 1 } },
      peopleOrder: ['pm-1'],
      hiddenPeople: [],
    };
    await keepSettings(sources, asker, { settings, seen: 1 });
    assert.deepEqual(
      [shown?.settings, (await sources.settings.read())?.settings],
      [
        { people: { 'pm-1': { hours: 100 } }, peopleOrder: ['pm-1'], hiddenPeople: [] },
        {
          people: { 'pm-1': { hours: 80 }, 'dev-9': { hours: 90 } },
          peopleOrder: ['pm-1', 'dev-9'],
          hiddenPeople: ['dev-9', 'dev-8'],
        },
      ],
    );
  },
);

test('a photo is given of one whose records are sent, and none of one there by name', async () => {
  const [store, matches] = [new MemoryProfiles(), { [makeEmail('lee')]: 'dev-9', [makeEmail('pat')]: 'pm-1' }];
  await store.keep(makeEmail('lee'), { picture: makePicture('l') });
  await store.keep(makeEmail('pat'), { picture: makePicture('p') });
  const profiles = profilesOver(store, matches);
  const versions = ['pm-1', 'dev-9'].map(
    async (person) => (await pictureSeen({ ...makeSources(), profiles }, DANA, person))?.version ?? null,
  );
  assert.deepEqual(await Promise.all(versions), ['p', null]);
});

test('the team read tells of one there by name who they are, and neither their email nor whether they are away', async () => {
  const people = await readPeople({ ...makeSources(), settings: { read: () => Promise.resolve(null) } }, DANA);
  assert.deepEqual(
    people.map(({ id, timeOff }) => [id, timeOff?.length]),
    [
      ['dev-1', 0],
      ['pm-1', 1],
      ['dev-9', undefined],
    ],
  );
  assert.deepEqual(
    people.map((one) => 'nameOnly' in one),
    [false, false, true],
  );
  assert.deepEqual(people[2], { id: 'dev-9', name: 'Person dev-9', weekHours: 40, nameOnly: true });
});

test.each([{}, { projects: ['app'] }, { people: ['dev-9'] }])(
  'the plan an agent reads with %j says who is there by name alone, and of nobody else',
  async (ask) => {
    const sources = {
      ...makeSources(),
      clock: { today: () => '2026-12-09' },
      settings: { read: () => Promise.resolve(null) },
    };
    const { people } = (await readPlan(sources, ask, DANA)).plan;
    assert.deepEqual(
      people.filter((one) => 'nameOnly' in one),
      [makeLeeByName()],
    );
  },
);

test('a plan filtered down to where only a history names one whose records are sent does not say they are there by name alone', async () => {
  const items = [
    makeMilestone({ assignee: 'dev-1', history: [makeMove({ by: 'pm-1' })] }),
    makeMilestone({ key: 'AC-2', assignee: 'pm-1' }),
  ];
  const plans = { last: () => Promise.resolve({ plan: makePeoplePlan({ items }), notes: [] }) };
  const sources = {
    ...{ ...makeSources(), plans },
    clock: { today: () => '2026-12-09' },
    settings: { read: () => Promise.resolve(null) },
  };
  const { people } = (await readPlan(sources, { task: 'AC-1' }, { ...DANA, ...BY_ITSELF })).plan;
  assert.deepEqual(
    people.map((one) => [one.id, 'nameOnly' in one]),
    [
      ['dev-1', false],
      ['pm-1', false],
    ],
  );
});

test('a file names who decided without their email, of all a person sees and of one project', () => {
  const team = [...TEAM, 'dev-9'].map((id) => ({ id, name: id, email: makeEmail(id) }));
  const from = {
    plan: makeDecidedPlan(),
    view: makeWorkspaceView({ team }),
    madeBy: '1.4.0',
    madeAt: '2026-12-03T20:15',
  };
  const emails = [null, 'app'].map((project) =>
    exported(from, { rights: DANA.rights, team: new Set(TEAM) }, project).plan.people.map(({ id, email }) => [
      id,
      email,
    ]),
  );
  const [pat, lee] = [
    ['pm-1', makeEmail('pm-1')],
    ['dev-9', null],
  ];
  assert.deepEqual(emails, [
    [['dev-1', makeEmail('dev-1')], pat, lee],
    [pat, lee],
  ]);
});

test('a project’s file names by name alone whoever only the history of a receivable off the chart names', () => {
  const log = [makeLogEntry('receipt.add', { by: 'dev-9' })];
  const unplaced = [makeUnplaced({ project: 'site', reason: 'noDate', log })];
  const plan = { ...makeDecidedPlan(), items: [], unplaced };
  const from = { plan, view: makeWorkspaceView(), madeBy: '1.4.0', madeAt: '2026-12-03T20:15' };
  const file = exported(from, makeViewer(ROLE_TEMPLATES.owner, 'dev-1', TEAM), 'site');
  assert.deepEqual(
    [file.money?.unplaced.map((one) => one.log), file.plan.people, file.plan.timeOff],
    [[log], [{ id: 'dev-9', name: 'Person dev-9', short: 'P', norm: 40, email: null }], []],
  );
});

test.each([
  ['a project’s file', 'all', 'site'],
  ['the file of one limited to a project', ['site'], null],
] as const)('%s names nobody for a decision about a problem, which it does not hold', (_file, projects, project) => {
  const plan = makePeoplePlan({
    items: [makeMilestone({ assignee: 'dev-1' })],
    checks: [makeCheckDecision({ project: null, by: 'dev-9' })],
    dismissed: [makeDismissed({ by: 'dev-8' })],
  });
  const from = { plan, view: makeWorkspaceView(), madeBy: '1.4.0', madeAt: '2026-12-03T20:15' };
  const file = exported(from, makeViewer({ ...ROLE_TEMPLATES.owner, projects }, 'dev-1', TEAM), project);
  assert.deepEqual(
    file.plan.people.map(({ id }) => id),
    ['dev-1'],
  );
});

test.each([{ people: ['pm-1'] }, { projects: ['app'] }, { mine: true }])(
  'the plan asked for with %j keeps whoever decided on a time off it keeps',
  (ask) => {
    const plan = planSeen(makeDecidedPlan(), {
      rights: rightsTo(DECIDING, 'dev-1', makeDecidedPlan()),
      team: new Set(TEAM),
    });
    const asked = builtAsked({ plan, notes: [] }, ask, {
      me: 'pm-1',
      today: '2026-12-03',
      places: taskPlacesOf([]),
    }).plan;
    assert.deepEqual(
      [asked.timeOff, asked.people.map(({ id }) => id)],
      [[makeApproved('pm-1', 'dev-9')], ['pm-1', 'dev-9']],
    );
  },
);
