// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project made and changed over MCP (#815): by the page's own rules and rights, its line in the history signed as an
 * agent's.
 *
 * @remarks
 * Dana's client works on 4 Dec 2026 beside «Acme — Website», a project of the tracker's.
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { KEY } from '../agent.ts';
import { danasClient } from '../grantPeople.ts';
import { makeHarborSaid } from '../ownProjects.ts';
import { renamingCopy, type Renaming } from '../projects.ts';
import { AGREED } from '../taskingAgent.ts';
import { told } from '../toolWords.ts';
import { callerOf, type Calling } from '../workingAgent.ts';

/** Dana's client over a copy with one project of a tracker, Dana kept so (a manager unless given). */
async function naming(
  dana: Partial<WorkspaceMember> = { role: 'manager' },
  { rights = 'propose', token }: { readonly rights?: 'read' | 'propose'; readonly token?: string } = {},
): Promise<{ readonly copy: Renaming; readonly call: Calling }> {
  const copy = await renamingCopy();
  const client = await danasClient(rights, { dana, swapped: { plan: copy.plans, projects: copy.naming } });
  return { copy, call: callerOf(client, token) };
}

/** Dana's client over this copy, Dana a manager of this one project. */
function limitedTo({ plans, naming: projects }: Renaming, project: string): ReturnType<typeof danasClient> {
  const dana = { role: 'manager', access: { projects: [project] } } as const;
  return danasClient('propose', { dana, swapped: { plan: plans, projects } });
}

/** What the lines of the project's history say, by whom, by which agent and why. */
async function lines({ plans }: Renaming, id = 'harbor'): Promise<unknown[]> {
  const { projects } = (await plans.last()).plan;
  const log = projects.find((project) => project.id === id)?.log ?? [];
  return log.map(({ by, agent, summary, comment }) => [by, agent, summary, comment]);
}

test('AC1: an agent makes a project, on the plan at once, its history saying whose agent did it and why', async () => {
  const { copy, call } = await naming();
  const [isError, answer] = await call('create_project', makeHarborSaid());
  const { plan } = await copy.plans.last();
  const { priority, team, ...kept } = plan.projects.at(-1) ?? { priority: null, team: null };
  assert.deepEqual([isError, answer, priority, team], [false, { project: kept }, 0, []]);
  assert.deepEqual(await lines(copy), [
    ['dev-1', 'Agent', 'New project «Harbor»: code «HRB»; start 2026-12-07; deadline 2027-02-26', 'agreed'],
  ]);
});

test('AC1: a project said by its name alone starts today, its key made from the name, with no deadline', async () => {
  const { copy, call } = await naming();
  assert.equal((await call('create_project', { name: 'Pier', ...AGREED }))[0], false);
  assert.deepEqual(await lines(copy, 'pier'), [
    ['dev-1', 'Agent', 'New project «Pier»: code «PIER»; start 2026-12-04', 'agreed'],
  ]);
});

test('AC1 AC3: an agent changes only what it names of a project, and changes it back', async () => {
  const { copy, call } = await naming();
  await call('create_project', makeHarborSaid());
  const changes = [
    { project: 'HRB', name: 'Harbor site', deadline: null },
    { project: 'Harbor site', name: 'Harbor', formerNames: [], deadline: '2027-02-26' },
  ];
  const refused: unknown[] = [];
  for (const change of changes) refused.push((await call('change_project', { ...change, ...AGREED }))[0]);
  assert.deepEqual(refused, [false, false]);
  assert.deepEqual((await lines(copy)).slice(1), [
    [
      'dev-1',
      'Agent',
      'Project changed: name «Harbor» → «Harbor site»; former names added: «Harbor»; deadline 2027-02-26 → none',
      'agreed',
    ],
    [
      'dev-1',
      'Agent',
      'Project changed: name «Harbor site» → «Harbor»; former names added: «Harbor site»; former names removed: «Harbor»; deadline none → 2027-02-26',
      'agreed',
    ],
  ]);
  const { code, start, deadline } = (await copy.plans.last()).plan.projects.at(-1) ?? {};
  assert.deepEqual([code, start, deadline], ['HRB', '2026-12-07', '2027-02-26']);
});

test('AC1: a project of a tracker is given a code by an agent, but no days', async () => {
  const { copy, call } = await naming();
  const project = 'Acme — Website';
  assert.equal((await call('change_project', { project, code: 'web', ...AGREED }))[0], false);
  assert.deepEqual(await call('change_project', { project, start: '2026-12-07', ...AGREED }), [
    true,
    'only a project made in Vikha has days of its own',
  ]);
  assert.deepEqual(await lines(copy, 'acmewebsite'), [
    ['dev-1', 'Agent', 'Project changed: code none → «WEB»', 'agreed'],
  ]);
});

test('the workspace’s key makes a project for the person it names, its history saying an agent did', async () => {
  const { copy, call } = await naming(undefined, { token: KEY });
  assert.equal((await call('create_project', { name: 'Pier', ...AGREED }))[0], false);
  assert.deepEqual(await lines(copy, 'pier'), [
    ['pm-1', 'Agent', 'New project «Pier»: code «PIER»; start 2026-12-04', 'agreed'],
  ]);
});

/** What the page tells one who makes no projects. */
const NOT_MAKING = 'Only someone who may make projects in this workspace makes one';

/** What a client is told of a right its person does not have. */
const NOT_NAMING = 'The person who allowed this client may not edit the chart of this workspace';

/** What a client let in only to read is told when it saves. */
const READ_ONLY =
  'This client may only read: the person who connected it can let it record changes in Settings → Connections';

test.each<[string, Partial<WorkspaceMember>, 'read' | 'propose', readonly [unknown, unknown]]>([
  ['who may only see the plan', { role: 'member' }, 'propose', [NOT_MAKING, NOT_NAMING]],
  [
    'who may change the plan but is no manager',
    { role: 'member', access: { areas: { chart: 'edit' } } },
    'propose',
    [NOT_MAKING, 'kept'],
  ],
  [
    'who may change the settings but is no manager',
    { role: 'member', access: { areas: { settings: 'edit' } } },
    'propose',
    [NOT_MAKING, 'kept'],
  ],
  ['who let the client in only to read', { role: 'manager' }, 'read', [READ_ONLY, READ_ONLY]],
])(
  'AC4: for one %s, an agent makes and changes what they may, and the rest is refused',
  async (_who, dana, rights, said) => {
    const { copy, call } = await naming({ access: {}, ...dana }, { rights });
    const told = async (name: string, args: object): Promise<unknown> => {
      const [isError, answer] = await call(name, { ...args, ...AGREED });
      return isError ? answer : 'kept';
    };
    const answers = [
      await told('create_project', { name: 'Harbor' }),
      await told('change_project', { project: 'acmewebsite', code: 'WEB' }),
    ];
    assert.deepEqual(answers, said);
    assert.equal((await lines(copy)).length, 0);
  },
);

test('AC4: a project its person does not see is told as one there is none of', async () => {
  const { copy, call: byManager } = await naming();
  await byManager('create_project', makeHarborSaid());
  const call = callerOf(await limitedTo(copy, 'harbor'));
  const change = async (project: string): Promise<unknown> =>
    (await call('change_project', { project, code: 'WEB', ...AGREED }))[1];
  assert.deepEqual(
    [await change('acmewebsite'), await change('Nowhere')],
    ['No project «acmewebsite» among those that may be seen', 'No project «Nowhere» among those that may be seen'],
  );
  assert.deepEqual(await lines(copy, 'acmewebsite'), []);
});

test('AC4: what the page refuses of a project is refused to an agent with the same words, nothing kept', async () => {
  const { copy, call } = await naming();
  const refused = async (name: string, args: object): Promise<unknown> => {
    const [isError, answer] = await call(name, { ...args, ...AGREED });
    return isError && answer;
  };
  assert.deepEqual(
    [
      await refused('create_project', { name: 'Acme — Website' }),
      await refused('create_project', { name: 'Harbor', start: '2026-12-07', deadline: '2026-12-01' }),
      await refused('create_project', { name: 'Harbor', code: '2B' }),
      await refused('change_project', { project: 'acmewebsite' }),
      await refused('change_project', { project: 'acmewebsite', name: 'Acme — Website' }),
    ],
    [
      '«Acme — Website» is taken by «Acme — Website»',
      'the deadline cannot be before the start',
      'the key takes 2 to 10 Latin letters and digits, a letter first',
      'Name at least one field to change',
      'Nothing to change: the project is already called so.',
    ],
  );
  assert.equal((await copy.plans.last()).plan.projects.length, 1);
});

/** What a client is told of the names a project had. */
const FORMER =
  'Other names it had or is known by, all of them, in place of those it has: records under them are its own';

/** What a client is told of the key of a project it makes, and of the code of one it changes. */
const [KEY_MADE, CODE] = [
  'Its key, which its tasks are numbered by (HS: HS-1, HS-2): 2 to 10 Latin letters and digits, a letter first; null or left out: made from the name. With tracker: a short code, the tracker’s key when left out',
  'Its short code. Of a project kept in Vikha, the key of its tasks: another one numbers them all anew, each still found by the keys it had, and it cannot be taken away. Of a tracker’s, 1 to 10 letters and digits; null: none',
];

/** What a client is told of the key that makes a project of the tracker's. */
const TRACKER_KEY =
  'The key of the tracker’s project its tasks and dates come from, one of read_tracker_projects that is not taken; left out: its tasks are kept in Vikha';

test('AC1 AC3: a client is told what a project is made with', async () => {
  assert.deepEqual(await told('create_project'), [
    'Makes a project and answers with it: one whose tasks are kept in Vikha, for which only name is needed, or one of the connected tracker’s, for which only tracker is: it is only read, and its tasks come with the first pull, which starts by itself. Making one is for whoever may make projects in the workspace.',
    {
      name: 'What it is called; left out only with tracker: as the tracker calls it',
      tracker: TRACKER_KEY,
      code: KEY_MADE,
      formerNames: FORMER,
      start: 'The day it starts; left out: today. Never with tracker',
      deadline: 'The day it is due; null or left out: not agreed yet. Never with tracker',
    },
    [],
  ]);
});

test('AC1: a client is told what a project is changed with', async () => {
  assert.deepEqual(await told('change_project'), [
    'Changes the fields named of a project and leaves the others as they are. Each change is a line of its history, with who made it, when and why. A name it leaves stays among its former names. Only a project whose tasks are kept in Vikha has a start and a deadline of its own.',
    {
      project: 'The project, by its id, its name, its code or a former name',
      name: undefined,
      code: CODE,
      formerNames: FORMER,
      start: 'The day it starts',
      deadline: 'The day it is due; null: not agreed yet',
    },
    ['project'],
  ]);
});
