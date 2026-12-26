'use client';

import { cx, initials as makeInitials, languageShort, outcomeLabel, outcomeTone, reasonLabel, reasonTone } from '@/lib/format';

export function Avatar({
  name,
  size = 'md',
  tone = 'green',
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'green' | 'sand' | 'blue' | 'coral' | 'violet';
}) {
  return (
    <span className={`avatar avatar-${size} avatar-${tone}`} aria-hidden="true">
      {makeInitials(name)}
    </span>
  );
}

export function toneForBrand(brand: string): 'green' | 'sand' | 'blue' | 'coral' | 'violet' {
  const tones = ['green', 'sand', 'blue', 'coral', 'violet'] as const;
  let h = 0;
  for (let i = 0; i < brand.length; i++) h = (h * 31 + brand.charCodeAt(i)) >>> 0;
  return tones[h % tones.length];
}

export function ReasonChip({ code, subtle = false }: { code: string; subtle?: boolean }) {
  return (
    <span className={`chip chip-${reasonTone(code)}${subtle ? ' chip-subtle' : ''}`}>
      <span className="chip-dot" />
      {reasonLabel(code)}
    </span>
  );
}

export function OutcomeBadge({ outcome, stage }: { outcome: string | null | undefined; stage?: string }) {
  if (!outcome) {
    return (
      <span className="badge badge-blue">
        <span className="badge-dot" />
        {stage === 'handoff' ? 'With ops' : stage === 'awaiting_confirmation' ? 'Confirming' : 'Active'}
      </span>
    );
  }
  const tone = outcomeTone(outcome);
  return (
    <span className={`badge badge-${tone}`}>
      <span className="badge-dot" />
      {outcomeLabel(outcome)}
    </span>
  );
}

export function LangTag({ lang }: { lang: string }) {
  return (
    <span className="lang-tag" title={`Customer language: ${lang}`}>
      {languageShort(lang)}
    </span>
  );
}

export function SectionTitle({
  eyebrow,
  title,
  sub,
  right,
}: {
  eyebrow?: string;
  title: string;
  sub?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="section-title-row">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {right && <div className="section-title-right">{right}</div>}
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  const cls =
    status === 'succeeded'
      ? 'badge-green'
      : status === 'failed'
        ? 'badge-coral'
        : status === 'pending'
          ? 'badge-amber'
          : 'badge-slate';
  return <span className={`badge ${cls}`}>{status}</span>;
}

export function KeyCode({ value, className }: { value: string; className?: string }) {
  return (
    <code className={cx('key-code', className)} title={value}>
      {value}
    </code>
  );
}
