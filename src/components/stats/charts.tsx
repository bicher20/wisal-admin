'use client';

import { CheckCircleFilled, CloseCircleFilled, ExclamationCircleFilled } from '@ant-design/icons';
import { Empty, Tag, Typography } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { BRAND } from '@/lib/brand';
import { dayjs, fmtNumber, TZ } from '@/lib/format';
import type { Note, Row } from './api';

/**
 * Graphiques de l'écran Statistiques, en SVG simple (aucune bibliothèque) : courbe avec période comparée et info-bulle
 * au survol, listes à barres (façon Plausible), entonnoir, variation, note Core Web Vitals (icône + libellé, jamais la
 * couleur seule). Couleurs : jetons de la charte (lib/brand.ts).
 */

// ------------------------------------------------------------------ Variation par rapport à la période comparée

export function Delta({ value, previous, invert = false, suffix }: { value: number; previous: number | null | undefined; invert?: boolean; suffix?: string }) {
  if (previous === null || previous === undefined) return null;
  if (previous === 0) return value === 0 ? <Tag>=</Tag> : <Tag color="blue">nouveau</Tag>;
  const pct = ((value - previous) / previous) * 100;
  const up = pct >= 0;
  const good = invert ? !up : up;
  const text = `${up ? '+' : '−'}${Math.abs(pct) >= 10 ? Math.round(Math.abs(pct)) : Math.abs(pct).toFixed(1)} %${suffix ?? ''}`;
  const color = Math.abs(pct) < 0.5 ? BRAND.muted : good ? BRAND.good : BRAND.danger;
  return (
    <span
      aria-label={`${up ? 'Hausse' : 'Baisse'} de ${text} par rapport à la période comparée`}
      style={{ display: 'inline-block', fontSize: 12, fontWeight: 600, lineHeight: '20px', padding: '0 8px', borderRadius: 999, color, background: BRAND.white, border: `1px solid ${BRAND.fieldBorder}`, whiteSpace: 'nowrap' }}
    >
      {up ? '▲' : '▼'} {text}
    </span>
  );
}

/**
 * Pastille d'état lisible (contraste ≥ 4,5:1 : texte foncé sur blanc, couleur portée par le texte et la bordure) —
 * les étiquettes colorées d'antd (vert sur vert pâle) échouent au contrôle de contraste.
 */
export function Pill({ tone = 'neutre', children }: { tone?: 'bon' | 'alerte' | 'erreur' | 'info' | 'neutre'; children: React.ReactNode }) {
  const color = { bon: BRAND.good, alerte: BRAND.warning, erreur: BRAND.danger, info: BRAND.accent, neutre: BRAND.muted }[tone];
  return (
    <span style={{ display: 'inline-block', fontSize: 12, fontWeight: 600, lineHeight: '20px', padding: '0 8px', marginInlineEnd: 6, borderRadius: 999, color, background: BRAND.white, border: `1px solid ${BRAND.fieldBorder}`, whiteSpace: 'nowrap' }}>
      {children}
    </span>
  );
}

// ------------------------------------------------------------------ Courbe

type Point = { x: string; y: number };
const labelOf = (x: string, unit: 'hour' | 'day' | 'month', long = false) => {
  const d = dayjs(x).tz(TZ);
  if (unit === 'hour') return d.format(long ? 'DD/MM HH:mm' : 'HH[h]');
  if (unit === 'month') return d.format(long ? 'MMMM YYYY' : 'MMM YY');
  return d.format(long ? 'dddd DD MMMM' : 'DD/MM');
};

/** Largeur disponible d'un élément (ref « callback » : mesurée dès que l'élément apparaît, puis à chaque redimensionnement). */
function useWidth<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    if (!el) return;
    // Largeur 0 (élément pas encore mis en page) ignorée : la mesure suivante la corrige
    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 0) setWidth((old) => (Math.max(280, w) === old ? old : Math.max(280, w)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // Filet de sécurité : mise en page tardive (onglet, police, barre de défilement) sans événement de redimensionnement
    const t = [setTimeout(measure, 300), setTimeout(measure, 1200)];
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      t.forEach(clearTimeout);
      window.removeEventListener('resize', measure);
    };
  }, [el]);
  return [setEl, width] as const;
}

const niceMax = (v: number) => {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
};

/**
 * Courbe d'une mesure sur la période, avec la période comparée en pointillés gris (même échelle : un seul axe).
 * Survol : ligne verticale et info-bulle (valeur courante et comparée).
 */
export function LineChart({ points, previous, unit, label, previousLabel = 'Période comparée', height = 240 }: { points: Point[]; previous?: Point[]; unit: 'hour' | 'day' | 'month'; label: string; previousLabel?: string; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { top: 12, right: 12, bottom: 28, left: 44 };
  const w = width - pad.left - pad.right;
  const h = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(1, ...points.map((p) => p.y), ...(previous ?? []).map((p) => p.y)));
  const n = Math.max(points.length, 2);
  const x = (i: number) => pad.left + (i / (n - 1)) * w;
  const y = (v: number) => pad.top + h - (v / max) * h;
  const path = (pts: Point[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join('');
  const ticks = [0, max / 2, max];
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(w / 70))));
  if (!points.length) return <Empty description="Aucune donnée sur la période" />;
  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover(Math.min(points.length - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))));
  };
  const hp = hover !== null ? points[hover] : null;
  return (
    <div ref={ref} style={{ position: 'relative', width: '100%' }}>
      <div style={{ display: 'flex', gap: 16, fontSize: 12, color: BRAND.muted, marginBottom: 4 }} aria-hidden>
        <span><span style={{ display: 'inline-block', width: 14, height: 2, background: BRAND.accent, verticalAlign: 'middle', marginRight: 6 }} />{label}</span>
        {previous?.length ? <span><span style={{ display: 'inline-block', width: 14, borderTop: `2px dashed ${BRAND.chartPrevious}`, verticalAlign: 'middle', marginRight: 6 }} />{previousLabel}</span> : null}
      </div>
      <svg width={width} height={height} role="img" aria-label={`${label} : ${points.length} points, maximum ${fmtNumber(Math.max(...points.map((p) => p.y)))}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={pad.left + w} y1={y(t)} y2={y(t)} stroke={BRAND.chartGrid} />
            <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={BRAND.muted}>{fmtNumber(Math.round(t))}</text>
          </g>
        ))}
        {points.map((p, i) =>
          i % every === 0 ? (
            <text key={p.x} x={x(i)} y={height - 8} textAnchor="middle" fontSize={11} fill={BRAND.muted}>{labelOf(p.x, unit)}</text>
          ) : null,
        )}
        {previous?.length ? <path d={path(previous.slice(0, points.length))} fill="none" stroke={BRAND.chartPrevious} strokeWidth={2} strokeDasharray="5 4" /> : null}
        <path d={`${path(points)}L${x(points.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={BRAND.accentSoft} opacity={0.7} />
        <path d={path(points)} fill="none" stroke={BRAND.accent} strokeWidth={2} strokeLinejoin="round" />
        {hover !== null && hp && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + h} stroke={BRAND.muted} strokeDasharray="2 3" />
            <circle cx={x(hover)} cy={y(hp.y)} r={4} fill={BRAND.accent} stroke={BRAND.white} strokeWidth={2} />
          </g>
        )}
        <rect x={pad.left} y={pad.top} width={w} height={h} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </svg>
      {hover !== null && hp && (
        <div
          role="tooltip"
          style={{ position: 'absolute', top: 28, left: Math.min(Math.max(0, x(hover) - 80), width - 170), width: 160, background: BRAND.white, border: `1px solid ${BRAND.fieldBorder}`, borderRadius: 12, padding: '8px 10px', boxShadow: '0 4px 16px rgba(2,49,95,.08)', pointerEvents: 'none', fontSize: 12 }}
        >
          <div style={{ fontWeight: 600, color: BRAND.navy }}>{labelOf(hp.x, unit, true)}</div>
          <div>{label} : <strong>{fmtNumber(hp.y)}</strong></div>
          {previous?.[hover] && <div style={{ color: BRAND.muted }}>{previousLabel} : {fmtNumber(previous[hover]!.y)}</div>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Liste à barres (pages, sources, pays…)

export function BarList({ rows, label, valueLabel = 'Visiteurs', format = (n) => fmtNumber(n), max = 10, render, empty = 'Aucune donnée sur la période' }: { rows: Row[]; label: string; valueLabel?: string; format?: (n: number) => string; max?: number; render?: (name: string) => React.ReactNode; empty?: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, max);
  const top = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={empty} />;
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: BRAND.muted, marginBottom: 6 }}>
        <span>{label}</span>
        <span>{valueLabel}</span>
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {shown.map((r) => (
          <li key={r.name} style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 30, padding: '0 8px', gap: 8 }}>
            <span aria-hidden style={{ position: 'absolute', inset: 0, width: `${(r.value / top) * 100}%`, background: BRAND.accentSoft, borderRadius: 8 }} />
            <span style={{ position: 'relative', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }} title={r.name}>{render ? render(r.name) : r.name || '(direct / inconnu)'}</span>
            <span style={{ position: 'relative', fontVariantNumeric: 'tabular-nums', fontWeight: 600, color: BRAND.ink }}>{format(r.value)}</span>
          </li>
        ))}
      </ul>
      {rows.length > max && (
        <Typography.Link onClick={() => setAll((v) => !v)} style={{ display: 'inline-block', marginTop: 6, fontSize: 13 }}>
          {all ? 'Réduire' : `Voir les ${rows.length}`}
        </Typography.Link>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Entonnoir

export function FunnelBars({ steps }: { steps: { label: string; value: number }[] }) {
  const top = Math.max(1, steps[0]?.value ?? 1, ...steps.map((s) => s.value));
  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
      {steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1]!.value : null;
        const rate = prev ? Math.round((s.value / prev) * 1000) / 10 : null;
        return (
          <li key={s.label} style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, 120px) 1fr auto', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13, color: BRAND.muted }}>{s.label}</span>
            <span aria-hidden style={{ height: 18, borderRadius: 6, background: BRAND.accent, opacity: 1 - i * 0.18, width: `${Math.max(s.value ? 2 : 0, (s.value / top) * 100)}%` }} />
            <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: 13, minWidth: 92, textAlign: 'right' }}>
              <strong>{fmtNumber(s.value)}</strong>
              {rate !== null && <span style={{ color: BRAND.muted }}> · {prev ? `${rate} %` : '—'}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ------------------------------------------------------------------ Note Core Web Vitals

export const NOTE_LABEL: Record<Note, string> = { bon: 'Bon', a_ameliorer: 'À améliorer', mauvais: 'Mauvais' };
export function NoteTag({ note }: { note: Note }) {
  const icon = note === 'bon' ? <CheckCircleFilled /> : note === 'a_ameliorer' ? <ExclamationCircleFilled /> : <CloseCircleFilled />;
  const color = note === 'bon' ? BRAND.good : note === 'a_ameliorer' ? BRAND.warning : BRAND.danger;
  return (
    <span style={{ color, fontWeight: 600, whiteSpace: 'nowrap' }}>
      {icon} {NOTE_LABEL[note]}
    </span>
  );
}

/** Pourcentage lisible (0,083 → « 8,3 % »). */
export const pct = (v: number | null | undefined, digits = 1) => (v === null || v === undefined ? '—' : `${(v * 100).toLocaleString('fr-FR', { maximumFractionDigits: digits })} %`);
/** Durée moyenne de visite (secondes → « 1 min 40 s »). */
export const duration = (s: number) => (s < 60 ? `${s}\u00a0s` : `${Math.floor(s / 60)}\u00a0min ${String(s % 60).padStart(2, '0')}\u00a0s`);

export function useSeries<T extends { x: string }>(rows: T[] | undefined, key: keyof T): Point[] {
  return useMemo(() => (rows ?? []).map((r) => ({ x: r.x, y: Number(r[key]) || 0 })), [rows, key]);
}
