#!/usr/bin/env node
/**
 * Screenshots every story of the built Storybook (`npm run build-storybook`) in light and dark, and
 * optionally diffs them against a baseline. Adapted from study-quest's script of the same name.
 *
 *   node scripts/storybook-shots.mjs --site storybook-static --base / --out shots
 *     [--only <id-substring>,…]
 *     [--baseline baseline-shots --report report --report-url https://host/pr-12/<sha>/shots
 *      --preview-url https://host/pr-12/ --comment comment.md]
 *
 * --site/--base  built Storybook directory, and the absolute base path it was built for
 *                (STORYBOOK_SITE_BASE; `/` when built locally)
 * --out          writes <out>/<story-id>--<theme>.png for every story
 * --only         only stories whose id contains one of these (comma-separated)
 * --baseline     a previous --out; enables the diff
 * --report       changed/new shots (before/ and after/), manifest.json, and index.html
 * --comment      markdown for the sticky PR comment; images link under --report-url
 *
 * A story fails when it throws, its play function fails, the page logs an error, or the fake
 * backend gets a command it doesn't mock (window.__shots.errors). Any failure exits 1.
 *
 * Browser: PW_CHROME if set, else Playwright's own Chromium headless shell, else any cached
 * chromium_headless_shell-* build (a different Playwright version's). If none works:
 * `npx playwright install chromium-headless-shell`.
 */
import { createServer } from 'node:http';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import pixelmatch from 'pixelmatch';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const { values: args } = parseArgs({
  options: {
    site: { type: 'string', default: 'storybook-static' },
    base: { type: 'string', default: '/' },
    out: { type: 'string', default: 'shots' },
    only: { type: 'string' },
    baseline: { type: 'string' },
    report: { type: 'string' },
    'report-url': { type: 'string', default: '.' },
    'preview-url': { type: 'string', default: '' },
    comment: { type: 'string' },
  },
});

const THEMES = ['light', 'dark'];
const VIEWPORT = { width: 1440, height: 900 };
// The same moment as NOW in src/mocks/fixtures.ts.
const FIXED_TIME = new Date('2026-12-10T17:00:00Z');
const CONCURRENCY = 4;
// A story counts as changed when more than this many pixels differ. Identical renders differ by 0,
// and one changed word is ~200 pixels.
const MIN_CHANGED_PIXELS = 20;
const COMMENT_ROWS = 10;
const MARKER = '<!-- storybook-preview -->';

const site = resolve(args.site);
const base = args.base.endsWith('/') ? args.base : `${args.base}/`;
const out = resolve(args.out);
const only = args.only ? args.only.split(',').filter(Boolean) : null;

if (!existsSync(join(site, 'index.json'))) {
  console.error(`No Storybook build in ${site}; run \`npm run build-storybook\` first.`);
  process.exit(1);
}
const index = JSON.parse(readFileSync(join(site, 'index.json'), 'utf8'));
const shots = Object.values(index.entries)
  .filter((entry) => entry.type === 'story')
  .filter((entry) => !only || only.some((o) => entry.id.includes(o)))
  .flatMap((entry) =>
    THEMES.map((theme) => ({ id: entry.id, title: `${entry.title} / ${entry.name}`, theme, key: `${entry.id}--${theme}` })),
  );

const server = await serve(site, base);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await launch();
const errors = [];
try {
  rmSync(out, { recursive: true, force: true });
  for (const theme of THEMES) {
    const queue = shots.filter((shot) => shot.theme === theme);
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        // A context per worker: stories seed localStorage, which pages in one context share.
        const context = await browser.newContext({
          viewport: VIEWPORT,
          colorScheme: theme,
          reducedMotion: 'reduce',
          locale: 'en-US',
          timezoneId: 'UTC',
        });
        await context.clock.setFixedTime(FIXED_TIME);
        const page = await context.newPage();
        let pageErrors = [];
        page.on('pageerror', (e) => pageErrors.push(String(e.message ?? e)));
        page.on('console', (m) => m.type() === 'error' && pageErrors.push(m.text()));
        for (let shot = queue.shift(); shot; shot = queue.shift()) {
          pageErrors = [];
          try {
            await capture(page, shot);
            if (pageErrors.length) throw new Error(pageErrors.join('\n'));
          } catch (error) {
            errors.push({ key: shot.key, title: shot.title, message: String(error.message ?? error) });
          }
        }
        await context.close();
      }),
    );
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`${shots.length - errors.length}/${shots.length} shots in ${out}`);
for (const error of errors) console.error(`failed: ${error.key}: ${error.message.split('\n').slice(0, 3).join(' | ')}`);

if (args.baseline) report(shots, errors);
process.exit(errors.length ? 1 : 0);

async function launch() {
  const tries = [];
  if (process.env.PW_CHROME) tries.push(process.env.PW_CHROME);
  tries.push(undefined); // Playwright's own browser for this version.
  tries.push(...cachedShells());
  let last;
  for (const executablePath of tries) {
    try {
      return await chromium.launch({ executablePath });
    } catch (e) {
      last = e;
    }
  }
  console.error(String(last?.message ?? last).split('\n')[0]);
  console.error('No usable Chromium. Run: npx playwright install chromium-headless-shell (or set PW_CHROME).');
  process.exit(1);
}

/** Headless shells other Playwright versions left in the cache, newest first. */
function cachedShells() {
  const cache =
    process.env.PLAYWRIGHT_BROWSERS_PATH ??
    (process.platform === 'darwin' ? join(homedir(), 'Library/Caches/ms-playwright') : join(homedir(), '.cache/ms-playwright'));
  if (!existsSync(cache)) return [];
  return readdirSync(cache)
    .filter((d) => d.startsWith('chromium_headless_shell-'))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
    .flatMap((d) =>
      readdirSync(join(cache, d))
        .map((sub) => join(cache, d, sub, 'chrome-headless-shell'))
        .filter((f) => existsSync(f)),
    );
}

async function capture(page, shot) {
  const url = `${origin}${base}iframe.html?id=${encodeURIComponent(shot.id)}&viewMode=story`;
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForSelector('#storybook-root > *', { timeout: 15_000 });
  // The preview's afterEach sets this once the story's play function is done (see .storybook/preview.tsx).
  await page.waitForFunction(() => window.__storyDone === true || document.body.classList.contains('sb-show-errordisplay'), null, {
    timeout: 30_000,
  });
  const problem = await page.evaluate(() => {
    if (document.body.classList.contains('sb-show-errordisplay')) {
      return document.querySelector('#error-message')?.textContent || 'the story failed to render';
    }
    const s = window.__shots;
    if (s?.errors.length) return s.errors.join('\n');
    const missing = s ? s.expected.filter((k) => !s.finished.includes(k)) : [];
    if (s && (s.done !== s.total || missing.length)) {
      return `transcripts still playing (${s.done}/${s.total}${missing.length ? `; not finished: ${missing.join(', ')}` : ''})`;
    }
    return null;
  });
  if (problem) throw new Error(problem);
  // A blinking cursor would make every terminal story differ between runs.
  await page.addStyleTag({ content: '.xterm-cursor, .xterm-cursor-layer { visibility: hidden !important; }' });
  await page.evaluate(() => document.fonts.ready);
  const file = join(out, `${shot.key}.png`);
  mkdirSync(dirname(file), { recursive: true });
  await page.screenshot({ path: file, animations: 'disabled', caret: 'hide' });
}

function report(shots, errors) {
  const baseline = resolve(args.baseline);
  const failed = new Set(errors.map((error) => error.key));
  const changed = [];
  const added = [];
  for (const shot of shots) {
    if (failed.has(shot.key)) continue;
    const before = join(baseline, `${shot.key}.png`);
    if (!existsSync(before)) {
      added.push(shot);
      continue;
    }
    // Recorded in the manifest so any rendering noise across runners is visible.
    shot.diffPixels = diffPixels(before, join(out, `${shot.key}.png`));
    if (shot.diffPixels > MIN_CHANGED_PIXELS) changed.push(shot);
  }
  const current = new Set(shots.map((shot) => shot.key));
  const removed = only ? [] : listPngs(baseline).filter((key) => !current.has(key));

  if (args.report) {
    const dir = resolve(args.report);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    for (const shot of [...changed, ...added]) copy(join(out, `${shot.key}.png`), join(dir, 'after', `${shot.key}.png`));
    for (const shot of changed) copy(join(baseline, `${shot.key}.png`), join(dir, 'before', `${shot.key}.png`));
    const diffs = Object.fromEntries(shots.filter((shot) => shot.diffPixels > 0).map((shot) => [shot.key, shot.diffPixels]));
    const manifest = { changed, added, removed, errors, diffs, total: shots.length };
    writeFileSync(join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    writeFileSync(join(dir, 'index.html'), contactSheet(manifest));
  }
  if (args.comment) writeFileSync(args.comment, comment({ changed, added, removed, errors }));
  console.log(`changed ${changed.length}, new ${added.length}, removed ${removed.length}`);
}

// Pixels that differ between two shots; a size change counts as every pixel.
function diffPixels(beforeFile, afterFile) {
  const before = PNG.sync.read(readFileSync(beforeFile));
  const after = PNG.sync.read(readFileSync(afterFile));
  if (before.width !== after.width || before.height !== after.height) {
    return Math.max(before.width * before.height, after.width * after.height);
  }
  return pixelmatch(before.data, after.data, null, before.width, before.height, { threshold: 0.1 });
}

function comment({ changed, added, removed, errors }) {
  const url = args['report-url'];
  const preview = args['preview-url'];
  const lines = [MARKER, '### Storybook preview', ''];
  if (preview) {
    lines.push(
      `[Open the demo](${preview}) (fake backend, scripted Claude sessions)` +
        (changed.length + added.length ? ` · [All changed shots](${url}/index.html)` : ''),
      '',
    );
  }
  if (!changed.length && !added.length && !removed.length && !errors.length) {
    lines.push('No visual changes compared with `main`.');
    return `${lines.join('\n')}\n`;
  }
  lines.push(`**${changed.length} changed, ${added.length} new, ${removed.length} removed** compared with \`main\`.`, '');
  const rows = [...changed, ...added];
  if (rows.length) {
    lines.push('| Story | Before | After |', '| --- | --- | --- |');
    for (const shot of rows.slice(0, COMMENT_ROWS)) {
      const img = (side) => `<a href="${url}/${side}/${shot.key}.png"><img src="${url}/${side}/${shot.key}.png" width="360"></a>`;
      const before = changed.includes(shot) ? img('before') : '_new_';
      lines.push(`| ${shot.title} (${shot.theme}) | ${before} | ${img('after')} |`);
    }
    if (rows.length > COMMENT_ROWS) lines.push('', `+${rows.length - COMMENT_ROWS} more in the [contact sheet](${url}/index.html).`);
  }
  if (removed.length) lines.push('', `Removed: ${removed.map((key) => `\`${key}\``).join(', ')}`);
  if (errors.length) lines.push('', `Failed to render: ${errors.map((error) => `\`${error.key}\``).join(', ')}`);
  return `${lines.join('\n')}\n`;
}

function contactSheet({ changed, added, removed, errors }) {
  const figure = (shot, side) => `<figure><figcaption>${side}</figcaption><img src="${side}/${shot.key}.png" loading="lazy"></figure>`;
  const section = (title, list, sides) =>
    list.length
      ? `<h2>${title} (${list.length})</h2>` +
        list
          .map(
            (shot) =>
              `<div class="shot"><h3>${escapeHtml(shot.title)} <small>${shot.theme}</small></h3>` +
              `<div class="pair">${sides.map((side) => figure(shot, side)).join('')}</div></div>`,
          )
          .join('')
      : '';
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Storybook changes</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 1rem; }
  .pair { display: flex; gap: 1rem; flex-wrap: wrap; }
  figure { margin: 0; } img { width: 640px; max-width: 100%; border: 1px solid #ccc; }
  h3 { font-size: 1rem; margin: 1.5rem 0 0.5rem; } small { color: #666; font-weight: normal; }
</style></head><body>
<h1>Storybook changes</h1>
${section('Changed', changed, ['before', 'after'])}
${section('New', added, ['after'])}
${removed.length ? `<h2>Removed (${removed.length})</h2><ul>${removed.map((key) => `<li>${escapeHtml(key)}</li>`).join('')}</ul>` : ''}
${errors.length ? `<h2>Failed to render (${errors.length})</h2><ul>${errors.map((error) => `<li>${escapeHtml(error.key)}: ${escapeHtml(error.message.split('\n')[0])}</li>`).join('')}</ul>` : ''}
</body></html>
`;
}

function listPngs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith('.png'))
    .map((file) => file.slice(0, -'.png'.length));
}

function copy(from, to) {
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

function escapeHtml(text) {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

// Serves `root` under the absolute path `prefix`, the base path the site was built for.
function serve(root, prefix) {
  const types = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.ico': 'image/x-icon',
  };
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!path.startsWith(prefix)) return void res.writeHead(404).end();
    let file = normalize(join(root, path.slice(prefix.length)));
    if (!file.startsWith(root)) return void res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((ready) => server.listen(0, '127.0.0.1', () => ready(server)));
}
