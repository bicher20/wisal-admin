import { describe, expect, it } from 'vitest';
import { variantBody } from '@/components/supply/api';
import { fmtCents, madToCents, ORDER_TRANSITIONS, parseArea, svgPaths, vertexCount, type AreaGeometry } from '@/lib/rubrics';

const square: AreaGeometry = {
  type: 'Polygon',
  coordinates: [
    [
      [-7.6, 33.5],
      [-7.5, 33.5],
      [-7.5, 33.6],
      [-7.6, 33.6],
      [-7.6, 33.5],
    ],
  ],
};

describe('montants en centimes', () => {
  it('convertit les dirhams saisis en centimes entiers', () => {
    expect(madToCents(12.5)).toBe(1250);
    expect(madToCents('19,99')).toBe(1999);
    expect(madToCents(0.1 + 0.2)).toBe(30);
    expect(madToCents('')).toBeNull();
    expect(madToCents(null)).toBeNull();
  });
  it('affiche les centimes en MAD', () => {
    expect(fmtCents(null)).toBe('—');
    expect(fmtCents(123450).replace(/\s/g, ' ')).toMatch(/1.234,50 MAD/);
  });
  it('prépare une variante pour l’API (paliers triés, vides ignorés)', () => {
    const b = variantBody({ sku: ' GANT-M ', label: 'Boîte de 100', priceMad: 45.9, compareAtMad: null, stock: 12, tiers: [{ minQty: 10, unitPriceMad: 40 }, { minQty: 5, unitPriceMad: 42.5 }, { minQty: 0, unitPriceMad: 0 }] });
    expect(b).toEqual({ sku: 'GANT-M', label: 'Boîte de 100', priceCents: 4590, compareAtCents: null, stock: 12, active: true, tiers: [{ minQty: 5, unitPriceCents: 4250 }, { minQty: 10, unitPriceCents: 4000 }] });
  });
});

describe('transitions des commandes Supply', () => {
  it('une commande à la livraison en attente peut être confirmée ou annulée, pas expédiée', () => {
    expect(ORDER_TRANSITIONS.pending).toEqual(['confirmed', 'cancelled']);
    expect(ORDER_TRANSITIONS.delivered).toEqual([]);
  });
});

describe('GeoJSON des quartiers', () => {
  it('accepte Polygon, Feature et FeatureCollection d’un élément', () => {
    expect(parseArea(JSON.stringify(square))).toEqual({ geometry: square });
    expect(parseArea(JSON.stringify({ type: 'Feature', properties: {}, geometry: square }))).toEqual({ geometry: square });
    expect(parseArea(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: square }] }))).toEqual({ geometry: square });
  });
  it('refuse les contours invalides avec un message en français', () => {
    expect(parseArea('pas du json')).toEqual({ error: 'Ce n’est pas un JSON valide.' });
    expect(parseArea(JSON.stringify({ type: 'Point', coordinates: [0, 0] }))).toHaveProperty('error');
    const open = { type: 'Polygon', coordinates: [square.coordinates[0]!.slice(0, 4)] };
    expect(parseArea(JSON.stringify(open))).toEqual({ error: 'Chaque contour doit être fermé (premier point = dernier point).' });
    const swapped = { type: 'Polygon', coordinates: [[[33.5, -7.6], [33.5, 200], [33.6, -7.5], [33.5, -7.6]]] };
    expect(parseArea(JSON.stringify(swapped))).toHaveProperty('error');
    expect(parseArea(JSON.stringify({ type: 'FeatureCollection', features: [] }))).toHaveProperty('error');
  });
  it('compte les points et projette dans le cadre SVG', () => {
    expect(vertexCount(square)).toBe(5);
    const [d] = svgPaths([square], 200, 200, 10);
    expect(d).toMatch(/^M[\d.,L]+Z$/);
    const nums = d!.replace(/[MZ]/g, '').split(/[L,]/).map(Number);
    expect(Math.min(...nums)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...nums)).toBeLessThanOrEqual(200);
    expect(svgPaths([], 100, 100)).toEqual([]);
  });
});

describe('TVA Supply', () => {
  it('20 % par défaut, taux marocains seulement (points de base)', async () => {
    const { VAT_OPTIONS } = await import('@/components/supply/api');
    expect(VAT_OPTIONS[0]!.value).toBe(2000);
    expect(VAT_OPTIONS.map((o) => o.value).sort((a, b) => a - b)).toEqual([0, 700, 1000, 1400, 2000]);
  });
});
