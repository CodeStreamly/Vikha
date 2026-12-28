// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's files: which one a URL names, and the content type it is sent with; and the page a task's key alone opens.
 */
import { existsSync, realpathSync, statSync } from 'node:fs';
import { extname, join, sep } from 'node:path';

/** The content type of each kind of the page's files. */
const STATIC_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
};

/** The file under `root` that the URL's path names, or null: missing, a folder, outside root, or a NUL in it. */
export function staticFile(root: string, urlPath: string): string | null {
  if (urlPath.includes('\0') || !existsSync(root)) return null;
  const base = realpathSync(root);
  const named = join(base, urlPath.replace(/^\/+/u, '') || 'index.html');
  if (!existsSync(named)) return null;
  const target = realpathSync(named);
  return target.startsWith(`${base}${sep}`) && statSync(target).isFile() ? target : null;
}

/** A task's key as the whole of an address. */
const TASK = /^\/[A-Za-z][A-Za-z0-9_]*-\d+$/u;

/**
 * Where the page shows the task whose key, in small letters too, is all the address has; null for another address.
 *
 * @security anyone, signed in or not - any key is answered alike, so the answer never tells whether there is such a task
 */
export function taskPage(urlPath: string): string | null {
  return TASK.test(urlPath) ? `/#/tasks?item=${urlPath.slice(1).toUpperCase()}&page=1` : null;
}

/** The Content-Type a page file is sent with. */
export function contentType(path: string): string {
  return STATIC_TYPES[extname(path)] ?? 'application/octet-stream';
}
