#!/usr/bin/env node
/**
 * Prints docs/handbook.html to docs/Dellivery-NDR-Rescue-Handbook.pdf using
 * headless Chrome over the DevTools protocol (so headers, footers, page numbers
 * and a tagged PDF outline are included).
 *
 *   node scripts/print-handbook.cjs                 # two-pass build + print (TOC gets page numbers)
 *   node scripts/print-handbook.cjs --no-build      # print the existing docs/handbook.html as-is
 *   node scripts/print-handbook.cjs --out some.pdf
 *
 * Requirements: Node 22+ (global WebSocket/fetch), Chrome or Edge, Python 3 with
 * pypdf for TOC page numbers (optional — without it the TOC shows dots).
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const LIVE_URL = 'https://dellivery-ndr-rescue-six-zeta.vercel.app';
const PRINT_DATE = '29 December 2026';

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return def;
  const next = process.argv[i + 1];
  return next === undefined || next.startsWith('--') ? true : next;
}
const hasFlag = (name) => process.argv.includes('--' + name);

const htmlFile = path.resolve(ROOT, String(arg('html', 'docs/handbook.html')));
const outFile = path.resolve(ROOT, String(arg('out', 'docs/Dellivery-NDR-Rescue-Handbook.pdf')));
const buildScript = path.join(__dirname, 'build-handbook.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ndr-handbook-'));
const draftPdf = path.join(tmp, 'draft.pdf');
const tocJson = path.join(tmp, 'toc-pages.json');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  const env = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
  const candidates = [
    env,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error('No Chrome/Edge found. Set CHROME_PATH.');
}

function runNode(args) {
  const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8' });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.status !== 0) throw new Error(`node ${args.join(' ')} exited with ${r.status}`);
}

function runPython(script, args) {
  const candidates = process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python'];
  for (const bin of candidates) {
    const r = spawnSync(bin, ['-c', script, ...args], { encoding: 'utf8' });
    if (r.status === 0) return r.stdout.trim();
    if (r.error && r.error.code === 'ENOENT') continue;
    const msg = (r.stderr || r.stdout || '').trim();
    if (msg) console.warn(`[python ${bin}] ${msg.split('\n').slice(-2).join(' ')}`);
    return null;
  }
  return null;
}

const MARKER_PY = `
import sys, json, re
reader = None
for mod in ('pypdf', 'PyPDF2'):
    try:
        reader = __import__(mod).PdfReader(sys.argv[1]); break
    except Exception as e:
        pass
if reader is None:
    sys.exit(3)
markers = {}
for i, page in enumerate(reader.pages, 1):
    try:
        text = page.extract_text() or ''
    except Exception:
        text = ''
    for m in re.findall(r'@@([a-z0-9-]+)@@', text):
        markers.setdefault(m, i)
print(json.dumps({'pages': len(reader.pages), 'markers': markers}))
`;

function inspectPdf(file) {
  const out = runPython(MARKER_PY, [file]);
  if (!out) return null;
  try {
    const parsed = JSON.parse(out.split('\n').pop());
    return parsed;
  } catch {
    return null;
  }
}

function headerFooter() {
  const header = `<div style="width:100%;font-size:7.5px;font-family:'Segoe UI',Arial,sans-serif;color:#7d8b80;padding:0 0.5in;display:flex;justify-content:space-between;align-items:center;">
    <span style="letter-spacing:0.09em;text-transform:uppercase;font-weight:600;">Dellivery NDR Rescue · Forward Deployed Engineer Handbook</span>
    <span>${PRINT_DATE} · v1.0</span>
  </div>`;
  const footer = `<div style="width:100%;font-size:7.5px;font-family:'Segoe UI',Arial,sans-serif;color:#7d8b80;padding:0 0.5in;display:flex;justify-content:space-between;align-items:center;">
    <span>${LIVE_URL.replace('https://', '')} · github.com/ayushjo2004-lab/dellivery-ndr-rescue</span>
    <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
  </div>`;
  return { header, footer };
}

async function printPdf(sourceHtml, destPdf) {
  const chrome = findChrome();
  const userDir = fs.mkdtempSync(path.join(tmp, 'chrome-'));
  const port = 9350 + Math.floor(Math.random() * 350);
  const proc = spawn(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  const cleanup = () => {
    try { proc.kill(); } catch {}
  };

  try {
    let version = null;
    for (let i = 0; i < 80; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/json/version`);
        if (r.ok) { version = await r.json(); break; }
      } catch {}
      await sleep(150);
    }
    if (!version) throw new Error('Chrome DevTools endpoint did not start');

    const ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    let seq = 0;
    const pending = new Map();
    const listeners = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
      } else if (msg.method) {
        for (const l of [...listeners]) {
          if (l.method === msg.method) { listeners.splice(listeners.indexOf(l), 1); l.resolve(msg.params); }
        }
      }
    });
    const send = (method, params = {}, sessionId) => {
      const id = ++seq;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
      });
    };
    const once = (method, timeoutMs = 45000) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout waiting for ' + method)), timeoutMs);
        listeners.push({ method, resolve: (p) => { clearTimeout(timer); resolve(p); } });
      });

    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (method, params = {}) => send(method, params, sessionId);
    await s('Page.enable');
    await s('Runtime.enable');
    await s('Emulation.setDeviceMetricsOverride', { width: 1200, height: 1600, deviceScaleFactor: 1, mobile: false });
    const loaded = once('Page.loadEventFired', 60000).catch(() => null);
    const url = pathToFileURL(sourceHtml).href;
    await s('Page.navigate', { url });
    await loaded;
    // Wait for images, fonts and layout to settle.
    for (let i = 0; i < 60; i++) {
      const r = await s('Runtime.evaluate', {
        expression: `(() => { const imgs = [...document.images]; return JSON.stringify({ ready: document.readyState, total: imgs.length, done: imgs.filter(i => i.complete && i.naturalWidth > 0).length, broken: imgs.filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src')) }); })()`,
        returnByValue: true,
      });
      const st = JSON.parse(r.result.value);
      if (st.ready === 'complete' && st.total === st.done && i > 1) {
        if (st.broken.length) console.warn('Broken images:', st.broken.join(', '));
        break;
      }
      await sleep(200);
    }
    await s('Runtime.evaluate', { expression: 'document.fonts && document.fonts.ready', awaitPromise: true });
    await sleep(500);

    const { header, footer } = headerFooter();
    const result = await s('Page.printToPDF', {
      landscape: false,
      displayHeaderFooter: true,
      printBackground: true,
      scale: 1,
      paperWidth: 8.27,
      paperHeight: 11.69,
      marginTop: 0.58,
      marginBottom: 0.58,
      marginLeft: 0.5,
      marginRight: 0.5,
      headerTemplate: header,
      footerTemplate: footer,
      preferCSSPageSize: false,
      generateTaggedPDF: true,
      generateDocumentOutline: true,
      transferMode: 'ReturnAsBase64',
    });
    fs.writeFileSync(destPdf, Buffer.from(result.data, 'base64'));
    ws.close();
  } finally {
    cleanup();
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  }
}

(async () => {
  if (typeof WebSocket === 'undefined') {
    throw new Error('This script needs Node 22+ (global WebSocket). Run scripts/build-handbook.mjs and print docs/handbook.html with headless Chrome instead.');
  }
  console.log(`Chrome: ${findChrome()}`);

  let finalDraft = htmlFile;
  if (!hasFlag('no-build')) {
    // Pass 1 — HTML without TOC page numbers, printed to a draft PDF.
    runNode([buildScript]);
    console.log('Printing draft PDF for TOC page numbers…');
    await printPdf(htmlFile, draftPdf);
    const info = inspectPdf(draftPdf);
    if (info && Object.keys(info.markers).length) {
      fs.writeFileSync(tocJson, JSON.stringify(info.markers, null, 2), 'utf8');
      console.log(`Draft: ${info.pages} pages; markers found: ${Object.keys(info.markers).length} (${JSON.stringify(info.markers)})`);
      // Pass 2 — rebuild with real page numbers, print the final PDF.
      runNode([buildScript, '--toc-pages', tocJson]);
      await printPdf(htmlFile, outFile);
    } else {
      console.warn('Could not read TOC markers (Python 3 + pypdf available?). Printing final PDF without TOC page numbers.');
      await printPdf(htmlFile, outFile);
    }
  } else {
    await printPdf(htmlFile, outFile);
  }

  const finalInfo = inspectPdf(outFile);
  const size = fs.statSync(outFile).size;
  console.log(`Wrote ${path.relative(process.cwd(), outFile)} — ${finalInfo ? finalInfo.pages + ' pages, ' : ''}${(size / 1024 / 1024).toFixed(2)} MB`);
  if (finalInfo && finalInfo.markers) {
    console.log('Section start pages:', JSON.stringify(finalInfo.markers));
  }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
})().catch((err) => {
  console.error('print-handbook failed:', err.message);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  process.exit(1);
});
