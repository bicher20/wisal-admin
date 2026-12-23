'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { centsToMad, madToCents } from '@/lib/rubrics';

export type SupplyCategory = { id: string; slug: string; name: string; children?: SupplyCategory[] };
export type Tier = { minQty: number; unitPriceCents: number };
export type Variant = { id: string; productId: string; sku: string; label: string; priceCents: number; compareAtCents: number | null; stock: number; active: boolean; position: number; tiers?: Tier[] };
export type Product = {
  id: string;
  slug: string;
  name: string;
  brand: string | null;
  description: string | null;
  categoryId: string | null;
  status: 'draft' | 'active' | 'archived';
  featured: boolean;
  /** TVA en points de base (2000 = 20 %) ; prix saisis TTC. */
  vatRateBp: number;
  updatedAt: string;
  variants: Variant[];
  images?: { id: string; small: string; large: string; position: number }[];
};

export const PRODUCT_STATUS: Record<string, { label: string; color: string }> = {
  draft: { label: 'Brouillon', color: 'default' },
  active: { label: 'En vente', color: 'success' },
  archived: { label: 'Archivé', color: 'default' },
};

/** Taux de TVA marocains (points de base) ; 20 % par défaut, comme allmedicaldental (décision du 18/12). */
export const VAT_OPTIONS = [
  { value: 2000, label: '20 % (taux normal)' },
  { value: 1400, label: '14 %' },
  { value: 1000, label: '10 %' },
  { value: 700, label: '7 %' },
  { value: 0, label: '0 % (exonéré)' },
];

export const useSupplyCategories = () => useQuery({ queryKey: ['supply-categories'], queryFn: async () => (await api<{ items: SupplyCategory[] }>('/api/admin/supply/categories')).items });

/** Options à plat « Parent › Enfant » pour les listes déroulantes. */
export const categoryOptions = (cats: SupplyCategory[] = []) => cats.flatMap((c) => [{ value: c.id, label: c.name }, ...(c.children ?? []).map((k) => ({ value: k.id, label: `${c.name} › ${k.name}` }))]);

export type TierForm = { minQty: number; unitPriceMad: number };
export type VariantForm = { sku: string; label: string; priceMad: number; compareAtMad?: number | null; stock: number; active?: boolean; tiers?: TierForm[] };

/** Variante saisie en dirhams → corps de l'API en centimes (paliers triés par quantité). */
export const variantBody = (v: VariantForm) => ({
  sku: v.sku.trim(),
  label: v.label.trim(),
  priceCents: madToCents(v.priceMad) ?? 0,
  compareAtCents: madToCents(v.compareAtMad ?? null),
  stock: v.stock ?? 0,
  active: v.active ?? true,
  tiers: (v.tiers ?? []).filter((t) => t?.minQty && t?.unitPriceMad).sort((a, b) => a.minQty - b.minQty).map((t) => ({ minQty: t.minQty, unitPriceCents: madToCents(t.unitPriceMad)! })),
});

export const variantInitial = (v: Variant): VariantForm => ({ sku: v.sku, label: v.label, priceMad: centsToMad(v.priceCents)!, compareAtMad: centsToMad(v.compareAtCents) ?? null, stock: v.stock, active: v.active, tiers: (v.tiers ?? []).map((t) => ({ minQty: t.minQty, unitPriceMad: centsToMad(t.unitPriceCents)! })) });

/** Champs de `after` qui diffèrent de `before` : seuls envoyés, pour ne pas écraser ce que d'autres ont changé entre-temps. */
export function changedFields<T extends object>(before: T, after: T): Partial<T> {
  return Object.fromEntries(Object.entries(after).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k as keyof T]))) as Partial<T>;
}

/**
 * Modification d'une variante (A02-7) : changer un prix ne renvoie pas le stock lu à l'ouverture, sinon il effacerait les
 * commandes passées depuis. Le stock se compare au dernier que la personne a vu (`seenStock`), pas à celui de l'ouverture :
 * après « le stock a changé », revenir à l'ancienne valeur est une vraie modification. Les paliers accompagnent un nouveau prix : l'API vérifie qu'ils restent inférieurs.
 */
export function variantChanges(opened: Variant, v: VariantForm, seenStock = opened.stock) {
  const after = variantBody(v);
  const out = changedFields(variantBody(variantInitial({ ...opened, stock: seenStock })), after);
  if (out.priceCents !== undefined && after.tiers.length) out.tiers = after.tiers;
  return out;
}

/**
 * Tout le catalogue hors corbeille (l'API renvoie 50 produits par page, sans recherche) : page après page jusqu'à la dernière.
 * La liste est triée par modification : un produit modifié pendant la lecture remonte en tête, avant les pages restantes.
 * La tête est donc relue ensuite, jusqu'à retrouver un produit plus ancien que le début de la lecture.
 */
export async function allProducts(): Promise<Product[]> {
  const out = new Map<string, Product>();
  const read = async (page: number) => {
    const { items } = await api<{ items: Product[] }>('/api/admin/supply/products', { query: { page } });
    for (const p of items) out.set(p.id, p);
    return items;
  };
  const first = await read(1);
  for (let page = 2, last = first; last.length === 50 && page <= 1000; page++) last = await read(page);
  const start = first[0]?.updatedAt;
  if (first.length === 50 && start) {
    for (let page = 1; page <= 20; page++) {
      const items = await read(page);
      if (items.length < 50 || items.some((p) => p.updatedAt <= start)) break;
    }
  }
  return [...out.values()];
}
