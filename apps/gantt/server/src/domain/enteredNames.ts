// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The names a copy on its own machine is entered by (#379): each one a person of its own, whatever its case or
 * spacing, known by an address of its own.
 *
 * @remarks
 * The domain knows a person, an owner and a member by their email; a name brings none, so it gets one: a readable
 * part of the name and a 64-bit FNV-1a hash of its key, under `vikha.localhost`. `.localhost` is reserved for the
 * machine itself (RFC 6761), so it is never a real mailbox; the address is the same on every start, and the hash
 * keeps two names that read alike apart (the store's unique address catches the rest).
 */

/** The domain every name's address is under. */
const DOMAIN = 'vikha.localhost';

/** The longest readable part of an address. */
const READABLE = 40;

/** FNV-1a's 64-bit offset basis, prime and mask. */
const [BASIS, PRIME, MASK] = [0xcbf29ce484222325n, 0x100000001b3n, 0xffffffffffffffffn];

/** The key a name is one person by: trimmed, each run of spaces one space, composed, lower case. */
export function nameKey(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

/** The name's letters and digits without accents, dashes between them; `name` when none is left. */
function readable(key: string): string {
  const plain = key.normalize('NFKD').replace(/\p{M}/gu, '');
  const part = plain
    .replace(/[^a-z0-9]+/gu, '-')
    .slice(0, READABLE)
    .replace(/^-|-$/gu, '');
  return part === '' ? 'name' : part;
}

/** The 64-bit FNV-1a hash of the key's UTF-16 code units, 16 hex digits. */
function hashOf(key: string): string {
  let hash = BASIS;
  for (let at = 0; at < key.length; at += 1) hash = ((hash ^ BigInt(key.charCodeAt(at))) * PRIME) & MASK;
  return hash.toString(16).padStart(16, '0');
}

/** The address as a person may be told it; null for one the copy made for a name, which is nobody's mailbox (#377). */
export function mailboxOf(email: string): string | null {
  return email.endsWith(`@${DOMAIN}`) ? null : email;
}

/** The address a name is known by: `<readable>-<hash>@vikha.localhost`, the same for its every spelling. */
export function nameEmail(name: string): string {
  const key = nameKey(name);
  return `${readable(key)}-${hashOf(key)}@${DOMAIN}`;
}
