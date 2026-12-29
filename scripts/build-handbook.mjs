#!/usr/bin/env node
/**
 * Builds docs/handbook.html — the print-ready handbook assembled from the
 * Markdown docs, the committed evaluation report and the product screenshots.
 *
 *   node scripts/build-handbook.mjs
 *   node scripts/build-handbook.mjs --toc-pages <json file: section id -> page number>
 *
 * Print it with `node scripts/print-handbook.cjs` (headless Chrome via CDP).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderBlocks, stripLeadingH1, extractH2 } from './handbook/markdown.mjs';
import { PRINT_CSS } from './handbook/styles.mjs';
import { LIVE_URL, GITHUB_URL, PRINT_DATE, renderCover, renderToc, renderExec } from './handbook/front.mjs';
import {
  renderTour,
  renderResults,
  renderAppendixApi,
  renderAppendixRepo,
  renderAppendixVerify,
  renderBackCover,
} from './handbook/extras.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

// Status shown in Appendix C. Keep this in sync with the final verification run.
const STATUS = {
  storeKind: 'postgres',
  smokeHtml: '<span class="ok">18 / 18 checks pass</span> — live production smoke against the alias on 29 Dec 2026, including a confirmed idempotent TMS write-back, STOP opt-out, reminder clock, ops metrics, voice queue and eval report.',
  storeHtml: '<span class="ok">Neon Postgres (Vercel Marketplace)</span> — resource <code>dellivery-ndr-db</code> is connected to the project and the integration set <code>DATABASE_URL</code> / <code>POSTGRES_URL</code> in Production, Preview and Development; tables <code>ndr_kv</code> and <code>ndr_kv_set</code> are created lazily. Persistence verified live: conversations, confirmed write-backs, reminders, ops metrics and demo/eval state are shared across lambdas and survive cold starts.',
  cronHtml: '<span class="warn">Daily</span> at <code>0 0 * * *</code> (Hobby limit). Add a free external scheduler every 5–15 min, or upgrade the plan, for production reminders.',
  gitHtml: '<span class="warn">Manual CLI deploys</span> — GitHub auto-deploy needs a GitHub Login Connection on the Vercel account.',
  store: 'Production uses the Neon Postgres KV driver (<code>store: "postgres"</code>): the namespace lives in tables <code>ndr_kv</code> and <code>ndr_kv_set</code> in the Marketplace resource <code>dellivery-ndr-db</code>, queried over Neon’s stateless HTTP driver with <code>DATABASE_URL</code>. It replaced the original private Vercel Blob store (<code>dellivery-ndr-kv</code>), which was suspended on 26 Dec 2026 after its quota was exceeded; the Blob driver remains as an optional fallback and Upstash Redis REST remains an optional alternative. Cross-lambda persistence was verified live on 29 Dec 2026 — conversations, write-backs, reminders, ops metrics and voice tasks are shared across lambdas and survive cold starts.',
  cron: '<code>vercel.json</code> schedules <code>/api/cron/tick</code> daily at 00:00 UTC for the daily sweep; add a free external scheduler (cron-job.org, GitHub Actions) every 5–15 minutes for real 30-minute reminders.',
  git: 'Production deploys are manual via Vercel CLI. Connect GitHub under Vercel Account → Settings → Connections to enable auto-deploy on push.',
};

function argValue(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

let tocPages = {};
const tocFile = argValue('--toc-pages');
if (tocFile) {
  try {
    tocPages = JSON.parse(fs.readFileSync(path.resolve(tocFile), 'utf8'));
  } catch (err) {
    console.warn(`Could not read --toc-pages file (${tocFile}): ${err.message}`);
  }
}

const report = JSON.parse(read('data/eval_report.json'));
const readme = read('README.md');

function mdPart({ id, num, badge, title, sub, file, compact = false, dense = false }) {
  const raw = read(file);
  const body = renderBlocks(stripLeadingH1(raw));
  const cls = `part${compact ? ' compact' : ''}${dense ? ' dense' : ''}`;
  return `
<section class="${cls}" id="${id}">
  <span class="pdf-marker">@@${id}@@</span>
  <header class="part-head">
    <div class="part-kicker"><span class="chip">${num}</span><span class="part-badge">${badge}</span></div>
    <h1 class="part-title">${title}</h1>
    <p class="part-sub">${sub}</p>
  </header>
  <div class="part-body">${body}</div>
</section>`;
}

const parts = [
  renderCover(),
  renderToc(tocPages),
  renderExec(report),
  mdPart({
    id: 'part-discovery',
    num: 'Part I',
    badge: 'M1 · Discovery · 10 points · ≤ 2 printed pages',
    title: 'Discovery',
    sub: 'What the desk actually needs — distilled from the client brief and kick-off transcript, with the rules the TMS enforces, scope boundaries, risks and open questions.',
    file: 'docs/discovery.md',
    compact: true,
  }),
  mdPart({
    id: 'part-architecture',
    num: 'Part II',
    badge: 'System context · engine · TMS safety · privacy · trade-offs',
    title: 'Architecture',
    sub: 'How the system is put together, why each safety property holds, and where the deliberate boundaries are.',
    file: 'docs/architecture.md',
  }),
  renderTour(),
  renderResults(report),
  mdPart({
    id: 'part-deployment',
    num: 'Part V',
    badge: 'Vercel · Neon Postgres · Cron · Outage runbook',
    title: 'Deployment & operations runbook',
    sub: 'The live Vercel deployment, durable Neon Postgres storage, scheduling, seeding, verification and what to do when the TMS has an outage.',
    file: 'docs/deployment.md',
  }),
  renderAppendixApi(
    renderBlocks(extractH2(readme, 'API reference').replace(/^[\s\S]*?\n\n/, ''))
  ),
  renderAppendixRepo(),
  renderAppendixVerify(STATUS),
  renderBackCover(),
];

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dellivery NDR Rescue — Forward Deployed Engineer Handbook</title>
<meta name="author" content="Ayush Joshi">
<meta name="description" content="Dellivery NDR Rescue handbook: discovery, architecture, product tour, evaluation results, deployment and operations runbook.">
<meta name="dcterms.created" content="${PRINT_DATE}">
<style>${PRINT_CSS}</style>
</head>
<body>
<!--
  Generated by scripts/build-handbook.mjs. Edit the Markdown docs under docs/ or the
  templates in scripts/handbook/, then rebuild. Live: ${LIVE_URL} · Source: ${GITHUB_URL}
-->
${parts.join('\n')}
</body>
</html>
`;

const outFile = path.join(ROOT, 'docs', 'handbook.html');
fs.writeFileSync(outFile, html, 'utf8');
const markers = [...html.matchAll(/@@([a-z0-9-]+)@@/g)].map((m) => m[1]);
console.log(`Wrote ${path.relative(ROOT, outFile)} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
console.log(`Sections (${markers.length}): ${markers.join(', ')}`);
console.log(`TOC pages: ${Object.keys(tocPages).length ? JSON.stringify(tocPages) : '(not set yet)'}`);
