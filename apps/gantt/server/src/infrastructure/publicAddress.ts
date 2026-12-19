// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tracker reached only over https and only at public addresses (#317): never the copy's own machine, a private
 * network, a link-local or cloud-metadata address, written as an address or reached through a name.
 *
 * @remarks
 * The tracker's address is set in the settings window by a person, so a request to it is checked here before it
 * leaves; the sender under it follows no redirect (`fetchSendWith('error')`), so a public tracker cannot pass the
 * request on inside. The ranges are IANA's special-purpose registries for IPv4 and IPv6; an IPv4 address written
 * as IPv6 (`::ffff:a.b.c.d`) is checked as the IPv4 one (Node's `net.BlockList`).
 *
 * @knownIssue security - the name is resolved here and again by the sender, so a name whose answer changes between
 * the two (DNS rebinding) can still reach a private address; the connection's own lookup has to be checked (#318).
 */
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import type { Send } from './http.ts';

/** The addresses a name resolves to, every one of them. */
export type Resolve = (hostname: string) => Promise<readonly string[]>;

/** The system's resolver, every address of the name. */
const systemResolve: Resolve = async (hostname) =>
  (await lookup(hostname, { all: true, order: 'verbatim' })).map(({ address }) => address);

/** A request the tracker's address would send inside the copy's own network, or not over https. */
class PrivateAddressError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'PrivateAddressError';
}

/**
 * The IPv4 ranges no tracker is called at: IANA's special-purpose registry (this host, private, shared, loopback,
 * link-local, documentation, benchmarking, multicast, reserved and broadcast).
 */
const INSIDE_IPV4 = [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/3',
] as const;

/** IPv6 is called only in global unicast (`2000::/3`), the only IPv6 a tracker on the internet answers at. */
const GLOBAL_IPV6 = ['2000::/3'] as const;

/** The special-purpose blocks inside global unicast: Teredo and the IETF's, documentation, 6to4 (#319). */
const INSIDE_IPV6 = ['2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20'] as const;

/** A list of these ranges. */
function listOf(ranges: readonly string[], type: 'ipv4' | 'ipv6'): BlockList {
  const list = new BlockList();
  for (const range of ranges) {
    const slash = range.indexOf('/');
    list.addSubnet(range.slice(0, slash), Number(range.slice(slash + 1)), type);
  }
  return list;
}

const [BLOCKED_IPV4, ALLOWED_IPV6, BLOCKED_IPV6] = [
  listOf(INSIDE_IPV4, 'ipv4'),
  listOf(GLOBAL_IPV6, 'ipv6'),
  listOf(INSIDE_IPV6, 'ipv6'),
];

/**
 * Whether the address is one a tracker may be called at: IPv4 outside every special-purpose range, IPv6 in global
 * unicast outside its special-purpose blocks; an IPv4 address written as IPv6 is no global unicast, so it is refused.
 */
export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !BLOCKED_IPV4.check(address, 'ipv4');
    case 6:
      return ALLOWED_IPV6.check(address, 'ipv6') && !BLOCKED_IPV6.check(address, 'ipv6');
    default:
      return false;
  }
}

/** The host of a URL without IPv6's brackets. */
function bareHost(url: URL): string {
  return url.hostname.replace(/\[(.*)\]/u, '$1');
}

/**
 * A sender that calls only public addresses over https, through the sender given.
 *
 * @throws PrivateAddressError, before anything is sent, for another scheme, or when the host is, or resolves to,
 * any address that is not public (or to none).
 */
export function publicOnly(send: Send, resolve: Resolve = systemResolve): Send {
  return async (request) => {
    const url = new URL(request.url);
    if (url.protocol !== 'https:') {
      throw new PrivateAddressError(`The tracker is reached over https only, not ${url.protocol}//${url.host}`);
    }
    const host = bareHost(url);
    const addresses = isIP(host) === 0 ? await resolve(host) : [host];
    if (addresses.length === 0 || !addresses.every(isPublicAddress)) {
      throw new PrivateAddressError(`The tracker is never reached at ${url.hostname}, which is not a public address`);
    }
    return send(request);
  };
}
