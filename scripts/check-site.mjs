#!/usr/bin/env node
// Pre-deploy guard: fails when placeholders leaked into dist/.
// ALLOW_PLACEHOLDER_URL=1 skips the placeholder checks for a local-only build.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.argv[2] ?? 'dist';
const allow = process.env.ALLOW_PLACEHOLDER_URL === '1';
const problems = [];

function read(rel) {
  const p = join(dist, rel);
  if (!existsSync(p)) {
    problems.push(`missing: ${rel}`);
    return '';
  }
  return readFileSync(p, 'utf8');
}

const index = read('index.html');
const robots = read('robots.txt');
const sitemap = read('sitemap.xml');
const privacy = read(join('privacy', 'index.html'));
const terms = read(join('terms', 'index.html'));
const welcome = read(join('welcome', 'index.html'));
const refund = read(join('refund-policy', 'index.html'));

for (const rel of ['og.png', 'favicon.svg', 'legal.css', join('privacy', 'index.html'), join('terms', 'index.html'), join('refund-policy', 'index.html'), join('welcome', 'index.html')]) {
  if (!existsSync(join(dist, rel))) problems.push(`missing: ${rel}`);
}

if (!allow) {
  for (const [name, text] of [
    ['index.html', index],
    ['robots.txt', robots],
    ['sitemap.xml', sitemap],
  ]) {
    if (/YOUR-USERNAME|example\.com/.test(text)) {
      problems.push(`${name}: placeholder URL (YOUR-USERNAME / example.com) — set VITE_SITE_URL in .env`);
    }
  }
  for (const [name, text] of [
    ['privacy/index.html', privacy],
    ['terms/index.html', terms],
    ['welcome/index.html', welcome],
    ['refund-policy/index.html', refund],
  ]) {
    if (/example\.com|wenguoxing@126\.com/.test(text)) {
      problems.push(`${name}: placeholder or stale contact email — replace it with wenguoxing@hotmail.com`);
    }
  }
}

if (/<link rel="canonical" href="\/?"/.test(index)) {
  problems.push('index.html: canonical is empty — set VITE_SITE_URL in .env');
}
if (/src="\/assets\/|href="\/assets\//.test(index)) {
  problems.push('index.html: absolute /assets/ path — vite base must be "./" for a project-page deploy');
}

// Paddle (and other payment / verification reviewers) require the site to link to its
// ToS, Privacy notice and Refund policy from the page HTML itself. The app footer is
// rendered client-side, so index.html must also carry static links that work without JS.
for (const legal of ['privacy/', 'terms/', 'refund-policy/']) {
  if (!index.includes(`href="./${legal}"`)) {
    problems.push(`index.html: missing static legal link to ${legal} (keep the <noscript> legal nav in index.html)`);
  }
}
if (problems.length > 0) {
  console.error('check:site FAILED:');
  for (const p of problems) console.error(`  - ${p}`);
  console.error('Fix the above, or run with ALLOW_PLACEHOLDER_URL=1 for a local-only build.');
  process.exit(1);
}
console.log(`check:site OK${allow ? ' (placeholder URL allowed)' : ''}`);
