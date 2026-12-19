// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
// Builds the page into dist/: the host (src/main.ts bundled by esbuild into host.js), the consent window an AI client
// opens (src/consent.html with src/consentMain.ts bundled into consent.js), the page where the owner deletes the
// workspace (src/workspaceDelete.html with src/workspaceDeleteMain.ts bundled into workspaceDelete.js), the vendored design system
// (../design-system: its files and its fonts as ds/fonts/), the app's icons and manifest (src/icons/,
// src/manifest.webmanifest), React, the chart library (vendor/echarts.mjs bundled into
// vendor/echarts.js as window.echarts) and the IBM Plex fonts from node_modules. Nothing is fetched at run time; the
// server serves dist/ as is. Every path here is the web package's (apps/gantt/web), one folder above this script.
// `--watch` (compose.yaml's `web` service) keeps running: esbuild rebuilds host.js on every change to src/, and the
// design system's files and index.html are copied again when they change (polled: bind mounts from the Mac do not
// always pass file events into the container).
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, readdirSync, watchFile } from 'node:fs';
import { build, context } from 'esbuild';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The web package's folder: this script lives in web/builder/, a folder of its own so compose.yaml can mount it whole.
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const dist = join(here, 'dist');
const ds = join(here, '..', 'design-system');
const pkg = (name) => dirname(require.resolve(name + '/package.json'));

const watching = process.argv.includes('--watch');

// Empty dist/ rather than remove it: in the `web` service it is a volume's mount point.
mkdirSync(dist, { recursive: true });
for (const entry of readdirSync(dist)) rmSync(join(dist, entry), { recursive: true, force: true });
mkdirSync(join(dist, 'vendor', 'fonts'), { recursive: true });
mkdirSync(join(dist, 'ds'), { recursive: true });
// The fonts bundle.css names as fonts/…, beside it.
cpSync(join(ds, 'fonts'), join(dist, 'ds', 'fonts'), { recursive: true });

const statics = [
  [join(here, 'src', 'index.html'), join(dist, 'index.html')],
  [join(here, 'src', 'consent.html'), join(dist, 'consent.html')],
  [join(here, 'src', 'workspaceDelete.html'), join(dist, 'workspaceDelete.html')],
  [join(here, 'src', 'manifest.webmanifest'), join(dist, 'manifest.webmanifest')],
  ...['bundle.js', 'bundle.css', 'tokens.css'].map((f) => [join(ds, f), join(dist, 'ds', f)]),
];
// The app's icons and its link preview image, under icons/; favicon.ico also at the root, where browsers look first.
cpSync(join(here, 'src', 'icons'), join(dist, 'icons'), { recursive: true });
cpSync(join(here, 'src', 'icons', 'favicon.ico'), join(dist, 'favicon.ico'));
/**
 * A line the page's build adds after the design system's CSS until Design ships it: the folded menu centres the
 * workspace mark across its column (the group is a column, so the vendored rule centres it only down).
 *
 * @knownIssue design - the folded menu's workspace mark is centred here, not in the design system; drop this once Design's version carries it, project/dialogs/ask-2026-12-19-folded-menu-mark.json (#329)
 */
const DESIGN_FIXES = new Map([['bundle.css', '\n.vk-side.is-rail .vk-side__mark { align-items: center; }\n']]);

/** Copy a static file into dist/, with the line DESIGN_FIXES holds for it after the design system's own. */
function place(from, to) {
  cpSync(from, to);
  const fix = DESIGN_FIXES.get(from.split('/').at(-1));
  if (fix !== undefined && from.startsWith(ds)) writeFileSync(to, readFileSync(to, 'utf8') + fix);
}
for (const [from, to] of statics) place(from, to);
// The page as built, VIKHA_PAGE: the product's version (version.txt at the root, release-please's), which an open
// page compares with the version the server answers to offer a reload onto a newer one; and the image's commit and
// build moment (the Dockerfile's VIKHA_BUILD and VIKHA_BUILT_AT), so «About Vikha» names the page's own build.
const productVersion = readFileSync(join(here, '..', '..', '..', 'version.txt'), 'utf8').trim();
const host = {
  entryPoints: [join(here, 'src', 'main.ts')],
  define: {
    VIKHA_PAGE: JSON.stringify({
      version: productVersion,
      build: process.env.VIKHA_BUILD ?? '',
      builtAt: process.env.VIKHA_BUILT_AT ?? '',
    }),
  },
  outfile: join(dist, 'host.js'),
  bundle: true,
  format: 'iife',
  target: 'es2022',
  platform: 'browser',
  legalComments: 'none',
  logLevel: watching ? 'info' : 'warning',
};
// The consent window's own script, built as the host is.
const consent = { ...host, entryPoints: [join(here, 'src', 'consentMain.ts')], outfile: join(dist, 'consent.js') };
// The workspace's delete page's own script, built as the host is.
const workspaceDelete = {
  ...host,
  entryPoints: [join(here, 'src', 'workspaceDeleteMain.ts')],
  outfile: join(dist, 'workspaceDelete.js'),
};
// Apache ECharts, only the parts vendor/echarts.mjs registers, as the global the design system draws with.
const charts = {
  stdin: {
    contents: "import { echarts } from './vendor/echarts.mjs';\nwindow.echarts = echarts;\n",
    resolveDir: here,
    loader: 'js',
    sourcefile: 'echarts-global.mjs',
  },
  outfile: join(dist, 'vendor', 'echarts.js'),
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'es2022',
  platform: 'browser',
  legalComments: 'eof',
  logLevel: 'warning',
};
await build(charts);
// React as the globals the design system's bundle and the host read (window.React, window.ReactDOM with the client's
// createRoot): React 19 ships no UMD build to copy, so it is bundled here like the charts, in its production build.
const react = {
  ...charts,
  stdin: {
    contents:
      "import * as React from 'react';\nimport * as ReactDOM from 'react-dom';\nimport * as Client from 'react-dom/client';\n" +
      'window.React = React;\nwindow.ReactDOM = { ...ReactDOM, ...Client };\n',
    resolveDir: here,
    loader: 'js',
    sourcefile: 'react-global.mjs',
  },
  outfile: join(dist, 'vendor', 'react.js'),
  define: { 'process.env.NODE_ENV': '"production"' },
};
await build(react);
// Each page must load React and the chart library before the design system's bundle, which reads both; consent.html
// and workspaceDelete.html name them from the site's root, since the server sends them for /mcp/authorize and
// /workspace/delete.
for (const [name, root] of [
  ['index.html', ''],
  ['consent.html', '/'],
  ['workspaceDelete.html', '/'],
]) {
  const page = readFileSync(join(here, 'src', name), 'utf8');
  const bundleAt = page.indexOf(`src="${root}ds/bundle.js"`);
  for (const global of [`src="${root}vendor/react.js"`, `src="${root}vendor/echarts.js"`]) {
    const at = page.indexOf(global);
    if (bundleAt < 0 || at < 0 || at > bundleAt) throw new Error(`${name}: ${global} must load before ds/bundle.js`);
  }
}
if (watching) {
  await (await context(host)).watch();
  await (await context(consent)).watch();
  await (await context(workspaceDelete)).watch();
  for (const [from, to] of statics) {
    watchFile(from, { interval: 1000 }, () => {
      place(from, to);
      console.log('copied', to);
    });
  }
} else {
  await build(host);
  await build(consent);
  await build(workspaceDelete);
}

// The weights the design system uses (README: Plex Sans 400-700, Plex Mono 400-600), Latin and Cyrillic.
const fonts = { '@fontsource/ibm-plex-sans': [400, 500, 600, 700], '@fontsource/ibm-plex-mono': [400, 500, 600] };
let css = '/* IBM Plex (SIL OFL 1.1), from @fontsource; Latin, Latin Extended and Cyrillic. */\n';
for (const [name, weights] of Object.entries(fonts)) {
  const dir = pkg(name);
  for (const w of weights) {
    for (const subset of ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext']) {
      const file = join(dir, `${subset}-${w}.css`);
      let block;
      try {
        block = readFileSync(file, 'utf8');
      } catch {
        continue;
      }
      css +=
        block.replace(/url\(\.\/files\/([^)]+)\)/g, (_, f) => {
          cpSync(join(dir, 'files', f), join(dist, 'vendor', 'fonts', f));
          return `url(fonts/${f})`;
        }) + '\n';
    }
  }
}
writeFileSync(join(dist, 'vendor', 'fonts.css'), css);
console.log('dist:', readdirSync(dist).join(' '), '| fonts:', readdirSync(join(dist, 'vendor', 'fonts')).length);
