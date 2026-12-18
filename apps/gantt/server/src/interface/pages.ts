// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's windows the server sends at an address of their own (the consent window at `/mcp/authorize`, the
 * workspace's delete at `/workspace/delete`): an HTML file of the page's folder, never framed (RFC 9700 §4.16).
 */
import { readFileSync } from 'node:fs';
import { json, sent, type Ctx } from './answering.ts';
import type { Site } from './services.ts';
import { staticFile } from './static.ts';

/** The page's HTML file at this path of its folder, never framed; 404 naming what is missing when the build holds none. */
export function ownPage(c: Ctx, site: Site, page: { readonly path: string; readonly what: string }): Response {
  const file = staticFile(site.static, page.path);
  if (file === null) return json(c, 404, { error: `This build holds no ${page.what}` });
  const answer = sent(c, 200, { body: readFileSync(file), type: 'text/html; charset=utf-8' });
  answer.headers.set('X-Frame-Options', 'DENY');
  answer.headers.set('Content-Security-Policy', "frame-ancestors 'none'");
  return answer;
}
