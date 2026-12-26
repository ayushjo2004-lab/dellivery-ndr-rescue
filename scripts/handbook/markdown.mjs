/**
 * Tiny, dependency-free Markdown → HTML renderer for the project's own docs.
 * Supports: headings, paragraphs, GFM tables, nested lists (incl. task items),
 * fenced code blocks, blockquotes, horizontal rules, bold, inline code,
 * links/images and <https://…> autolinks. Mermaid blocks are replaced by
 * print-safe ASCII diagrams.
 */

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const XREF = [
  [/^(?:docs\/)?discovery\.md(#.*)?$/i, '#part-discovery'],
  [/^(?:docs\/)?architecture\.md(#.*)?$/i, '#part-architecture'],
  [/(?:docs\/)?evaluation-checklist\.md(#.*)?$/i, 'https://github.com/ayushjo2004-lab/dellivery-ndr-rescue/blob/main/docs/evaluation-checklist.md'],
  [/(?:docs\/)?walkthrough-notes\.md(#.*)?$/i, 'https://github.com/ayushjo2004-lab/dellivery-ndr-rescue/blob/main/docs/walkthrough-notes.md'],
  [/^(?:docs\/)?deployment\.md(#.*)?$/i, '#part-deployment'],
  [/^README\.md(#.*)?$/i, null],
];

const FLOW_DIAGRAM = ` CUSTOMERS / OPS                   VERCEL — NEXT.JS 16 (NODE RUNTIME)                 EXTERNAL
 ───────────────                   ─────────────────────────────────────────────────   ──────────────────

  /demo · WhatsApp chat  ──┐
  /api/eval/* (harness)  ──┼──►  Route handlers (Node runtime; TMS routes maxDuration 60)
  / (ops cockpit)        ──┘              │
                                          ▼
                                   service.ts ──► ConversationEngine (deterministic state machine)
                                          │              ├─ Safety: guard + PII redaction
                                          │              ├─ Templates (copy.ts) ─► customer reply
                                          │              └─ LLM fallback (sanitised classification only)
                                          ├──► Conversation store (Vercel Blob / Upstash / file / memory)
                                          ├──► Voice callback queue (masked phone only)
                                          └──► TmsClient ──► Dellivery TMS (GET + POST write-backs)

  Vercel Cron / external scheduler ──► GET|POST /api/cron/tick ──► tickDueConversations() ──► service.ts`;

const STATE_DIAGRAM = `                  persist pending record + deterministic key BEFORE the HTTP call
    [*] ──────────────────────────►  pending
                                       │
                TMS 2xx ───────────────┼───────────────────────────────────►  succeeded ──► [*]
                                       │
                5xx / timeout after ───┤
                retries (ambiguous)    ▼
                                   verifying ── GET shows intended state ──►  succeeded
                                       │        (verifiedAfterFailure = true; NO second POST)
                                       ├── GET shows NOT applied ──────────►  failed
                                       │
                deterministic 4xx ─────┘                                      │
                                                                              ▼
                                              ops "Retry write-back" (SAME key) ──►  pending`;

function diagramFor(code) {
  const head = code.trim().split('\n')[0].trim();
  if (head.startsWith('flowchart')) return FLOW_DIAGRAM;
  if (head.startsWith('stateDiagram')) return STATE_DIAGRAM;
  return code;
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  let inCode = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '`') {
      inCode = !inCode;
      cur += ch;
      continue;
    }
    if (ch === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function inline(text, sharedSlots) {
  const slots = sharedSlots || [];
  const put = (html) => {
    slots.push(html);
    return `\u0001${slots.length - 1}\u0002`;
  };
  let s = String(text);

  // 1) inline code — wrap URLs/paths after "/" so table cells break cleanly.
  s = s.replace(/`([^`]+)`/g, (_, code) => {
    const html = escapeHtml(code.replace(/\\\|/g, '|')).replace(/([/,;:])/g, '$1<wbr>');
    return put(`<code>${html}</code>`);
  });
  // 2) images
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => put(`<img alt="${escapeHtml(alt)}" src="${escapeHtml(src)}">`));
  // 3) links
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    const lab = inline(label, slots);
    if (/\.md(#.*)?$/i.test(href) || /^docs\//i.test(href)) {
      const hit = XREF.find(([re]) => re.test(href));
      if (hit && hit[1]) return put(`<a href="${hit[1]}">${lab}</a>`);
      return put(`<span class="xref">${lab}</span>`);
    }
    if (href.startsWith('#')) return put(`<a href="${escapeHtml(href)}">${lab}</a>`);
    if (/^(https?:|mailto:)/i.test(href)) return put(`<a href="${escapeHtml(href)}" rel="noreferrer">${lab}</a>`);
    return put(`<span class="xref">${lab}</span>`);
  });
  // 4) <https://…> autolinks and explicit line breaks
  s = s.replace(/<(https?:\/\/[^>\s]+)>/g, (_, url) => put(`<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`));
  s = s.replace(/<br\s*\/?>/gi, () => put('<br>'));
  // 5) escape remaining text
  s = escapeHtml(s);
  // 6) bold, then italic
  s = s.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*\n]+?)\*/g, '<em>$1</em>');
  // 7) restore placeholders
  s = s.replace(/\u0001(\d+)\u0002/g, (_, i) => slots[Number(i)]);
  return s;
}

const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const SEP_RE = /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/;

function isTableStart(lines, i) {
  if (i + 1 >= lines.length) return false;
  if (!lines[i].includes('|')) return false;
  return SEP_RE.test(lines[i + 1].trim());
}

function renderTable(rows, align, cols) {
  let cls = cols >= 6 ? ` cols-${Math.min(cols, 8)}` : '';
  if (/^theme$/i.test(String(rows[0][0] || '').trim())) cls += ' theme-table';
  if (cols === 4 && /method\s*&\s*path/i.test(String(rows[0][0] || ''))) cls += ' hook-table';
  if (cols === 2 && /^file$/i.test(String(rows[0][0] || '').trim())) cls += ' file-table';
  cls = cls ? ` class="${cls.trim()}"` : '';
  let h = `<table${cls}><thead><tr>`;
  rows[0].forEach((c, i) => {
    h += `<th${align[i] && align[i] !== 'left' ? ` style="text-align:${align[i]}"` : ''}>${inline(c)}</th>`;
  });
  h += '</tr></thead><tbody>';
  for (const r of rows.slice(1)) {
    h += '<tr>';
    for (let i = 0; i < cols; i++) {
      h += `<td${align[i] && align[i] !== 'left' ? ` style="text-align:${align[i]}"` : ''}>${inline(r[i] ?? '')}</td>`;
    }
    h += '</tr>';
  }
  return `${h}</tbody></table>`;
}

function parseTable(lines, start) {
  const rows = [splitRow(lines[start])];
  const align = splitRow(lines[start + 1]).map((c) => (/^:?-+:$/.test(c) ? 'center' : /-+:$/.test(c) ? 'right' : 'left'));
  let i = start + 2;
  while (i < lines.length && lines[i].trim() && lines[i].includes('|') && !/^\s*```/.test(lines[i])) {
    rows.push(splitRow(lines[i]));
    i++;
  }
  const cols = Math.max(...rows.map((r) => r.length));
  for (const r of rows) while (r.length < cols) r.push('');
  return { html: renderTable(rows, align, cols), next: i };
}

function collectList(lines, start) {
  const items = [];
  let i = start;
  let last = null;
  while (i < lines.length) {
    const line = lines[i];
    const m = LIST_RE.exec(line);
    if (m) {
      last = { indent: m[1].replace(/\t/g, '  ').length, ordered: /\d/.test(m[2]), num: parseInt(m[2], 10) || 1, text: m[3].trim() };
      items.push(last);
      i++;
      continue;
    }
    if (!line.trim()) {
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      if (j < lines.length && LIST_RE.test(lines[j])) {
        i = j;
        continue;
      }
      break;
    }
    if (last && /^\s{2,}\S/.test(line) && !/^```|^#{1,6}\s|^---+\s*$/.test(line.trim())) {
      last.text += ` ${line.trim()}`;
      i++;
      continue;
    }
    break;
  }
  return { items, next: i };
}

function renderItems(items) {
  let out = '';
  let i = 0;
  while (i < items.length) {
    const cur = items[i];
    const tag = cur.ordered ? 'ol' : 'ul';
    out += `<${tag}${cur.ordered && cur.num !== 1 ? ` start="${cur.num}"` : ''}>`;
    while (i < items.length && items[i].indent === cur.indent && items[i].ordered === cur.ordered) {
      let text = items[i].text;
      i++;
      const children = [];
      while (i < items.length && items[i].indent > cur.indent) {
        children.push(items[i]);
        i++;
      }
      let cb = '';
      if (/^\[[ xX]\]\s+/.test(text)) {
        const done = /^\[[xX]\]/.test(text);
        text = text.replace(/^\[[ xX]\]\s+/, '');
        cb = `<span class="checkbox">${done ? '☑' : '☐'}</span> `;
      }
      out += `<li>${cb}${inline(text)}${children.length ? renderItems(children) : ''}</li>`;
    }
    out += `</${tag}>`;
  }
  return out;
}

export function renderBlocks(md) {
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  let html = '';
  let i = 0;
  let headingSeq = 0;
  const heading = (level, text) => {
    const id = `h-${++headingSeq}`;
    return `<h${level} id="${id}">${inline(text)}</h${level}>`;
  };
  const startsBlock = (n) =>
    /^\s*```/.test(lines[n]) ||
    /^#{1,6}\s/.test(lines[n]) ||
    /^---+\s*$/.test(lines[n]) ||
    LIST_RE.test(lines[n]) ||
    /^>\s?/.test(lines[n]) ||
    isTableStart(lines, n);

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const fence = /^\s*```(\S*)/.exec(line);
    if (fence) {
      const lang = fence[1] || 'text';
      const code = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        code.push(lines[i].replace(/^ {1,3}/, ''));
        i++;
      }
      i++; // closing fence
      const body = code.join('\n');
      if (lang === 'mermaid') html += `<pre class="ascii-diagram">${escapeHtml(diagramFor(body))}</pre>`;
      else html += `<pre class="code"><code>${escapeHtml(body)}</code></pre>`;
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      html += heading(h[1].length, h[2].trim());
      i++;
      continue;
    }
    if (/^---+\s*$/.test(line)) {
      html += '<hr>';
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const quote = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      html += `<blockquote>${renderBlocks(quote.join('\n'))}</blockquote>`;
      continue;
    }
    if (isTableStart(lines, i)) {
      const t = parseTable(lines, i);
      html += t.html;
      i = t.next;
      continue;
    }
    if (LIST_RE.test(line)) {
      const l = collectList(lines, i);
      html += renderItems(l.items);
      i = l.next;
      continue;
    }
    const para = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() && !startsBlock(i)) {
      para.push(lines[i].trim());
      i++;
    }
    html += `<p>${inline(para.join(' '))}</p>`;
  }
  return html;
}

/** Drop the leading H1 (the handbook prints its own part header). */
export function stripLeadingH1(md) {
  return String(md).replace(/^\s*#\s+.*\n/, '');
}

/** Extract a level-2 section from a Markdown file (by exact heading text, case-insensitive). */
export function extractH2(md, title) {
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  const esc = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = lines.findIndex((l) => new RegExp(`^##\\s+${esc}\\s*$`, 'i').test(l));
  if (start < 0) throw new Error(`Section not found: ${title}`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start + 1, end).join('\n').replace(/\n---+\s*$/, '').trim();
}
