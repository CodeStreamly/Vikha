// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The local server's endpoints of a person's own name and photo (`apps/gantt/server/src/interface/profiles.ts`) as the page's ProfileStore. */
import type { ProfileStore } from '../application/profile.ts';
import { answered, jsonRequest, readRequest, type Fetch, type Reply } from './serverAnswer.ts';

/** What a change is answered: kept, or why it was refused. */
interface Kept {
  kept: true;
  error?: string;
}

/** The answer to a photo: its picture beside what every answer has. */
interface PictureReply extends Reply {
  readonly headers: { get(name: string): string | null };
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** The fetch that brings a photo. */
export type FetchPicture = (...asked: Parameters<Fetch<'GET'>>) => Promise<PictureReply>;

/** The status of a person who put in no photo of their own. */
const NONE = 404;

const isKept = (answer: Partial<Kept>): answer is Kept => answer.kept === true;

/** The picture an answer holds, as a `data:` address. */
async function dataOf(reply: PictureReply): Promise<`data:${string}`> {
  const bytes = new Uint8Array(await reply.arrayBuffer());
  const text = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  return `data:${reply.headers.get('Content-Type') ?? ''};base64,${btoa(text)}`;
}

/** The person's own name and photo over HTTP. */
export function httpProfile(fetchFn: Fetch<'PUT'> & FetchPicture): ProfileStore {
  return {
    picture: async (person) => {
      const reply = await fetchFn(`/api/people/${encodeURIComponent(person)}/picture`, readRequest('GET'));
      if (reply.status === NONE) return null;
      if (!reply.ok) await answered(reply, isKept);
      return dataOf(reply);
    },
    keep: async (person, change) => {
      await answered(await fetchFn('/api/profile', jsonRequest('PUT', { person, ...change })), isKept);
    },
  };
}
