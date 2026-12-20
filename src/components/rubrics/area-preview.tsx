'use client';

import { useMemo } from 'react';
import { svgPaths, type AreaGeometry } from '@/lib/rubrics';
import { BRAND } from '@/lib/brand';

/**
 * Aperçu léger d'un ou plusieurs quartiers (SVG, sans fond de carte ni clé d'API) :
 * les quartiers voisins en gris, le quartier en cours en bleu Wisal.
 */
export function AreaPreview({ highlight, others = [], width = 520, height = 360, label }: { highlight?: AreaGeometry | null; others?: { id: string; name: string; geometry: AreaGeometry }[]; width?: number; height?: number; label?: string }) {
  const paths = useMemo(() => svgPaths([...others.map((o) => o.geometry), ...(highlight ? [highlight] : [])], width, height), [others, highlight, width, height]);
  if (paths.length === 0) return <div style={{ width: '100%', maxWidth: width, height, display: 'grid', placeItems: 'center', background: '#f5f8fb', borderRadius: 8, color: '#6b7280' }}>Aucun contour à afficher</div>;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label ?? 'Aperçu du quartier'} style={{ width: '100%', maxWidth: width, height: 'auto', background: '#f5f8fb', borderRadius: 8, border: '1px solid #e5e7eb' }}>
      {others.map((o, i) => (
        <path key={o.id} d={paths[i]} fill="#cbd5e1" fillOpacity={0.35} stroke="#94a3b8" strokeWidth={1} fillRule="evenodd">
          <title>{o.name}</title>
        </path>
      ))}
      {highlight && <path d={paths.at(-1)} fill={BRAND.accent} fillOpacity={0.28} stroke={BRAND.accent} strokeWidth={2} fillRule="evenodd" />}
    </svg>
  );
}
