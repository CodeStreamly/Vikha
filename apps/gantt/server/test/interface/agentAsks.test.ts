// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tools a person confirms, called by the SDK's own client over MCP 2026-07-28: an update starts only on the
 * person's yes; the workspace is never deleted by an agent, which only opens or gives the page where its owner does it.
 *
 * @remarks
 * Each question and its answer is one line in the server's log.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import type { ElicitResult } from '@modelcontextprotocol/client';
import { SignInService } from '../../src/application/signIn.ts';
import { UpdateService } from '../../src/application/updates.ts';
import { app, tool } from '../agent.ts';
import { CountingSecrets } from '../access.ts';
import { askingClient, called, type AskingClient, type Modes } from '../asking.ts';
import { openKeptCopy, type MemoryCopy } from '../copying.ts';
import { logged } from '../logging.ts';
import { MemoryIdentities } from '../signingIn.ts';
import { buttonOf, FakeReleases, FakeUpdater, RUNNING } from '../updating.ts';

/** The tool's text, whether it is an error, and what the server's log says the person was asked and answered. */
type Heard = [string, boolean, Record<string, unknown>[]];

/** Call the tool, keeping the log lines that note a question to the person. */
async function heard(asking: AskingClient, name: string, args: object = {}): Promise<Heard> {
  const [[text, isError], lines] = await logged(() => called(asking, name, args));
  return [
    text,
    isError,
    lines
      .filter((line) => 'tool' in line)
      .map((line) => Object.fromEntries(Object.entries(line).filter(([key]) => key !== 'time'))),
  ];
}

/** The log line of a question to the person about this tool, with what came of it. */
function noted(tool: string, outcome: string): Record<string, unknown> {
  return { level: 'info', message: 'An agent asked a person to confirm', tool, outcome };
}

/** A copy whose updater starts what it is asked, and a client that asks its person this way and hears this. */
async function updating(modes: Modes, answer: ElicitResult): Promise<[AskingClient, FakeUpdater]> {
  const updater = new FakeUpdater();
  const updates = new UpdateService(RUNNING, new FakeReleases(), buttonOf(updater));
  return [await askingClient(await app(undefined, { updates }), modes, answer), updater];
}

/** A kept copy with sign-in set up (unless told not), and a client that asks its person this way and hears this. */
async function deleting(modes: Modes, answer: ElicitResult, isSignInSet = true): Promise<[AskingClient, MemoryCopy]> {
  const memory = await openKeptCopy();
  const signIn = isSignInSet ? new SignInService(new MemoryIdentities(), new CountingSecrets(), memory.door) : null;
  return [await askingClient(await app(undefined, { workspace: memory.copy, signIn }), modes, answer), memory];
}

/** A form client's answers that are not a yes, and how the log notes each, cut to 200 characters. */
const NOT_YES: readonly [string, ElicitResult, string][] = [
  ['declines', { action: 'decline' }, 'not confirmed: {"kind":"elicit","action":"decline"}'],
  ['cancels', { action: 'cancel' }, 'not confirmed: {"kind":"elicit","action":"cancel"}'],
  [
    'accepts with no',
    { action: 'accept', content: { confirm: false } },
    'not confirmed: {"kind":"elicit","action":"accept","content":{"confirm":false}}',
  ],
];

/** The answer to a client that cannot ask its person. */
const CANNOT_ASK =
  "This client cannot ask its person to confirm: nothing changed. The update starts in the copy's Settings.";

/** What the agent reads once the delete page was offered or given. */
const GIVEN =
  `Nothing was deleted here. The owner deletes the workspace "Acme" on the copy's page by typing its name: ` +
  'http://127.0.0.1/workspace/delete?workspace=workspace-1';

test('an update starts once the person says yes in the form the client shows', async () => {
  const [asking, updater] = await updating({ form: {} }, { action: 'accept', content: { confirm: true } });
  const [text, isError, lines] = await heard(asking, 'start_update', { version: '1.5.0' });
  assert.deepEqual(
    [isError, z.object({ target: z.string() }).parse(JSON.parse(text)).target, updater.started, lines],
    [false, '1.5.0', ['1.5.0'], [noted('start_update', 'confirmed')]],
  );
  assert.deepEqual(asking.asked, [
    {
      mode: 'form',
      message:
        'Update Vikha to 1.5.0? The copy dumps its database first, restarts on the new version and goes back to ' +
        'the old one if the new one does not start.',
      requestedSchema: {
        type: 'object',
        properties: { confirm: { type: 'boolean', title: 'Update to 1.5.0', default: false } },
        required: ['confirm'],
      },
    },
  ]);
});

test('a client that asks both in forms and by links is asked the update in a form', async () => {
  const [asking, updater] = await updating({ form: {}, url: {} }, { action: 'accept', content: { confirm: true } });
  await called(asking, 'start_update', { version: '1.5.0' });
  assert.deepEqual([asking.asked.map((q) => q.mode), updater.started], [['form'], ['1.5.0']]);
});

for (const [how, answer, outcome] of NOT_YES) {
  test(`an update the person ${how} is not started, and the agent reads that nothing changed`, async () => {
    const [asking, updater] = await updating({ form: {} }, answer);
    const answered = await heard(asking, 'start_update', { version: '1.5.0' });
    assert.deepEqual(
      [answered, updater.started, asking.asked.length],
      [
        ['The person did not confirm the update to 1.5.0: nothing changed.', false, [noted('start_update', outcome)]],
        [],
        1,
      ],
    );
  });
}

test('a long answer that is not a yes is noted cut to its first 200 characters', async () => {
  const content = { confirm: false, note: 'n'.repeat(300) };
  const [asking] = await updating({ form: {} }, { action: 'accept', content });
  const [, , lines] = await heard(asking, 'start_update', { version: '1.5.0' });
  const said = JSON.stringify({ kind: 'elicit', action: 'accept', content }).slice(0, 200);
  assert.deepEqual(lines, [noted('start_update', `not confirmed: ${said}`)]);
});

for (const version of ['1.5', 'v1.5.0', '1.5.0-rc.1', '1.5.0 ', '1.x.0', '']) {
  test(`an update to "${version}", no version of three numbers, is refused before the person is asked`, async () => {
    const [asking, updater] = await updating({ form: {} }, { action: 'accept', content: { confirm: true } });
    const [, isError] = await called(asking, 'start_update', { version });
    assert.deepEqual([isError, asking.asked, updater.started], [true, [], []]);
  });
}

test('an update to a version of longer numbers is asked by its whole name', async () => {
  const [asking] = await updating({ form: {} }, { action: 'decline' });
  const [text] = await called(asking, 'start_update', { version: '10.20.30' });
  assert.equal(text, 'The person did not confirm the update to 10.20.30: nothing changed.');
});

test('a client that cannot ask its person is told where the update starts, and nothing starts', async () => {
  const [asking, updater] = await updating(null, { action: 'accept' });
  const answered = await heard(asking, 'start_update', { version: '1.5.0' });
  assert.deepEqual(
    [answered, updater.started],
    [[CANNOT_ASK, false, [noted('start_update', 'not asked: the client cannot ask its person')]], []],
  );
});

test('a 2025-era client, served one request at a time, is never asked and starts nothing', async () => {
  const updater = new FakeUpdater();
  const updates = new UpdateService(RUNNING, new FakeReleases(), buttonOf(updater));
  const text = await tool(await app(undefined, { updates }), 'start_update', { version: '1.5.0' });
  assert.deepEqual([text, updater.started], [CANNOT_ASK, []]);
});

test('a client that only opens links cannot confirm an update in a form, and nothing starts', async () => {
  const [asking, updater] = await updating({ url: {} }, { action: 'accept' });
  const [text] = await called(asking, 'start_update', { version: '1.5.0' });
  assert.deepEqual([text, updater.started, asking.asked], [CANNOT_ASK, [], []]);
});

test("a client that opens links opens the copy's delete page for its person, and nothing is deleted", async () => {
  const [asking, memory] = await deleting({ url: {} }, { action: 'accept' });
  const answered = await heard(asking, 'delete_workspace');
  assert.deepEqual(
    [asking.asked, answered, memory.copy.isEmpty(), memory.store.wipes],
    [
      [
        {
          mode: 'url',
          message: `Delete the workspace "Acme" for good? Its owner confirms it on the copy's page by typing its name.`,
          url: 'http://127.0.0.1/workspace/delete?workspace=workspace-1',
        },
      ],
      [GIVEN, false, [noted('delete_workspace', 'the page was offered')]],
      false,
      0,
    ],
  );
});

test('a person who declines opening the delete page leaves the workspace as it was', async () => {
  const [asking, memory] = await deleting({ form: {}, url: {} }, { action: 'decline' });
  const [text] = await called(asking, 'delete_workspace');
  assert.deepEqual([asking.asked.length, text, memory.copy.isEmpty()], [1, GIVEN, false]);
});

for (const [kind, modes] of [
  ['asks only in forms', { form: {} }],
  ['cannot ask its person', null],
] as const) {
  test(`a client that ${kind} is given the delete page as a link, and is asked nothing`, async () => {
    const [asking, memory] = await deleting(modes, { action: 'accept', content: { confirm: true } });
    const answered = await heard(asking, 'delete_workspace', { name: 'Acme' });
    assert.deepEqual(
      [asking.asked, answered, memory.copy.isEmpty()],
      [[], [GIVEN, false, [noted('delete_workspace', 'the link was given')]], false],
    );
  });
}

test('a copy without sign-in opens the same delete page for its owner entered by name, and nothing is deleted', async () => {
  const [asking, memory] = await deleting({ url: {} }, { action: 'accept' }, false);
  const answered = await heard(asking, 'delete_workspace');
  assert.deepEqual(
    [asking.asked.length, answered, memory.copy.isEmpty()],
    [1, [GIVEN, false, [noted('delete_workspace', 'the page was offered')]], false],
  );
});

test('each tool says what it does: it asks the person, and deletes nothing itself', async () => {
  const [asking] = await updating({ form: {} }, { action: 'decline' });
  const { tools } = await asking.client.listTools();
  const described = Object.fromEntries(tools.map((listed) => [listed.name, listed.description]));
  assert.deepEqual(
    [described['start_update'], described['delete_workspace']],
    [
      'Asks the person to confirm, then starts the update Settings starts: the copy restarts on the version, its ' +
        'database dumped first. Nothing changes unless the person says yes.',
      'Deletes nothing itself: gives the page where the owner, signed in, deletes the workspace with its plan, ' +
        'money, people, settings and connections for good by typing its name, and opens it for the person when the ' +
        'client can. No other workspace is touched; after the last one the copy is empty, and the next person to ' +
        'sign in makes a workspace.',
    ],
  );
});
