// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's key and the tokens it seals: AES in GCM mode with a 256-bit key, from Node's crypto, the key in a file
 * of its own.
 *
 * @remarks
 * The key is made on the first start (32 random bytes, base64, the file readable by its owner only) and read on
 * every next one, or given from outside where no disk lasts; it never enters the database, so a dump of the database
 * holds the tokens sealed. A sealed text
 * is `iv.tag.text`, each base64url: a fresh 12-byte iv per seal, the 16-byte tag that refuses any change. A name a
 * browser keeps, and the state of a sign-in, are marked with an HMAC-SHA256 under the same key, each input labelled so
 * it never equals another use of the key: a copy installed anew makes a new key, so its marks differ.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ReturnMarks } from '../application/ports.ts';
import type { NameMarks } from '../application/signInPorts.ts';
import { isSameMark } from '../common/sameMark.ts';
import { isMissing } from './files.ts';

/** The cipher. */
const CIPHER = 'aes-256-gcm';

/** A key's length in bytes. */
const KEY_BYTES = 32;

/** An iv's length in bytes, as GCM wants it. */
const IV_BYTES = 12;

/** What a seal that does not open says: the cipher's own words change with its OpenSSL. */
const UNOPENED = 'the sealed text was changed, or sealed with another key';

/** The label put before a name the copy marks. */
const NAME_LABEL = 'vikha name sign-in\u0000';

/** The label put before what the state of a sign-in holds. */
const RETURN_LABEL = 'vikha sign-in return\u0000';

/** Seals and opens texts with one key, and marks the names a browser keeps and the states of sign-ins. */
export class Sealer implements NameMarks, ReturnMarks {
  readonly #key: Buffer;

  /** Seal with this key; a RangeError unless it is 32 bytes. */
  constructor(key: Buffer) {
    if (key.length !== KEY_BYTES)
      throw new RangeError(`a key is ${String(KEY_BYTES)} bytes, not ${String(key.length)}`);
    this.#key = key;
  }

  /** The text sealed, `iv.tag.text`. */
  seal(text: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(CIPHER, this.#key, iv);
    const sealed = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), sealed].map((part) => part.toString('base64url')).join('.');
  }

  /** The copy's mark of a name a browser keeps, base64url. */
  mark(name: string): string {
    return this.#marked(NAME_LABEL + name);
  }

  /** The copy's mark of what the state of a sign-in holds, base64url. */
  markReturn(text: string): string {
    return this.#marked(RETURN_LABEL + text);
  }

  /** Whether this is the copy's mark of what the state of a sign-in holds. */
  isReturnMark(text: string, mark: string): boolean {
    return isSameMark(mark, this.markReturn(text));
  }

  /** The HMAC-SHA256 of a labelled text under the key, base64url. */
  #marked(labelled: string): string {
    return createHmac('sha256', this.#key).update(labelled).digest('base64url');
  }

  /**
   * The text a seal holds.
   *
   * @throws a SyntaxError when it is not `iv.tag.text`; an Error, its cause the cipher's own, when another key sealed
   * it or it was changed.
   */
  open(sealed: string): string {
    const [iv, tag, text, ...rest] = sealed.split('.');
    if (iv === undefined || tag === undefined || text === undefined || rest.length > 0) {
      throw new SyntaxError('not a sealed text');
    }
    const decipher = createDecipheriv(CIPHER, this.#key, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    try {
      return Buffer.concat([decipher.update(Buffer.from(text, 'base64url')), decipher.final()]).toString('utf8');
    } catch (error: unknown) {
      throw new Error(UNOPENED, { cause: error });
    }
  }
}

/** What the place of the key's file says where no disk lasts: the key is given, and never made. */
const NO_FILE = 'none';

/** The key this text holds, in base64; a RangeError that names its place when it holds anything else. */
function keyIn(text: string, place: string): Buffer {
  const key = Buffer.from(text, 'base64');
  if (key.length !== KEY_BYTES) throw new RangeError(`${place} holds no ${String(KEY_BYTES)}-byte key`);
  return key;
}

/** The key the file holds, or null when there is no file. */
function keptKey(file: string): Buffer | null {
  try {
    return keyIn(readFileSync(file, 'utf8'), file);
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/**
 * The copy's key from its file, made there on the first start.
 *
 * @throws a RangeError when the file holds something else; the file system's error when it cannot be read or made.
 */
export function keyAt(file: string): Buffer {
  const kept = keptKey(file);
  if (kept !== null) return kept;
  const key = randomBytes(KEY_BYTES);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, key.toString('base64'), { mode: 0o600, flag: 'wx' });
  return key;
}

/**
 * The copy's key: the one given from outside, else its own from its file.
 *
 * @throws a RangeError when what is given is no key; an Error when none is given and the copy keeps no file, since a key
 * made anew would open nothing kept; as {@link keyAt} otherwise.
 */
export function copyKey({ given, file }: { readonly given: string; readonly file: string }): Buffer {
  if (given !== '') return keyIn(given, 'VIKHA_KEY');
  if (file === NO_FILE) {
    throw new Error(
      'VIKHA_KEY is not set, and this copy keeps no key file (VIKHA_KEY_FILE is none): set the key it was made with',
    );
  }
  return keyAt(file);
}
