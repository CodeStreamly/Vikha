// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's key and what it seals: a key made on the first start and read on every next one, readable by its
 * owner only; a sealed text opened only with the same key and refused once changed.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'vitest';
import { sealerOf } from '../../src/environment.ts';
import { copyKey, keyAt, Sealer } from '../../src/infrastructure/sealing.ts';
import { makeKey } from '../workspaces.ts';

/** A key file's path in a fresh folder. */
function freshKeyFile(): string {
  return join(mkdtempSync(join(tmpdir(), 'vikha-key-')), 'workspace.key');
}

/** Whether an error is the sealer's own refusal to open, the cipher's error its cause. */
function isUnopened(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message === 'the sealed text was changed, or sealed with another key' &&
    error.cause instanceof Error
  );
}

test('a sealed text opens with the same key, and does not read as the text', () => {
  const sealer = new Sealer(makeKey());
  const sealed = sealer.seal('token-1');
  assert.deepEqual([sealer.open(sealed), sealed.includes('token-1')], ['token-1', false]);
});

test('the mark of a name never passes for the mark of a sign-in’s state, nor the other way, whatever either holds', () => {
  const sealer = new Sealer(makeKey());
  const [name, state] = ['vikha name sign-in\u0000dana', 'vikha sign-in return\u0000dana'];
  assert.deepEqual(
    [
      sealer.isReturnMark('dana', sealer.markReturn('dana')),
      sealer.isReturnMark('dana', sealer.mark('dana')),
      sealer.isReturnMark(name, sealer.mark('dana')),
      sealer.mark(state) === sealer.markReturn('dana'),
    ],
    [true, false, false, false],
  );
});

test('the same text sealed twice reads differently', () => {
  const sealer = new Sealer(makeKey());
  assert.notEqual(sealer.seal('token-1'), sealer.seal('token-1'));
});

test("another key cannot open it, and the refusal is the sealer's own with the cipher's as its cause", () => {
  const sealed = new Sealer(makeKey(1)).seal('token-1');
  assert.throws(() => new Sealer(makeKey(2)).open(sealed), isUnopened);
});

test('a sealed text changed by one letter is refused', () => {
  const sealer = new Sealer(makeKey());
  const [iv, tag, text] = sealer.seal('token-1').split('.');
  const changed = `${iv ?? ''}.${tag ?? ''}.${(text ?? '').startsWith('A') ? 'B' : 'A'}${(text ?? '').slice(1)}`;
  assert.throws(() => sealer.open(changed), isUnopened);
});

test('a sealed text not in three parts is refused', () => {
  const sealer = new Sealer(makeKey());
  const four = `${sealer.seal('token-1')}.more`;
  assert.throws(() => sealer.open('just-text'), /not a sealed text/);
  assert.throws(() => sealer.open(four), /not a sealed text/);
});

test('a key of the wrong length is refused', () => {
  assert.throws(() => new Sealer(Buffer.alloc(16)), /a key is 32 bytes, not 16/);
});

test('the first start makes the key, readable by its owner only, and the next start reads the same key', () => {
  const file = freshKeyFile();
  const first = keyAt(file);
  assert.deepEqual([first.length, statSync(file).mode & 0o777, keyAt(file).equals(first)], [32, 0o600, true]);
});

test('the folder made for the key is open to its owner only', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'vikha-key-')), 'secrets', 'workspace.key');
  keyAt(file);
  assert.deepEqual([statSync(dirname(file)).mode & 0o777, statSync(file).mode & 0o777], [0o700, 0o600]);
});

test('a key file that holds no 32-byte key stops the start', () => {
  const file = freshKeyFile();
  writeFileSync(file, 'short');
  assert.throws(() => keyAt(file), /holds no 32-byte key/);
  assert.equal(readFileSync(file, 'utf8'), 'short');
});

test('a key file written by hand with a line break at its end reads as its key', () => {
  const file = freshKeyFile();
  writeFileSync(file, `${makeKey().toString('base64')}\n`);
  assert.equal(keyAt(file).equals(makeKey()), true);
});

test('a key given from outside is the copy’s key, and no file is read or made', () => {
  const file = freshKeyFile();
  const given = makeKey().toString('base64');
  assert.deepEqual([copyKey({ given, file }).equals(makeKey()), existsSync(file)], [true, false]);
});

test('with no key given the copy keeps one of its own in its file', () => {
  const file = freshKeyFile();
  assert.equal(copyKey({ given: '', file }).equals(keyAt(file)), true);
});

test('a copy given its key by the environment opens what that key sealed, and makes no key file', () => {
  const folder = dirname(freshKeyFile());
  const env = { VIKHA_KEY: makeKey().toString('base64'), CACHE_DIR: folder };
  const opened = sealerOf(env).open(new Sealer(makeKey()).seal('token-1'));
  assert.deepEqual([opened, existsSync(join(folder, 'workspace.key'))], ['token-1', false]);
});

test('a key given that is no 32-byte key stops the start, and is not repeated', () => {
  assert.throws(() => copyKey({ given: 'short', file: freshKeyFile() }), {
    name: 'RangeError',
    message: 'VIKHA_KEY holds no 32-byte key',
  });
});

test('a copy that keeps no key file stops when none is given, rather than make one that opens nothing kept', () => {
  assert.throws(() => copyKey({ given: '', file: 'none' }), {
    message:
      'VIKHA_KEY is not set, and this copy keeps no key file (VIKHA_KEY_FILE is none): set the key it was made with',
  });
});

test('a key path that is a folder stops the start, and no key is made', () => {
  const file = freshKeyFile();
  mkdirSync(file);
  assert.throws(() => keyAt(file), { code: 'EISDIR' });
});

test('a key path that links elsewhere is never written through', () => {
  const file = freshKeyFile();
  const target = join(mkdtempSync(join(tmpdir(), 'vikha-elsewhere-')), 'taken.key');
  symlinkSync(target, file);
  assert.throws(() => keyAt(file), { code: 'EEXIST' });
  assert.equal(existsSync(target), false);
});
