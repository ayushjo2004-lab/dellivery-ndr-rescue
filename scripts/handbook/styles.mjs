/** Print stylesheet for the handbook (A4 via headless Chrome CDP printToPDF). */
export const PRINT_CSS = `
:root {
  --forest: #0e3325;
  --forest-deep: #08241b;
  --forest-soft: #174a36;
  --leaf: #1c7a55;
  --leaf-soft: #e8f2ea;
  --lime: #c9ef6f;
  --ink: #1b2620;
  --muted: #5a6a60;
  --line: #d9d3c1;
  --line-soft: #e9e4d6;
  --cream: #f7f4e9;
  --cream-2: #fbf9f2;
  --amber: #a55a17;
  --red: #b42318;
}
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body {
  margin: 0;
  font-family: "Segoe UI", "Inter", "Helvetica Neue", Arial, sans-serif;
  font-size: 9.55pt;
  line-height: 1.45;
  color: var(--ink);
  background: #fff;
  font-kerning: normal;
}
p { margin: 0 0 5.4pt; orphans: 2; widows: 2; }
a { color: var(--leaf); text-decoration: none; border-bottom: 0.5pt solid rgba(28,122,85,0.32); overflow-wrap: anywhere; }
a:hover { color: var(--forest); }
strong { color: #10281d; font-weight: 650; }
em { font-style: italic; }
.xref { font-family: "Cascadia Mono", Consolas, monospace; font-size: 0.86em; color: #2c5b45; }
ul, ol { margin: 2pt 0 7pt; padding-left: 14pt; }
li { margin: 0 0 2.4pt; orphans: 2; widows: 2; }
li > ul, li > ol { margin: 2pt 0 1.5pt; }
hr { border: 0; border-top: 0.8pt solid var(--line-soft); margin: 11pt 0; }
blockquote {
  margin: 7pt 0 9pt;
  padding: 8pt 11pt 8pt 12pt;
  background: var(--cream);
  border-left: 3pt solid var(--leaf);
  border-radius: 0 4pt 4pt 0;
  font-size: 9.6pt;
  line-height: 1.48;
  break-inside: avoid;
}
blockquote p:last-child { margin-bottom: 0; }
code {
  font-family: "Cascadia Mono", Consolas, "SFMono-Regular", Menlo, monospace;
  font-size: 0.84em;
  color: #123c2c;
  background: #f1f3ec;
  border: 0.5pt solid #dce2d5;
  border-radius: 2.2pt;
  padding: 0.2pt 2.4pt;
  overflow-wrap: anywhere;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}
pre {
  margin: 5pt 0 9pt;
  padding: 7pt 9pt;
  background: #f5f7f1;
  border: 0.5pt solid #d9e0d3;
  border-left: 3pt solid var(--leaf);
  border-radius: 3pt;
  font-family: "Cascadia Mono", Consolas, "SFMono-Regular", Menlo, monospace;
  font-size: 7.9pt;
  line-height: 1.4;
  color: #163326;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  break-inside: avoid;
}
pre code { background: none; border: 0; padding: 0; font-size: inherit; color: inherit; }
pre.ascii-diagram {
  background: var(--forest);
  color: #e9f3df;
  border: 0;
  border-left: 3pt solid var(--lime);
  font-size: 6.35pt;
  line-height: 1.24;
  white-space: pre;
  overflow: hidden;
  padding: 9pt 10pt;
  border-radius: 5pt;
  margin: 6pt 0 10pt;
}
pre.ascii-diagram code { color: inherit; }
.checkbox { font-family: "Segoe UI Symbol", "Segoe UI", sans-serif; color: var(--leaf); font-size: 10pt; }

/* ------------------------------------------------------------------ tables */
table {
  width: 100%;
  border-collapse: collapse;
  margin: 4pt 0 9pt;
  font-size: 8.05pt;
  line-height: 1.36;
  break-inside: auto;
}
thead { display: table-header-group; }
th {
  background: var(--forest);
  color: #f2f6e8;
  text-align: left;
  font-weight: 600;
  padding: 4pt 5.4pt;
  border: 0.5pt solid #24503d;
  vertical-align: bottom;
  font-size: 0.96em;
  letter-spacing: 0.005em;
}
td {
  padding: 3.5pt 5.4pt;
  border: 0.5pt solid var(--line);
  vertical-align: top;
  overflow-wrap: anywhere;
}
tbody tr:nth-child(even) td { background: var(--cream-2); }
tr { break-inside: avoid; }
td code, th code { font-size: 0.9em; padding: 0 1.8pt; }
th code { background: rgba(255,255,255,0.13); border-color: rgba(255,255,255,0.16); color: #f4f8ec; }
table.cols-6 { font-size: 7.65pt; line-height: 1.32; }
table.cols-6 th, table.cols-6 td { padding: 3pt 4pt; }
table.cols-7 { font-size: 7.2pt; line-height: 1.3; }
table.cols-7 th, table.cols-7 td { padding: 2.8pt 3.4pt; }
table.cols-7 code, table.cols-6 code { font-size: 0.88em; }
table th:first-child, table td:first-child { min-width: 50pt; }
table.file-table th:first-child, table.file-table td:first-child { width: 22%; white-space: nowrap; }
table.file-table code { font-size: 0.8em; }

/* ------------------------------------------------------------------ cover */
.cover {
  position: relative;
  height: 10.36in;
  overflow: hidden;
  border-radius: 11pt;
  padding: 0.44in 0.46in 0.36in;
  color: #f3f2e4;
  background:
    radial-gradient(circle at 88% 6%, rgba(48,124,92,0.55) 0%, rgba(48,124,92,0) 40%),
    radial-gradient(circle at 0% 100%, rgba(201,239,111,0.10) 0%, rgba(201,239,111,0) 34%),
    linear-gradient(155deg, #0e3426 0%, #0a251b 55%, #071a13 100%);
  display: flex;
  flex-direction: column;
  break-after: page;
  page-break-after: always;
}
.cover::before {
  content: "";
  position: absolute;
  width: 5.6in;
  height: 5.6in;
  right: -2.1in;
  bottom: -2.2in;
  border-radius: 50%;
  border: 0.9pt solid rgba(201,239,111,0.30);
  box-shadow: 0 0 0 0.5in rgba(201,239,111,0.045), 0 0 0 1.05in rgba(201,239,111,0.03);
}
.cover::after {
  content: "";
  position: absolute;
  top: 0.5in;
  right: 0.45in;
  width: 1.9in;
  height: 1.1in;
  background-image: radial-gradient(rgba(201,239,111,0.42) 0.8pt, transparent 0.9pt);
  background-size: 11pt 11pt;
  opacity: 0.55;
}
.cover > * { position: relative; z-index: 1; }
.cover-top { display: flex; align-items: center; justify-content: space-between; }
.lockup { display: flex; align-items: center; gap: 9pt; }
.lockup-mark {
  width: 26pt; height: 26pt; border-radius: 8pt; background: var(--lime);
  display: flex; align-items: center; justify-content: center; color: #0b2a1e;
}
.lockup-mark svg { width: 16pt; height: 16pt; }
.lockup-name { font-size: 15pt; font-weight: 750; letter-spacing: -0.02em; color: #f6f6e8; line-height: 1; }
.lockup-sub { font-size: 6.4pt; font-weight: 700; letter-spacing: 0.2em; color: var(--lime); margin-top: 3pt; }
.cover-chip {
  font-size: 7pt; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase;
  color: #e5efdc; border: 0.6pt solid rgba(255,255,255,0.28); border-radius: 20pt; padding: 4.5pt 9pt;
  background: rgba(255,255,255,0.05);
}
.cover-kicker { display: flex; align-items: center; gap: 6pt; margin-top: 0.42in; font-size: 7.6pt; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: var(--lime); }
.cover-kicker .dot { width: 5.5pt; height: 5.5pt; border-radius: 50%; background: var(--lime); display: inline-block; }
.cover-title {
  margin: 12pt 0 0;
  font-size: 45pt;
  line-height: 1.0;
  letter-spacing: -0.035em;
  font-weight: 740;
  color: #f7f6e9;
  max-width: 6.2in;
}
.cover-title em { display: block; font-family: Georgia, "Times New Roman", serif; font-style: italic; font-weight: 400; color: var(--lime); letter-spacing: -0.02em; font-size: 47pt; margin-top: 3pt; }
.cover-lede { margin: 16pt 0 0; max-width: 5.45in; font-size: 11.2pt; line-height: 1.52; color: #cbd9cb; }
.cover-points { list-style: none; margin: 21pt 0 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 7pt 16pt; max-width: 6.3in; }
.cover-points li { display: flex; gap: 7pt; font-size: 9.1pt; line-height: 1.38; color: #e6efe3; margin: 0; }
.cover-points .tick { flex: 0 0 auto; width: 11pt; height: 11pt; border-radius: 50%; background: rgba(201,239,111,0.16); color: var(--lime); display: flex; align-items: center; justify-content: center; font-size: 7pt; font-weight: 800; margin-top: 1pt; }
.cover-spacer { flex: 1; }
.cover-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10pt; padding: 12pt 0 12pt; border-top: 0.6pt solid rgba(255,255,255,0.16); }
.cover-stat .num { font-size: 21pt; font-weight: 730; color: var(--lime); letter-spacing: -0.025em; line-height: 1.05; }
.cover-stat .lbl { font-size: 6.9pt; letter-spacing: 0.1em; text-transform: uppercase; color: #a9c2b2; font-weight: 650; margin-top: 3pt; line-height: 1.3; }
.cover-foot { display: flex; justify-content: space-between; gap: 14pt; border-top: 0.6pt solid rgba(255,255,255,0.16); padding-top: 9pt; font-size: 7.8pt; color: #b9cdbd; line-height: 1.5; }
.cover-foot a { color: #ecf4e3; border-bottom: 0; }
.cover-foot strong { color: #f4f6e8; }

/* ------------------------------------------------------------- contents */
.toc { position: relative; break-after: page; page-break-after: always; }
.eyebrow { font-size: 7.4pt; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--leaf); margin-bottom: 4pt; }
.toc h1 { margin: 0; font-size: 31pt; letter-spacing: -0.03em; line-height: 1.05; color: var(--forest); }
.toc-intro { margin: 7pt 0 15pt; max-width: 5.9in; font-size: 10pt; line-height: 1.5; color: #44564b; }
.toc-list { display: flex; flex-direction: column; }
.toc-row { display: flex; align-items: baseline; gap: 8pt; padding: 6.2pt 0 5pt; border-bottom: 0.6pt solid var(--line-soft); color: var(--ink); border-bottom-color: var(--line-soft); }
.toc-kicker { flex: 0 0 56pt; font-size: 7.1pt; font-weight: 750; letter-spacing: 0.09em; text-transform: uppercase; color: var(--leaf); }
.toc-main { flex: 0 1 auto; }
.toc-title { display: block; font-size: 10.6pt; font-weight: 680; color: var(--forest); line-height: 1.25; letter-spacing: -0.01em; }
.toc-desc { display: block; font-size: 7.7pt; color: var(--muted); line-height: 1.3; margin-top: 1pt; }
.toc-dots { flex: 1 1 18pt; border-bottom: 0.9pt dotted #b9b3a0; transform: translateY(-2.5pt); min-width: 14pt; }
.toc-page { flex: 0 0 17pt; text-align: right; font-weight: 700; font-size: 9.2pt; color: var(--forest); font-variant-numeric: tabular-nums; }
.toc-foot { display: grid; grid-template-columns: 1.25fr 1fr; gap: 9pt; margin-top: 16pt; }
.toc-path { margin-top: 15pt; padding-top: 10pt; border-top: 0.7pt solid var(--line-soft); }
.toc-path h2 { margin: 0 0 5pt; font-size: 12.5pt; letter-spacing: -0.015em; color: var(--forest); }
.toc-path ol { margin: 0; padding-left: 14pt; columns: 2; column-gap: 22pt; font-size: 8.9pt; line-height: 1.45; }
.toc-path li { margin: 0 0 4pt; break-inside: avoid; }
.toc-path code { font-size: 8.1pt; }

/* ---------------------------------------------------------------- callouts */
.callout {
  background: var(--cream);
  border: 0.6pt solid var(--line);
  border-left: 3pt solid var(--leaf);
  border-radius: 0 5pt 5pt 0;
  padding: 8pt 10pt 7pt;
  margin: 7pt 0 9pt;
  break-inside: avoid;
}
.callout.dark { background: var(--forest); color: #eaf1e2; border-color: var(--forest); border-left-color: var(--lime); }
.callout.dark strong { color: #f7f6e9; }
.callout.dark a { color: var(--lime); border-bottom-color: rgba(201,239,111,0.4); }
.callout-title { font-size: 7.2pt; font-weight: 750; letter-spacing: 0.11em; text-transform: uppercase; color: var(--leaf); margin-bottom: 3pt; }
.callout.dark .callout-title { color: var(--lime); }
.callout p { margin-bottom: 4pt; font-size: 9pt; }
.callout ul, .callout ol { margin-bottom: 2pt; font-size: 9pt; }
.callout > :last-child { margin-bottom: 0; }

/* ------------------------------------------------------------------- parts */
.part { position: relative; break-before: page; page-break-before: always; }
.pdf-marker { position: absolute; top: 0; right: 0; font-size: 4pt; line-height: 1; color: #ffffff; letter-spacing: 0; }
.part-head { border-bottom: 1.3pt solid var(--forest); padding-bottom: 7pt; margin-bottom: 9pt; }
.part-kicker { display: flex; align-items: center; gap: 7pt; margin-bottom: 5pt; }
.chip {
  display: inline-block; background: var(--forest); color: #f1f6e9; font-size: 7.1pt; font-weight: 700;
  letter-spacing: 0.1em; text-transform: uppercase; padding: 2.6pt 7pt; border-radius: 20pt; white-space: nowrap;
}
.part-badge { font-size: 7.2pt; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--leaf); }
.part-title { margin: 0; font-size: 25pt; line-height: 1.08; letter-spacing: -0.028em; color: var(--forest); font-weight: 720; }
.part-title em { font-family: Georgia, "Times New Roman", serif; font-style: italic; font-weight: 400; color: var(--leaf); letter-spacing: -0.02em; }
.part-sub { margin: 4.5pt 0 0; max-width: 6.7in; font-size: 9.6pt; line-height: 1.48; color: #4c5e53; }
.part-body h2 {
  font-size: 13pt; line-height: 1.22; letter-spacing: -0.018em; color: var(--forest);
  margin: 15pt 0 5pt; padding-bottom: 2.6pt; border-bottom: 0.9pt solid var(--line);
  break-after: avoid; page-break-after: avoid;
}
.part-body h3 { font-size: 10.5pt; line-height: 1.3; color: var(--leaf); margin: 11pt 0 3pt; break-after: avoid; page-break-after: avoid; }
.part-body h4 { font-size: 9.6pt; margin: 9pt 0 3pt; color: var(--forest); break-after: avoid; }
.part-body h2 + p, .part-body h3 + p { margin-top: 0; }
.part-body > :first-child { margin-top: 0; }

/* Discovery must fit within two printed pages */
.compact .part-head { padding-bottom: 5pt; margin-bottom: 6pt; }
.compact .part-title { font-size: 21pt; }
.compact .part-sub { font-size: 8.7pt; margin-top: 2.5pt; }
.compact .part-body { font-size: 8.15pt; line-height: 1.31; }
.compact .part-body h2 { font-size: 10.2pt; margin: 7pt 0 2.5pt; padding-bottom: 1.5pt; }
.compact .part-body p { margin-bottom: 3.2pt; }
.compact .part-body ul, .compact .part-body ol { margin: 1pt 0 4pt; padding-left: 12pt; }
.compact .part-body li { margin-bottom: 0.8pt; }
.compact .part-body table { font-size: 7.05pt; line-height: 1.24; margin: 2pt 0 4.6pt; }
.compact .part-body th { padding: 2.3pt 3.6pt; }
.compact .part-body td { padding: 2.1pt 3.6pt; }
.compact .part-body td:first-child { min-width: 26pt; }
.compact .part-body code { font-size: 0.86em; padding: 0 1.4pt; }
.keep { break-inside: avoid; page-break-inside: avoid; }

/* Dense variant — compact tables and spacing for long reference sequences */
.dense .part-body { font-size: 9.05pt; line-height: 1.38; }
.dense .part-body p { margin-bottom: 4.6pt; }
.dense .part-body h2 { font-size: 12.2pt; margin: 11pt 0 4pt; }
.dense .part-body h3 { font-size: 10.2pt; margin: 9pt 0 2.5pt; }
.dense .part-body ul, .dense .part-body ol { margin: 2pt 0 5pt; }
.dense .part-body li { margin-bottom: 1.6pt; }
.dense .part-body table { font-size: 7.25pt; line-height: 1.27; margin: 3pt 0 5pt; }
.dense .part-body th { padding: 2.5pt 4pt; }
.dense .part-body td { padding: 2.15pt 4pt; }
.dense .part-body blockquote { font-size: 9.05pt; line-height: 1.42; margin: 5pt 0 7pt; padding: 7pt 10pt; }
table.theme-table td:first-child, table.theme-table th:first-child { white-space: nowrap; }
table.hook-table th:nth-child(1), table.hook-table td:nth-child(1) { width: 20%; }
table.hook-table th:nth-child(2), table.hook-table td:nth-child(2) { width: 20%; }
table.hook-table th:nth-child(3), table.hook-table td:nth-child(3) { width: 29%; }

/* ------------------------------------------------------------------- stats */
.stat-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7pt; margin: 10pt 0 12pt; }
.stat-grid.four { grid-template-columns: repeat(4, 1fr); }
.stat {
  background: var(--cream); border: 0.6pt solid var(--line); border-radius: 6pt;
  padding: 8pt 10pt 8pt; break-inside: avoid;
}
.stat.dark { background: linear-gradient(150deg, #123e2c 0%, #0b2a1e 100%); border-color: #0b2a1e; color: #eaf2e3; }
.stat .lbl { font-size: 6.9pt; font-weight: 750; letter-spacing: 0.11em; text-transform: uppercase; color: var(--leaf); margin-bottom: 2pt; }
.stat.dark .lbl { color: var(--lime); }
.stat .num { font-size: 20pt; font-weight: 730; letter-spacing: -0.028em; line-height: 1.06; color: var(--forest); }
.stat.dark .num { color: var(--lime); }
.stat .sub { font-size: 7.9pt; line-height: 1.36; color: #42544a; margin-top: 3pt; }
.stat.dark .sub { color: #b7cbbc; }

/* ---------------------------------------------------------------- columns */
.cols-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14pt; align-items: start; }
.cols-2.wide-left { grid-template-columns: 1.35fr 1fr; }
.cols-2.wide-right { grid-template-columns: 0.8fr 1.2fr; }
.cols-2 > div > :first-child { margin-top: 0; }
.mini-h { font-size: 7pt; font-weight: 750; letter-spacing: 0.11em; text-transform: uppercase; color: var(--leaf); margin: 0 0 4pt; }
.lead { font-size: 10.6pt; line-height: 1.52; color: #33473c; margin-bottom: 8pt; }
.muted { color: var(--muted); }
.small { font-size: 8.2pt; }
.center { text-align: center; }
.nowrap { white-space: nowrap; }
.newpage { break-before: page; page-break-before: always; }

/* ------------------------------------------------------------------- tour */
.shot { margin: 0 0 11pt; break-inside: avoid; }
.shot-frame {
  border: 0.7pt solid var(--line); border-radius: 7pt; overflow: hidden; background: #f4f1e9;
  box-shadow: 0 5pt 14pt rgba(14, 51, 37, 0.10);
}
.shot-frame img { display: block; width: 100%; height: auto; }
.shot figcaption { margin-top: 6pt; font-size: 8.6pt; line-height: 1.44; color: #3b4e43; }
.shot figcaption strong { color: var(--forest); }
.tour-page { break-before: page; page-break-before: always; }
.tour-fig { margin-bottom: 8pt; }
.tour-fig .shot-frame { text-align: center; break-inside: avoid; }
.tour-fig .shot-frame img {
  display: inline-block; width: auto; max-width: 100%; max-height: 6.45in; height: auto; vertical-align: top;
}
.tour-fig.hero .shot-frame img { max-height: 6.35in; }
.tour-fig.short .shot-frame img { max-height: 5.55in; }
.fig-label { display: inline-block; font-size: 6.8pt; font-weight: 750; letter-spacing: 0.1em; text-transform: uppercase; color: var(--leaf); margin-right: 5pt; }
.lookfor { columns: 2; column-gap: 16pt; margin: 8pt 0 10pt; padding: 0; list-style: none; }
.lookfor li { break-inside: avoid; margin: 0 0 4pt; padding-left: 11pt; position: relative; font-size: 8.6pt; line-height: 1.4; color: #34473c; }
.lookfor li::before { content: ""; position: absolute; left: 1pt; top: 4.2pt; width: 4.2pt; height: 4.2pt; border-radius: 1.2pt; background: var(--leaf); }
.lookfor b { color: var(--forest); font-weight: 650; }
.tall-strip { display: grid; grid-template-columns: 0.62fr 1fr; gap: 16pt; align-items: start; }
.phone-tall img { display: block; width: 100%; border-radius: 10pt; border: 0.7pt solid var(--line); box-shadow: 0 5pt 14pt rgba(14, 51, 37, 0.12); }
.phone-shot { width: 1.72in; margin: 0 auto; }

/* ---------------------------------------------------------------- results */
.bars { display: flex; flex-direction: column; gap: 5.2pt; margin: 6pt 0 9pt; }
.bar-row { display: grid; grid-template-columns: 92pt 34pt 1fr 58pt; align-items: center; gap: 6pt; font-size: 8.3pt; line-height: 1.25; }
.bar-label { font-weight: 600; color: #263c30; }
.bar-count { color: var(--muted); font-variant-numeric: tabular-nums; text-align: right; padding-right: 3pt; }
.bar-track { height: 7.5pt; border-radius: 8pt; background: #e7ebdf; overflow: hidden; }
.bar-fill { height: 100%; border-radius: 8pt; background: linear-gradient(90deg, #1a7351 0%, #2a9469 100%); }
.bar-fill.lime { background: linear-gradient(90deg, #8fbf3f 0%, #c9ef6f 100%); }
.acc { font-weight: 700; color: var(--forest); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; font-size: 7.8pt; }
.acc .pill { display: inline-block; background: #e6f2e8; color: #145b3e; border-radius: 10pt; padding: 1pt 5pt; font-size: 7.2pt; }
.cost-flow { display: grid; grid-template-columns: 1fr 12pt 1fr 12pt 1fr 12pt 1.1fr; align-items: stretch; gap: 2pt; margin: 7pt 0 10pt; }
.cost-card { background: var(--cream); border: 0.6pt solid var(--line); border-radius: 6pt; padding: 8pt 8pt 7pt; text-align: center; break-inside: avoid; }
.cost-card.dark { background: var(--forest); border-color: var(--forest); color: #e9f1e2; }
.cost-card .k { font-size: 6.6pt; font-weight: 750; letter-spacing: 0.1em; text-transform: uppercase; color: var(--leaf); }
.cost-card.dark .k { color: var(--lime); }
.cost-card .v { font-size: 15pt; font-weight: 730; letter-spacing: -0.02em; color: var(--forest); margin: 2pt 0 1pt; }
.cost-card.dark .v { color: var(--lime); }
.cost-card .s { font-size: 7.2pt; line-height: 1.3; color: #4b5d52; }
.cost-card.dark .s { color: #b9cdbd; }
.cost-op { display: flex; align-items: center; justify-content: center; font-size: 12pt; font-weight: 700; color: var(--leaf); }
.legend { display: flex; gap: 12pt; font-size: 7.6pt; color: var(--muted); margin-top: -3pt; }
.legend span { display: inline-flex; align-items: center; gap: 4pt; }
.legend i { width: 7pt; height: 7pt; border-radius: 2pt; background: var(--leaf); display: inline-block; }

/* ------------------------------------------------------------ verification */
.ok { color: #14613f; font-weight: 700; white-space: nowrap; }
.warn { color: var(--amber); font-weight: 700; }
.bad { color: var(--red); font-weight: 700; }
.kv { display: grid; grid-template-columns: 104pt 1fr; gap: 3.5pt 10pt; margin: 4pt 0 9pt; }
.kv dt { font-size: 7.2pt; font-weight: 750; letter-spacing: 0.09em; text-transform: uppercase; color: var(--leaf); padding-top: 1pt; }
.kv dd { margin: 0; font-size: 8.9pt; line-height: 1.42; overflow-wrap: anywhere; }
ol.limits { margin: 5pt 0 9pt; padding-left: 15pt; font-size: 9.15pt; line-height: 1.5; }
ol.limits li { margin-bottom: 7pt; }
ol.limits li > :last-child { margin-bottom: 0; }

/* ------------------------------------------------------------ repo layout */
.repo-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4.5pt 11pt; margin: 5pt 0 8pt; }
.repo-item {
  border: 0.55pt solid var(--line); border-radius: 4.5pt; background: var(--cream-2);
  padding: 4pt 6pt 3.6pt; break-inside: avoid;
}
.repo-item code { display: inline-block; font-size: 7.5pt; font-weight: 700; color: var(--forest); background: #edf2e8; border-color: #d7e0d2; padding: 0.4pt 3pt; }
.repo-item span { display: block; margin-top: 2pt; font-size: 7.45pt; line-height: 1.34; color: #405248; }

/* --------------------------------------------------------------- back cover */
.backcover {
  position: relative; height: 10.36in; overflow: hidden; border-radius: 11pt;
  padding: 0.52in 0.5in 0.4in;
  background:
    radial-gradient(circle at 12% 10%, rgba(56,135,101,0.5) 0%, rgba(56,135,101,0) 42%),
    linear-gradient(160deg, #0d3023 0%, #0a241a 60%, #071911 100%);
  color: #edf3e5; display: flex; flex-direction: column;
  break-before: page; page-break-before: always;
}
.backcover::before {
  content: ""; position: absolute; width: 4.6in; height: 4.6in; left: -1.8in; top: -1.6in; border-radius: 50%;
  border: 0.9pt solid rgba(201,239,111,0.28); box-shadow: 0 0 0 0.42in rgba(201,239,111,0.04);
}
.backcover > * { position: relative; z-index: 1; }
.backcover .eyebrow { color: var(--lime); }
.backcover h2 { margin: 0 0 12pt; font-size: 33pt; line-height: 1.04; letter-spacing: -0.035em; font-weight: 720; color: #f7f6e9; max-width: 5.8in; }
.backcover h2 em { display: block; font-family: Georgia, "Times New Roman", serif; font-style: italic; font-weight: 400; color: var(--lime); }
.backcover p { font-size: 10.3pt; line-height: 1.55; color: #c7d8c8; max-width: 5.3in; }
.back-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 9pt; margin-top: 18pt; }
.back-card { background: rgba(255,255,255,0.055); border: 0.6pt solid rgba(255,255,255,0.15); border-radius: 7pt; padding: 10pt 12pt; }
.back-card .k { font-size: 6.9pt; font-weight: 750; letter-spacing: 0.12em; text-transform: uppercase; color: var(--lime); margin-bottom: 3pt; }
.back-card .v { font-size: 9.4pt; line-height: 1.45; color: #eef4e6; overflow-wrap: anywhere; }
.back-card a { color: #f2f6e9; border-bottom: 0.5pt solid rgba(201,239,111,0.4); }
.back-spacer { flex: 1; }
.back-foot { border-top: 0.6pt solid rgba(255,255,255,0.16); padding-top: 10pt; display: flex; justify-content: space-between; gap: 14pt; font-size: 7.8pt; line-height: 1.5; color: #a9c1b2; }
.blockquote-inline { font-family: Georgia, "Times New Roman", serif; font-style: italic; font-size: 13pt; line-height: 1.4; color: #f0f4e4; margin: 16pt 0 0; max-width: 5.6in; }
.blockquote-inline span { display: block; font-family: "Segoe UI", Arial, sans-serif; font-style: normal; font-size: 7.4pt; letter-spacing: 0.1em; text-transform: uppercase; color: #a9c1b2; margin-top: 6pt; }
`;
