// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The folders beside the workspaces: each one's task copy, removed whole when it goes, an older copy's moved in. */
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { WorkspaceFolders } from '../../src/infrastructure/workspaceFolders.ts';
import { folder } from '../serving.ts';

/** A task copy with one item in this folder. */
function plantTasks(tasks: string, item: string): void {
  mkdirSync(join(tasks, 'items'), { recursive: true });
  writeFileSync(join(tasks, 'items', 'AC-1.json'), item);
  writeFileSync(join(tasks, 'state.json'), '{}');
}

test("a workspace's task copy is removed whole, another's stays, and removing one that is not there is no error", async () => {
  const root = join(folder(), 'jira');
  const folders = new WorkspaceFolders(root);
  plantTasks(folders.tasksOf('acme'), '{"acme":1}');
  plantTasks(folders.tasksOf('quillbrook'), '{"quillbrook":1}');
  await folders.dropTasks('acme');
  await folders.dropTasks('acme');
  assert.deepEqual(
    [existsSync(folders.tasksOf('acme')), readFileSync(join(root, 'quillbrook', 'items', 'AC-1.json'), 'utf8')],
    [false, '{"quillbrook":1}'],
  );
});

test("each workspace's task copy is a folder of its own, and an empty copy's is none of theirs", () => {
  const root = join(folder(), 'jira');
  const folders = new WorkspaceFolders(root);
  assert.deepEqual(
    [folders.tasksOf('acme'), folders.tasksOf('quillbrook'), folders.tasksOf(null)],
    [join(root, 'acme'), join(root, 'quillbrook'), join(root, 'none')],
  );
});

test("the turns over a workspace's folder are one for whoever asks, and new once its task copy is removed", async () => {
  const folders = new WorkspaceFolders(join(folder(), 'jira'));
  const acme = folders.lineOf('acme');
  const again = folders.lineOf('acme');
  const other = folders.lineOf('quillbrook');
  await folders.dropTasks('acme');
  assert.deepEqual([again === acme, other === acme, folders.lineOf('acme') === acme], [true, false, false]);
});

test("the task copy an older copy kept at the root moves into its first workspace's folder, once", () => {
  const root = join(folder(), 'jira');
  plantTasks(root, '{"old":1}');
  const folders = new WorkspaceFolders(root);
  folders.moveOldTasks('acme');
  folders.moveOldTasks('acme');
  assert.deepEqual(
    [
      readFileSync(join(root, 'acme', 'items', 'AC-1.json'), 'utf8'),
      existsSync(join(root, 'acme', 'state.json')),
      existsSync(join(root, 'items')),
      existsSync(join(root, 'state.json')),
    ],
    ['{"old":1}', true, false, false],
  );
});

test('nothing moves when the root holds no older task copy, and what the workspace holds is never overwritten', () => {
  const root = join(folder(), 'jira');
  const folders = new WorkspaceFolders(root);
  folders.moveOldTasks('acme');
  const isMade = existsSync(folders.tasksOf('acme'));
  plantTasks(folders.tasksOf('acme'), '{"acme":1}');
  plantTasks(root, '{"old":1}');
  folders.moveOldTasks('acme');
  assert.deepEqual(
    [isMade, readFileSync(join(root, 'acme', 'items', 'AC-1.json'), 'utf8'), existsSync(join(root, 'items'))],
    [true, '{"acme":1}', true],
  );
});

test('a move cut off after the folder was made, or after the items went, is finished on the next start', () => {
  const [cutEarly, cutLate] = [join(folder(), 'jira'), join(folder(), 'jira')];
  plantTasks(cutEarly, '{"early":1}');
  mkdirSync(join(cutEarly, 'acme'));
  plantTasks(cutLate, '{"late":1}');
  mkdirSync(join(cutLate, 'acme'));
  renameSync(join(cutLate, 'items'), join(cutLate, 'acme', 'items'));
  new WorkspaceFolders(cutEarly).moveOldTasks('acme');
  new WorkspaceFolders(cutLate).moveOldTasks('acme');
  assert.deepEqual(
    [cutEarly, cutLate].map((root) => [
      readFileSync(join(root, 'acme', 'items', 'AC-1.json'), 'utf8'),
      existsSync(join(root, 'acme', 'state.json')),
      readdirSync(root),
    ]),
    [
      ['{"early":1}', true, ['acme']],
      ['{"late":1}', true, ['acme']],
    ],
  );
});

test('a move that fails for another reason than the file being gone says so, and moves nothing', () => {
  const root = join(folder(), 'jira');
  plantTasks(root, '{"old":1}');
  mkdirSync(join(root, 'acme'), { mode: 0o500 });
  try {
    assert.throws(() => {
      new WorkspaceFolders(root).moveOldTasks('acme');
    }, /EACCES/u);
  } finally {
    chmodSync(join(root, 'acme'), 0o700);
  }
  assert.deepEqual(readdirSync(root).sort(), ['acme', 'items', 'state.json']);
});
