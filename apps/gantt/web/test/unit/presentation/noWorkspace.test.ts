// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page at an address no workspace has (#385): the design system's NoWorkspacePage, and its way to the list of workspaces. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mountNoWorkspace, type NoWorkspaceProps } from '../../../src/presentation/noWorkspace.ts';
import { keptProps, LOOKS, makeSeen, mountedWith, type Look, type Seen } from '../../mounting.ts';

/** The page opened at acme.vikha.local, which no workspace has. */
function openedNowhere(setup: { look?: Look; hasRoot?: boolean } = {}) {
  const seen: Seen<NoWorkspaceProps> = makeSeen();
  const went: string[] = [];
  const window = {
    ...mountedWith(seen, { NoWorkspacePage: keptProps('NoWorkspacePage', seen.props) }, setup),
    location: { host: 'acme.vikha.local', assign: (url: string) => void went.push(url) },
  };
  mountNoWorkspace(window, 'https://vikha.local');
  return { seen, went, props: seen.props[0] };
}

void test('AC5 and #388: the page names the address opened, and leads to the list of workspaces at the copy’s own', () => {
  const { seen, went, props } = openedNowhere();
  props?.onHome();
  assert.deepEqual(
    [props?.address, went, seen.rendered.length],
    ['acme.vikha.local', ['https://vikha.local/?pick=workspace'], 1],
  );
});

void test('the page is drawn in the viewer’s language and theme', () => {
  const drawn = LOOKS.map(([look]) => openedNowhere({ look }).seen.attributes);
  assert.deepEqual(
    drawn,
    LOOKS.map(([{ lang }, theme]) => [`lang=${lang}`, `data-theme=${theme}`]),
  );
});

void test('a page with no #root is refused', () => {
  assert.throws(() => openedNowhere({ hasRoot: false }), /The page has no #root/u);
});
