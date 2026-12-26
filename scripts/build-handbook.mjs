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
  storeKind: 'blob',
  smokeHtml: '<span class="warn">17 / 18 checks</span> — the single failing check is the TMS sandbox write (upstream POST 500 during verification). The failed write-back is recorded and handed to ops. Running the same smoke against the local fault-injecting mock TMS passes 18/18.',
  storeHtml: '<span class="ok">Vercel Blob (private)</span> — store <code>dellivery-ndr-kv</code> (iad1) is attached to the project and <code>BLOB_READ_WRITE_TOKEN</code> is present in Production, Preview and Development. Persistence verified locally and live: conversations, reminders, ops metrics and voice tasks are shared across lambdas and survive cold starts.',
  cronHtml: '<span class="warn">Daily</span> at <code>0 0 * * *</code> (Hobby limit). Add a free external scheduler every 5–15 min, or upgrade the plan, for production reminders.',
  gitHtml: '<span class="warn">Manual CLI deploys</span> — GitHub auto-deploy needs a GitHub Login Connection on the Vercel account.',
  store: 'Production uses the Vercel Blob KV driver (<code>store: "blob"</code>): the whole KV namespace lives in the private blob <code>ndr/rescue-kv-state.json</code> in store <code>dellivery-ndr-kv</code> (iad1), authenticated by <code>BLOB_READ_WRITE_TOKEN</code>. Cross-lambda persistence was verified live — conversations, reminders, ops metrics and voice tasks are shared across lambdas and survive cold starts. Upstash Redis REST remains an optional alternative driver; no account-owner action is pending.',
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
    id: 'part-checklist',
    num: 'Part V',
    badge: 'M1–M6 · G1–G2 · Bonus · 100 + 30 points',
    title: 'Evaluation checklist',
    sub: 'The evaluator’s map from every requirement in the brief to the code, endpoint, test or report that proves it — plus the hook contract, test map and smoke run.',
    file: 'docs/evaluation-checklist.md',
  }),
  mdPart({
    id: 'part-walkthrough',
    num: 'Part VI',
    badge: 'The three review-panel questions',
    title: 'Walkthrough answers',
    sub: 'Why a wrong reschedule is structurally prevented, what was deliberately left out of the five-day build, and exactly what week 1 measures.',
    file: 'docs/walkthrough-notes.md',
    dense: true,
  }),
  mdPart({
    id: 'part-deployment',
    num: 'Part VII',
    badge: 'Local · Vercel · Blob · Cron · Outage runbook',
    title: 'Deployment & operations runbook',
    sub: 'Running locally, the live Vercel deployment, durable storage, scheduling, seeding, verification and what to do when the TMS has an outage.',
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
<meta name="description" content="Dellivery NDR Rescue handbook: discovery, architecture, product tour, evaluation results, checklist, walkthrough answers and deployment runbook.">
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
