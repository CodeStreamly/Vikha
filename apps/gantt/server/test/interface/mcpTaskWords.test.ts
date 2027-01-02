// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a client is told of the tools of the tasks kept in Vikha, and what one of them does not take at all (#28). */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { SHORT_FROM } from '../../src/interface/agentTaskAnswers.ts';
import { tasking } from '../tasking.ts';
import { AGREED, makeDayWords, makeFieldWords } from '../taskingAgent.ts';
import { told } from '../toolWords.ts';
import { callerOf } from '../workingAgent.ts';

/** What a client is told of the key a tool takes. */
const KEY = 'The key of the task, one it has or had';

/** What a client is told of the short answer by each tool that saves. */
const ASK_SHORT = `Ask for answer «short»; from ${SHORT_FROM} it comes without asking.`;

test('AC2: a client is told what a task is made with, and that a title and a project are enough', async () => {
  assert.deepEqual(await told('create_task'), [
    `Makes a milestone, a task or a sub-task in a project that keeps its tasks in Vikha, and answers with it and the key it was given. Only title and project are needed. Without type it is a task, or a sub-task when parent is a task; without status it is to be started. A milestone takes the right to change the plan, any other task the right to change tasks. ${ASK_SHORT} A milestone alone keeps owner, and never parent or ai; a sub-task alone estimate and remaining, in hours, the estimate fixed once its work starts; a task alone priority, labels, criteria, repo, components and agents; a blocked one blockedNote.`,
    {
      ...makeFieldWords(),
      id: 'An id of this one making, a UUID: asked again with it, the task is made once',
      answer:
        'short: its key, title, status and parent, and in linked the links made, alone; whole: the task with all that is kept of it',
    },
    ['title', 'project'],
  ]);
});

test('AC3, AC5: a client is told a change names only its fields and nothing is deleted', async () => {
  assert.deepEqual(await told('change_task'), [
    `Changes the fields named of a task kept in Vikha and leaves the others as they are; null empties a field. Each change is a line of its history: from what, to what, by whom, when and why. Nothing is deleted: a task no longer needed goes to a status that means canceled. A milestone sent to another project takes the tasks under it along. A task of a tracker is not changed here. ${ASK_SHORT} Vikha counts the days its work began and closed; began and closed say the true ones of work done before it was written here. A milestone alone keeps owner, and never parent or ai; a sub-task alone estimate and remaining, in hours, the estimate fixed once its work starts; a task alone priority, labels, criteria, repo, components and agents; a blocked one blockedNote.`,
    {
      task: KEY,
      ...makeFieldWords(),
      ...makeDayWords(),
      answer:
        'short: its key, title and status, in changed what each field that changed is now, a description or criteria only as changed, in byVikha those Vikha changed by itself, and in linked the links made and those gone; whole: the task with all that is kept of it',
    },
    ['task'],
  ]);
});

test('AC4: a client is told how a task is commented on and read whole', async () => {
  assert.deepEqual(
    [await told('comment_task'), await told('read_task')],
    [
      [
        `Adds a comment to a task kept in Vikha, or an answer to one of its comments. A comment is never changed or removed later. ${ASK_SHORT}`,
        {
          task: KEY,
          text: undefined,
          to: 'The id of the comment of the task it answers (read_task); with none, or one the task does not have, it starts a thread',
          answer:
            'short: the key and the title of the task, the id and the time of the comment, and in to the first comment of the thread it answers in, null when it starts one; whole: the task with all that is kept of it',
        },
        ['task', 'text'],
      ],
      [
        'One task with all that is kept of it: its description, its acceptance criteria, its comments and its history, who changed what, when and why; began is the day its work began, null while it has not begun, or no day of it is known. links are its links to other tasks, each in words from its side; holds: it still makes the one that waits wait. A task of a tracker is told as far as Vikha reads it. type and status are the chart’s words; kind and state are the ids of the workspace’s own (read_statuses_and_types).',
        {
          task: KEY,
          parts:
            'Only these parts beside the task’s own fields, leftOut counting the entries of the others; none named: all',
        },
        ['task'],
      ],
    ],
  );
});

test('the short answer is said to come without asking from a day of the calendar', () => {
  assert.equal(z.iso.date().parse(SHORT_FROM), SHORT_FROM);
});

test('AC2: a client that reads the plan is told which tool gives a task whole', async () => {
  const words = 'Descriptions and comments are left out: read_task gives one task whole.';
  assert.equal(JSON.stringify(await told('read_plan')).split(words).length, 2);
});

test('AC4: a client that reads the plan is told that no day of beginning may mean one nobody knows', async () => {
  const words = 'began the day its work began, null while it has not begun, or no day of it is known';
  assert.equal(JSON.stringify(await told('read_plan')).split(words).length, 2);
});

test('AC6: a key and a project of no letter or too many are not taken, one of the most letters is', async () => {
  const call = callerOf(await tasking());
  const read = async (task: string) => (await call('read_task', { task }))[1];
  const made = async (project: string) => (await call('create_task', { title: 'Cart', project, ...AGREED }))[1];
  const answers = [await read(' '), await read('K'.repeat(65)), await made(''), await made('P'.repeat(201))];
  assert.deepEqual(
    answers.map((answer) => String(answer).startsWith('No ')),
    [false, false, false, false],
  );
  assert.equal(
    await read(` ${'K'.repeat(64)} `),
    `No task or project «${'K'.repeat(64)}» among those that may be seen`,
  );
  assert.match(String(await made('P'.repeat(200))), /^No project, or more than one, is called «P{200}»/u);
});
