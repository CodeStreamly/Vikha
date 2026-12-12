// Builds the page into dist/: the host (src/main.ts bundled by esbuild into host.js), the vendored design system
// (../design-system: its files, its fonts as ds/fonts/, its tokens.json compiled by vendor/tokens.ts), React, the
// chart library (vendor/echarts.mjs bundled into vendor/echarts.js as window.echarts) and the IBM Plex fonts from
// node_modules. Nothing is fetched at run time; the server
// serves dist/ as is.
// `--watch` (compose.yaml's `web` service) keeps running: esbuild rebuilds host.js on every change to src/, and the
// design system's files and index.html are copied again when they change (polled: bind mounts from the Mac do not
// always pass file events into the container).
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, readdirSync, watchFile } from 'node:fs';
import { build, context } from 'esbuild';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokensCss } from './vendor/tokens.ts';

const here = dirname(fileURLToPath(import.meta.url));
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
// tokens.json, the design system's one source of every value, compiled; index.html loads it before ds/tokens.css,
// which as published lacks some of its tokens (vendor/tokens.ts).
const tokensJson = join(ds, 'tokens.json');
const compileTokens = () =>
  writeFileSync(join(dist, 'ds', 'tokens-compiled.css'), tokensCss(JSON.parse(readFileSync(tokensJson, 'utf8'))));
compileTokens();

const statics = [
  [join(here, 'src', 'index.html'), join(dist, 'index.html')],
  ...['bundle.js', 'bundle.css', 'tokens.css'].map((f) => [join(ds, f), join(dist, 'ds', f)]),
];
for (const [from, to] of statics) cpSync(from, to);
const host = {
  entryPoints: [join(here, 'src', 'main.ts')],
  outfile: join(dist, 'host.js'),
  bundle: true,
  format: 'iife',
  target: 'es2022',
  platform: 'browser',
  legalComments: 'none',
  logLevel: watching ? 'info' : 'warning',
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
// index.html must load the chart library before the design system's bundle, which reads window.echarts.
const page = readFileSync(join(here, 'src', 'index.html'), 'utf8');
const [chartsAt, bundleAt] = ['src="vendor/echarts.js"', 'src="ds/bundle.js"'].map((tag) => page.indexOf(tag));
if (chartsAt < 0 || chartsAt > bundleAt) throw new Error('index.html: vendor/echarts.js must load before ds/bundle.js');
if (watching) {
  await (await context(host)).watch();
  for (const [from, to] of statics) {
    watchFile(from, { interval: 1000 }, () => {
      cpSync(from, to);
      console.log('copied', to);
    });
  }
  watchFile(tokensJson, { interval: 1000 }, () => {
    compileTokens();
    console.log('compiled', tokensJson);
  });
} else {
  await build(host);
}
cpSync(join(pkg('react'), 'umd', 'react.production.min.js'), join(dist, 'vendor', 'react.production.min.js'));
cpSync(
  join(pkg('react-dom'), 'umd', 'react-dom.production.min.js'),
  join(dist, 'vendor', 'react-dom.production.min.js'),
);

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
