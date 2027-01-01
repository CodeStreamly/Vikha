// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A request whose body is still on its way, so a test may change what is kept before the body ends. */
import type { Fetch } from './agent.ts';
import { posted, read } from './authorizing.ts';

/** A request on its way: when the server began to read its body, and the body's end. */
interface HeldRequest {
  readonly request: Request;
  /** Comes once the body is asked for, when whoever judged the request before it has. */
  readonly asked: Promise<void>;
  /** The whole body, come. */
  readonly end: () => void;
}

/** This request, its body held until its end is called. */
async function heldBack(request: Request): Promise<HeldRequest> {
  const bytes = new Uint8Array(await request.arrayBuffer());
  const [asked, ended] = [Promise.withResolvers<undefined>(), Promise.withResolvers<undefined>()];
  const body = new ReadableStream<Uint8Array>(
    {
      pull: async (controller) => {
        asked.resolve(undefined);
        await ended.promise;
        controller.enqueue(bytes);
        controller.close();
      },
    },
    { highWaterMark: 0 },
  );
  const { url, method, headers } = request;
  return {
    request: new Request(url, { method, headers, body, duplex: 'half' }),
    asked: asked.promise.then(() => undefined),
    end: () => {
      ended.resolve(undefined);
    },
  };
}

/** The answer to this request, `meanwhile` done once the server reads its body and before the body ends. */
export async function answeredAfter(fetch: Fetch, sent: Request, meanwhile: () => Promise<void>): Promise<Response> {
  const { request, asked, end } = await heldBack(sent);
  const answer = fetch(request);
  await Promise.race([asked, answer]);
  await meanwhile();
  end();
  return answer;
}

/** The status and the JSON body {@link answeredAfter} gives. */
export async function readAfter(...held: Parameters<typeof answeredAfter>): Promise<[number, unknown]> {
  return read(await answeredAfter(...held));
}

/** A JSON save to the copy at this path. */
export function put(path: string, value: unknown): Request {
  return new Request(posted(path, value), { method: 'PUT' });
}
