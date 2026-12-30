// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * «Data and backups» in Settings (#260), drawn by the vendored design: offered to the copy's owner alone, beside the
 * version's props, and a window closed without choosing said in the viewer's language.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Lang } from '../../../../design-system/index.d.ts';
import type { BackupSource } from '../../../src/application/backup.ts';
import { setupOf } from '../../../src/application/setupParts.ts';
import { openBackup } from '../../../src/presentation/backup.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { versionProps } from '../../../src/presentation/versionProps.ts';
import { workspaceSetupProps } from '../../../src/presentation/workspaceSetup.ts';
import { backupSource, MemoryPlaces } from '../../backingUp.ts';
import { makeDrawnWindow, openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { plan, reporter, serverUpdates } from '../../fixtures.ts';
import { makeWorkspaceView } from '../../settingUp.ts';

const design = await openDesignSystem();

/** The page as it was built, and what the server runs, with what its owner may do about it. */
const PAGE = { version: '0.8.0', build: '', builtAt: '' };
const RUNNING = serverUpdates();
const VERSIONS = {
  shown: () => RUNNING,
  actions: { onUpdate: () => undefined, onCheck: () => Promise.resolve(), onChannel: () => Promise.resolve() },
};

/** Whom the part is for, and where its data comes from. */
interface Opening {
  readonly isOwner?: boolean;
  readonly lang?: Lang;
  readonly source?: BackupSource;
}

/** The part for the copy's owner or for another, who reads in this language, with the person's places. */
function opening({ isOwner = true, lang = 'en', source = backupSource() }: Opening = {}) {
  const places = new MemoryPlaces();
  const words = { GanttI18n: window.Vikha.GanttI18n, GanttSettings: { ...window.Vikha.GanttSettings } };
  words.GanttSettings.load = () => ({ ...window.Vikha.GanttSettings.load(), lang });
  const clock = (): Date => new Date('2026-12-30T08:31:00Z');
  return { places, part: openBackup({ ...{ source, places, words }, clock, reporter: reporter() }, isOwner) };
}

/** The buttons of «Data and backups» for whoever is handed this part. */
async function buttonsFor(isOwner: boolean): Promise<string[]> {
  const { window: at, buttons } = makeDrawnWindow(design, 'portfolio?setup=workspace:data');
  const workspace = workspaceSetupProps(setupOf(makeWorkspaceView(), null), () => Promise.reject(new Error('unused')));
  const { part } = opening({ isOwner });
  await part.opened;
  const deps = {
    ...{ ...makePageDeps(at), workspace: () => workspace },
    versionProps: () => part.beside(VERSIONS, PAGE),
  };
  mountPage(deps)({ plan: plan(), strip: '', state: 'ready' }, {});
  return buttons();
}

/** Why nothing was saved, as one who reads in this language and closed the browser's window is told. */
async function closedIn(lang: Lang): Promise<string> {
  const { part, places } = opening({ lang });
  places.named = null;
  await part.opened;
  const saving = part
    .beside(VERSIONS, PAGE)
    .onBackup?.()
    .then(() => 'saved');
  return (await saving?.catch((error: unknown) => (error instanceof Error ? error.message : 'odd'))) ?? 'not offered';
}

void test('Settings offer to save the data to the copy’s owner, and to nobody else', async () => {
  const [theirs, others] = [await buttonsFor(true), await buttonsFor(false)];
  assert.deepEqual([theirs.includes('Save backup'), others.includes('Save backup')], [true, false]);
});

void test('the last saving is told beside the version, whose updates are its owner’s to install', async () => {
  const { part } = opening();
  await part.opened;
  const { backupAt, onBackup, ...version } = part.beside(VERSIONS, PAGE);
  const theirs = versionProps(RUNNING, PAGE, VERSIONS.actions);
  assert.deepEqual([backupAt, version], ['2026-12-29T21:05:00Z', theirs]);
  assert.equal((await onBackup?.())?.file, 'my copy.dump');
});

void test('one who does not own the copy is shown the version alone, and the server is not even asked', async () => {
  const asked: string[] = [];
  const last: BackupSource['last'] = () => {
    asked.push('last');
    return backupSource().last();
  };
  const { part } = opening({ isOwner: false, source: { ...backupSource(), last } });
  await part.opened;
  assert.deepEqual([part.beside(VERSIONS, PAGE), asked], [versionProps(RUNNING, PAGE, null), []]);
});

void test('a window closed without choosing is said in the viewer’s language', async () => {
  const ukrainian = window.Vikha.GanttI18n.make('uk').t('src.state.cancelled');
  assert.deepEqual([await closedIn('en'), await closedIn('uk')], ['Cancelled', ukrainian]);
  assert.notEqual(ukrainian, 'Cancelled');
});
