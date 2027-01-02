// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A stand-in for PostgreSQL's end of the wire, for what pg and its pool do when an answer never comes.
 *
 * @remarks
 * Every connection asked for reaches it and nothing is opened. It lets each connection in and answers each statement as
 * done, one sent with values with a row of no columns, but one the test leaves without an answer: then it says nothing
 * more over that connection, as a server or a network that went silent does. The messages are those of the protocol
 * (PostgreSQL 17, 53.7).
 */
import { Socket } from 'node:net';
import { vi } from 'vitest';

/** A message of this type with this body. */
function message(type: string, body: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeInt32BE(body.length + length.length);
  return Buffer.concat([Buffer.from(type), length, body]);
}

/** Ready for the next statement, outside a transaction. */
const READY = message('Z', Buffer.from('I'));

/** Let in with no password asked. */
const LET_IN = Buffer.concat([message('R', Buffer.alloc(4)), READY]);

/** A statement done, with no rows. */
const DONE = Buffer.concat([message('C', Buffer.from('SELECT 0\0')), READY]);

/** A statement sent with values done: parsed, bound, with no columns, and one row of them. */
const DONE_WITH_VALUES = Buffer.concat([
  ...['1', '2'].map((type) => message(type, Buffer.alloc(0))),
  ...['T', 'D'].map((type) => message(type, Buffer.alloc(2))),
  message('C', Buffer.from('SELECT 1\0')),
  READY,
]);

/** What the server says to the last message of an exchange, by its type: to the first of a connection, which has none, and to the end of either kind of statement. */
const ANSWERS: ReadonlyMap<string | null, Buffer> = new Map([
  [null, LET_IN],
  ['Q', DONE],
  ['S', DONE_WITH_VALUES],
]);

/** What a client sent: the type of its message, null for the first, which has none, and the text of a statement in it. */
function readFrom(sent: Uint8Array): { readonly type: string | null; readonly text: string | null } {
  const [first = 0] = sent;
  if (first === 0) return { type: null, text: null };
  const [type, body] = [String.fromCodePoint(first), Buffer.from(sent.subarray(5, -1)).toString()];
  if (type === 'P') return { type, text: body.split('\0')[1] ?? '' };
  return { type, text: type === 'Q' ? body : null };
}

/** What was sent over the wire. */
interface Wire {
  /** Every statement, by the connection it came over, counted from one. */
  readonly asked: readonly (readonly [connection: number, text: string])[];
  /** The connections closed, in order. */
  readonly closed: readonly number[];
}

/** What was sent over the wire, as it is filled. */
interface Filled extends Wire {
  readonly asked: (readonly [connection: number, text: string])[];
  readonly closed: number[];
}

/** Every connection opened from now on reaching a server that leaves these statements without an answer, until the mocks are restored. */
export function postgresWire(isLeftSilent: (text: string, connection: number) => boolean): Wire {
  const wire: Filled = { asked: [], closed: [] };
  let connections = 0;
  const silent = new Set<number>();
  const answer = (socket: Socket, connection: number, sent: Uint8Array): void => {
    const { type, text } = readFrom(sent);
    if (type === 'X') socket.destroy();
    if (text !== null) wire.asked.push([connection, text]);
    if (text !== null && isLeftSilent(text, connection)) silent.add(connection);
    const said = ANSWERS.get(type);
    if (said !== undefined && !silent.has(connection)) process.nextTick(() => socket.push(said));
  };
  vi.spyOn(Socket.prototype, 'connect').mockImplementation(function opened(this: Socket) {
    connections += 1;
    const connection = connections;
    this.once('close', () => wire.closed.push(connection));
    vi.spyOn(this, 'write').mockImplementation((sent: string | Uint8Array) => {
      answer(this, connection, Buffer.from(sent));
      return true;
    });
    process.nextTick(() => this.emit('connect'));
    return this;
  });
  return wire;
}
