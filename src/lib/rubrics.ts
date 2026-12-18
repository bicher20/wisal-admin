/** Outils partagés des écrans des rubriques (Supply, Paiements, Quartiers). Fonctions pures, testées. */

const nf = new Intl.NumberFormat('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Montant en centimes → « 1 234,50 MAD ». */
export const fmtCents = (c?: number | null) => (c === null || c === undefined ? '—' : `${nf.format(c / 100)} MAD`);

/** Saisie en dirhams (nombre décimal) → centimes entiers ; vide → null. */
export function madToCents(v?: number | string | null): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export const centsToMad = (c?: number | null) => (c === null || c === undefined ? undefined : c / 100);

/** Transitions de commande Supply, identiques à l'API (ORDER_TRANSITIONS). */
export const ORDER_TRANSITIONS: Record<string, readonly string[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

export const ORDER_STATUS: Record<string, { label: string; color: string }> = {
  pending: { label: 'En attente', color: 'gold' },
  confirmed: { label: 'Confirmée', color: 'blue' },
  shipped: { label: 'Expédiée', color: 'geekblue' },
  delivered: { label: 'Livrée', color: 'success' },
  cancelled: { label: 'Annulée', color: 'default' },
};

export const PAYMENT_STATUS: Record<string, { label: string; color: string }> = {
  created: { label: 'En cours', color: 'gold' },
  paid: { label: 'Payé', color: 'success' },
  failed: { label: 'Refusé', color: 'error' },
  expired: { label: 'Abandonné', color: 'default' },
  cancelled: { label: 'Annulé', color: 'default' },
  refunded: { label: 'Remboursé', color: 'purple' },
};

export const PAYABLE_TYPES: Record<string, string> = {
  supply_order: 'Commande de fournitures',
  credit_pack: 'Pack de crédits',
  promotion: 'Mise en avant',
  academy_registration: 'Inscription à une formation',
};

// ------------------------------------------------------------------ GeoJSON (quartiers)

export type Position = [number, number];
export type AreaGeometry = { type: 'Polygon'; coordinates: Position[][] } | { type: 'MultiPolygon'; coordinates: Position[][][] };

/**
 * Lit un GeoJSON collé ou importé : géométrie Polygon/MultiPolygon, Feature, ou FeatureCollection d'un seul élément.
 * Renvoie la géométrie ou un message d'erreur en français (contrôles identiques à l'API : contours fermés, ≥ 4 points, coordonnées valides).
 */
export function parseArea(text: string): { geometry: AreaGeometry } | { error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: 'Ce n’est pas un JSON valide.' };
  }
  let g = raw as { type?: string; geometry?: unknown; features?: { geometry?: unknown }[]; coordinates?: unknown };
  if (g?.type === 'FeatureCollection') {
    if (!Array.isArray(g.features) || g.features.length !== 1) return { error: 'La collection doit contenir exactement un quartier.' };
    g = g.features[0]!.geometry as typeof g;
  } else if (g?.type === 'Feature') g = g.geometry as typeof g;
  if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) return { error: 'Géométrie attendue : Polygon ou MultiPolygon.' };
  const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as unknown;
  if (!Array.isArray(polys) || polys.length === 0) return { error: 'Aucun contour.' };
  for (const poly of polys) {
    if (!Array.isArray(poly) || poly.length === 0) return { error: 'Contour vide.' };
    for (const ring of poly) {
      if (!Array.isArray(ring) || ring.length < 4) return { error: 'Un contour compte au moins 4 points (le premier répété à la fin).' };
      for (const p of ring) {
        if (!Array.isArray(p) || typeof p[0] !== 'number' || typeof p[1] !== 'number' || Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90) return { error: 'Coordonnée invalide (attendu : [longitude, latitude]).' };
      }
      const a = ring[0] as Position;
      const b = ring.at(-1) as Position;
      if (a[0] !== b[0] || a[1] !== b[1]) return { error: 'Chaque contour doit être fermé (premier point = dernier point).' };
    }
  }
  return { geometry: { type: g.type, coordinates: g.coordinates } as AreaGeometry };
}

export function vertexCount(g: AreaGeometry): number {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return polys.reduce((n, p) => n + p.reduce((m, r) => m + r.length, 0), 0);
}

/**
 * Projette des géométries dans un cadre SVG (projection équirectangulaire corrigée par cos(latitude),
 * suffisante à l'échelle d'une ville). Renvoie un chemin « d » par géométrie.
 */
export function svgPaths(geoms: AreaGeometry[], width: number, height: number, pad = 8): string[] {
  const all = geoms.flatMap((g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flat(3) as unknown as number[]);
  if (all.length === 0) return [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < all.length; i += 2) {
    minX = Math.min(minX, all[i]!);
    maxX = Math.max(maxX, all[i]!);
    minY = Math.min(minY, all[i + 1]!);
    maxY = Math.max(maxY, all[i + 1]!);
  }
  const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const w = Math.max((maxX - minX) * k, 1e-9);
  const h = Math.max(maxY - minY, 1e-9);
  const s = Math.min((width - 2 * pad) / w, (height - 2 * pad) / h);
  const ox = (width - w * s) / 2;
  const oy = (height - h * s) / 2;
  const pt = ([x, y]: Position) => `${(ox + (x - minX) * k * s).toFixed(1)},${(oy + (maxY - y) * s).toFixed(1)}`;
  return geoms.map((g) =>
    (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)
      .flatMap((poly) => poly.map((ring) => `M${ring.map(pt).join('L')}Z`))
      .join(''),
  );
}
