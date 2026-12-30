// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The person's places for files, as a browser gives them: its window «where to save» where there is one, else a
 * download; and that a file which did not come leaves nothing behind.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserFiles } from '../../../src/presentation/browserFiles.ts';
import { streamOf } from '../../backingUp.ts';

/** What was done with a browser: each step in its order, and what waits for its time. */
interface Seen {
  readonly steps: string[];
  readonly later: [call: () => void, ms: number][];
}

/** A browser with no window of its own for saving; its page's link pressed and the addresses let go are its steps. */
function plainBrowser({ steps, later }: Seen): Parameters<typeof browserFiles>[0] {
  const link = {
    ...{ href: '/', download: '' },
    click() {
      steps.push(`press ${this.href} as ${this.download}`);
    },
  };
  const URL = {
    createObjectURL: (file: Blob) => `blob:${String(file.size)}`,
    revokeObjectURL: (url: string) => void steps.push(`forget ${url}`),
  };
  return {
    document: { links: { namedItem: (id) => (id === 'download' ? link : null) } },
    URL,
    setTimeout: (call, ms) => later.push([call, ms]),
  };
}

/** A file on the person's disk, holding this. */
class DiskFile {
  readonly name = 'my copy.dump';
  text: string;
  isThere = true;

  /** The file with this in it. */
  constructor(text = '') {
    this.text = text;
  }

  /** The file as it is now. */
  getFile(): Promise<{ size: number }> {
    return Promise.resolve({ size: this.text.length });
  }

  /** What is written takes the file's place once it is closed. */
  createWritable(): Promise<WritableStream<Uint8Array>> {
    let written = '';
    const write = (piece: Uint8Array): void => {
      written += new TextDecoder().decode(piece);
    };
    const close = (): void => {
      this.text = written;
    };
    return Promise.resolve(new WritableStream<Uint8Array>({ write, close }));
  }

  /** The file is gone. */
  remove(): Promise<void> {
    this.isThere = false;
    return Promise.resolve();
  }
}

/** The places of a browser whose window gives this file, or fails so; the names it was opened with. */
function choosing(gives: DiskFile | Error, seen: Seen = { steps: [], later: [] }) {
  const offered: string[] = [];
  const showSaveFilePicker = ({ suggestedName }: { suggestedName: string }): Promise<DiskFile> => {
    offered.push(suggestedName);
    return gives instanceof Error ? Promise.reject(gives) : Promise.resolve(gives);
  };
  return { offered, places: browserFiles({ ...plainBrowser(seen), showSaveFilePicker }) };
}

/** A content that breaks after its first piece. */
function broken(): ReadableStream<Uint8Array> {
  const fail = new TransformStream<Uint8Array, Uint8Array>({
    flush: () => {
      throw new Error('cut short');
    },
  });
  return streamOf().pipeThrough(fail);
}

void test('the browser’s window opens with the name offered, and the file goes where the person chose', async () => {
  const file = new DiskFile();
  const { offered, places } = choosing(file);
  const place = await places.choose('vikha.dump');
  await place?.save(streamOf());
  assert.deepEqual([offered, place?.file, file.text], [['vikha.dump'], 'my copy.dump', 'invented data']);
});

void test('a window closed without choosing gives no place; any other failure of it is the rejection', async () => {
  const closed = new DOMException('The user aborted a request.', 'AbortError');
  const refused = new DOMException('Must be handling a user gesture', 'SecurityError');
  assert.equal(await choosing(closed).places.choose('vikha.dump'), null);
  await assert.rejects(choosing(refused).places.choose('vikha.dump'), refused);
});

void test('a file cut short changes nothing in the chosen one, and the empty one is taken away', async () => {
  const file = new DiskFile();
  const place = await choosing(file).places.choose('vikha.dump');
  await assert.rejects(place?.save(broken()) ?? Promise.resolve(), /^Error: cut short$/u);
  assert.deepEqual([file.text, file.isThere], ['', true]);
  await place?.leave();
  assert.equal(file.isThere, false);
});

void test('a chosen file that holds something is never taken away', async () => {
  const file = new DiskFile('yesterday');
  await (await choosing(file).places.choose('vikha.dump'))?.leave();
  assert.deepEqual([file.text, file.isThere], ['yesterday', true]);
});

void test('a browser that cannot take a file away leaves it empty', async () => {
  const file = new DiskFile();
  const older = { name: file.name, getFile: () => file.getFile(), createWritable: () => file.createWritable() };
  const showSaveFilePicker = (): Promise<typeof older> => Promise.resolve(older);
  const places = browserFiles({ ...plainBrowser({ steps: [], later: [] }), showSaveFilePicker });
  const place = await places.choose('vikha.dump');
  await place?.leave();
  assert.deepEqual([place?.file, file.isThere, file.text], ['my copy.dump', true, '']);
});

void test('a browser with no such window downloads the file under the name offered, then lets it go', async () => {
  const seen: Seen = { steps: [], later: [] };
  const place = await browserFiles(plainBrowser(seen)).choose('vikha.dump');
  await place?.save(streamOf());
  const [pressed, waits] = [[...seen.steps], seen.later.map(([, ms]) => ms)];
  for (const [call] of seen.later) call();
  assert.deepEqual([place?.file, pressed, waits], ['vikha.dump', ['press blob:13 as vikha.dump'], [60_000]]);
  assert.deepEqual(seen.steps, ['press blob:13 as vikha.dump', 'forget blob:13']);
});

void test('a download cut short presses nothing, and there is nothing to take away', async () => {
  const seen: Seen = { steps: [], later: [] };
  const place = await browserFiles(plainBrowser(seen)).choose('vikha.dump');
  await assert.rejects(place?.save(broken()) ?? Promise.resolve(), /^Error: cut short$/u);
  await place?.leave();
  assert.deepEqual(seen, { steps: [], later: [] });
});

void test('a page without that link says so before anything is asked of the server', async () => {
  const page = { ...plainBrowser({ steps: [], later: [] }), document: { links: { namedItem: () => null } } };
  await assert.rejects(
    browserFiles(page).choose('vikha.dump'),
    /^Error: This page has no link to download a file by$/u,
  );
});
