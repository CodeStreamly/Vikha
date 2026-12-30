// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tracker is reached only over https and only at public addresses (#317): a request to the copy's own machine,
 * a private network, a link-local or cloud-metadata address, written as an address or reached through a name, is
 * refused before it leaves; a redirect is never followed.
 */
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo, LookupFunction } from 'node:net';
import { test, vi } from 'vitest';
import type { HttpAnswer, Send } from '../../src/infrastructure/http.ts';
import { fetchSendWith } from '../../src/infrastructure/http.ts';
import {
  isPublicAddress,
  publicLookup,
  publicOnly,
  trackerSend,
  type Resolve,
} from '../../src/infrastructure/publicAddress.ts';
import { makeRequest } from '../factories.ts';

/** The addresses Vikha may never call for a tracker, and some it may. */
const ADDRESSES: readonly (readonly [string, boolean])[] = [
  ['127.0.0.1', false],
  ['10.1.2.3', false],
  ['172.16.0.1', false],
  ['172.31.255.255', false],
  ['192.168.1.1', false],
  ['169.254.169.254', false],
  ['100.64.0.1', false],
  ['0.0.0.0', false],
  ['224.0.0.1', false],
  ['::1', false],
  ['::', false],
  ['fc00::1', false],
  ['fd12:3456::1', false],
  ['fe80::1', false],
  ['::ffff:127.0.0.1', false],
  ['::ffff:169.254.169.254', false],
  ['2002:7f00:1::', false],
  ['2001:0:4136:e378:8000:63bf:3fff:fdd2', false],
  ['2001:db8::1', false],
  ['64:ff9b:1::7f00:1', false],
  ['::7f00:1', false],
  ['fec0::1', false],
  ['::ffff:93.184.216.34', false],
  ['192.0.2.1', false],
  ['198.51.100.1', false],
  ['203.0.113.10', false],
  ['255.255.255.255', false],
  ['192.0.0.8', false],
  ['198.18.0.1', false],
  ['198.19.255.255', false],
  ['3fff::1', false],
  ['198.20.0.1', true],
  ['2a00:1450:4001::1', true],
  ['not an address', false],
  ['93.184.216.34', true],
  ['172.32.0.1', true],
  ['2606:4700::1111', true],
];

for (const [address, isPublic] of ADDRESSES) {
  test(`${address} is ${isPublic ? 'a public' : 'no public'} address`, () => {
    assert.equal(isPublicAddress(address), isPublic);
  });
}

/** A sender that answers 200 and keeps the URLs it was asked for. */
function makeKeptSend(): { readonly send: Send; readonly asked: string[] } {
  const asked: string[] = [];
  const answer: HttpAnswer = { status: 200, header: () => null, text: 'ok' };
  return {
    asked,
    send: (request) => {
      asked.push(request.url);
      return Promise.resolve(answer);
    },
  };
}

/** The port a local test server listens on, once it does. */
async function listening(server: Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address: AddressInfo | string | null = server.address();
  return typeof address === 'object' && address !== null ? address.port : 0;
}

/** A resolver that gives these addresses for every name. */
function resolvingTo(...addresses: string[]): Resolve {
  return () => Promise.resolve(addresses);
}

test('a name that resolves only to public addresses is called', async () => {
  const { send, asked } = makeKeptSend();
  const answer = await publicOnly(send, resolvingTo('93.184.216.34'))(makeRequest('https://lumen.example/rest'));
  assert.deepEqual([answer.text, asked], ['ok', ['https://lumen.example/rest']]);
});

const REFUSALS: readonly (readonly [string, string, Resolve])[] = [
  [
    'http://lumen.example/',
    'The tracker is reached over https only, not http://lumen.example',
    resolvingTo('93.184.216.34'),
  ],
  ['https://127.0.0.1/', 'The tracker is never reached at 127.0.0.1, which is not a public address', resolvingTo()],
  ['https://[::1]/', 'The tracker is never reached at [::1], which is not a public address', resolvingTo()],
  [
    'https://169.254.169.254/',
    'The tracker is never reached at 169.254.169.254, which is not a public address',
    resolvingTo(),
  ],
  [
    'https://inside.example/',
    'The tracker is never reached at inside.example, which is not a public address',
    resolvingTo('10.0.0.5'),
  ],
  [
    'https://both.example/',
    'The tracker is never reached at both.example, which is not a public address',
    resolvingTo('93.184.216.34', '192.168.0.2'),
  ],
  [
    'https://nowhere.example/',
    'The tracker is never reached at nowhere.example, which is not a public address',
    resolvingTo(),
  ],
];

for (const [url, message, resolve] of REFUSALS) {
  test(`${url} is refused before anything is sent`, async () => {
    const { send, asked } = makeKeptSend();
    await assert.rejects(publicOnly(send, resolve)(makeRequest(url)), { name: 'PrivateAddressError', message });
    assert.deepEqual(asked, []);
  });
}

test('an address written in the URL is checked as written, whatever a name would resolve to', async () => {
  const { send, asked } = makeKeptSend();
  const lying = resolvingTo('93.184.216.34');
  await assert.rejects(publicOnly(send, lying)(makeRequest('https://[::1]/')), { name: 'PrivateAddressError' });
  await assert.rejects(publicOnly(send, lying)(makeRequest('https://10.0.0.1/')), { name: 'PrivateAddressError' });
  await publicOnly(send, resolvingTo('10.0.0.5'))(makeRequest('https://[2606:4700::1111]/rest'));
  assert.deepEqual(asked, ['https://[2606:4700::1111]/rest']);
});

test('the real resolver finds localhost on the copy itself, so it is refused', async () => {
  const { send, asked } = makeKeptSend();
  await assert.rejects(publicOnly(send)(makeRequest('https://localhost/')), { name: 'PrivateAddressError' });
  assert.deepEqual(asked, []);
});

test('a sender that refuses redirects fails on one instead of following it', async () => {
  const server = createServer((_request, response) => response.writeHead(302, { Location: '/elsewhere' }).end());
  const port = await listening(server);
  try {
    await assert.rejects(fetchSendWith('error')(makeRequest(`http://127.0.0.1:${String(port)}/`)), TypeError);
  } finally {
    server.close();
  }
});

/** What a lookup handed to the connection answered: the addresses, or the error's name. */
function lookedUp(lookup: LookupFunction, all: boolean): Promise<unknown> {
  return new Promise((resolve) => {
    lookup('lumen.example', { all }, (error, address, family) => {
      resolve(error === null ? [address, family] : error.name);
    });
  });
}

test('the connection is made only to the public addresses its own lookup found', async () => {
  const lookup = publicLookup(resolvingTo('93.184.216.34', '2606:4700::1111'));
  assert.deepEqual(await lookedUp(lookup, false), ['93.184.216.34', 4]);
  assert.deepEqual(await lookedUp(lookup, true), [
    [
      { address: '93.184.216.34', family: 4 },
      { address: '2606:4700::1111', family: 6 },
    ],
    undefined,
  ]);
});

test('the connection is refused when its own lookup finds an address that is not public, or none', async () => {
  const answers = await Promise.all(
    [resolvingTo('93.184.216.34', '127.0.0.1'), resolvingTo('10.0.0.5'), resolvingTo()].map((resolve) =>
      lookedUp(publicLookup(resolve), false),
    ),
  );
  assert.deepEqual(answers, ['PrivateAddressError', 'PrivateAddressError', 'PrivateAddressError']);
});

/** What the lookup through this resolver fails with. */
function failedLookup(resolve: Resolve): Promise<unknown> {
  return new Promise((told) => {
    publicLookup(resolve)('lumen.example', { all: false }, (error) => {
      told(error);
    });
  });
}

test('a name the lookup cannot resolve fails the connection with its resolver error', async () => {
  const unknownName = new Error('getaddrinfo ENOTFOUND lumen.example');
  assert.equal(await failedLookup(() => Promise.reject(unknownName)), unknownName);
});

test('a resolver that fails with no error of its own still fails the connection with one', async () => {
  const down = vi.fn<Resolve>().mockRejectedValue('no resolver');
  assert.deepEqual(await failedLookup(down), new Error('no resolver'));
});

test('the tracker sender does not connect to a name that leads inside, whatever was checked before', async () => {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    asked.push(request.url ?? '');
    response.end('inside');
  });
  const port = await listening(server);
  try {
    await assert.rejects(trackerSend(makeRequest(`http://localhost:${String(port)}/rest`)), TypeError);
    assert.deepEqual(asked, []);
  } finally {
    server.close();
  }
});
