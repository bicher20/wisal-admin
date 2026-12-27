'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { changedFields } from '@/lib/changes';
import { centsToMad, madToCents } from '@/lib/rubrics';
import type { Origin } from '@/components/image-origin';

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
  images?: { id: string; small: string; large: string; position: number; origine?: Origin }[];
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
 * Tout le catalogue hors corbeille, pour une API sans recherche (50 produits par page) : page après page jusqu'à la dernière.
 * Un produit modifié (remonté en tête) ou mis à la corbeille pendant la lecture décale les pages, et un autre peut manquer :
 * au-delà d'une page, le catalogue est relu jusqu'à obtenir deux fois la même liste (trois lectures au plus, alors réunies).
 */
export async function allProducts(): Promise<Product[]> {
  const read = async () => {
    const out = new Map<string, Product>();
    let pages = 0;
    for (let page = 1; page <= 1000; page++) {
      const { items } = await api<{ items: Product[] }>('/api/admin/supply/products', { query: { page } });
      pages++;
      for (const p of items) out.set(p.id, p);
      if (items.length < 50) break;
    }
    return { out, pages };
  };
  const first = await read();
  if (first.pages === 1) return [...first.out.values()];
  const all = new Map(first.out);
  let previous = first.out;
  for (let i = 0; i < 2; i++) {
    const { out } = await read();
    if (out.size === previous.size && [...out.keys()].every((id) => previous.has(id))) return [...out.values()];
    for (const [id, p] of out) all.set(id, p);
    previous = out;
  }
  return [...all.values()];
}

const products = async (q?: string) => (await api<{ items: Product[] }>('/api/admin/supply/products', { query: { page: 1, q } })).items;
/** Une API plus ancienne ignore `q` sans le dire et rend le catalogue : un texte qu'aucun produit ne porte la démasque. */
const searchable = async () => (await products('~aucun-produit~')).length === 0;
/** Au-delà, lire un par un les noms des produits déjà choisis coûterait plus que relire le catalogue. */
const MAX_NAMES = 40;

/**
 * Produits proposés dans une liste de choix. Avec la recherche de l'API : ceux qui répondent au texte tapé, et le nom de chaque
 * produit déjà choisi. Sinon tout le catalogue, filtré à l'écran. `matches` : produits à montrer, null = filtrer sur le libellé.
 */
export function useProductChoices(open: boolean, chosen: string[]) {
  const [text, setText] = useState('');
  const [typed, setTyped] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setText(typed.trim()), 300);
    return () => clearTimeout(t);
  }, [typed]);
  const can = useQuery({ queryKey: ['supply-products-searchable'], enabled: open, staleTime: 300_000, queryFn: searchable });
  const search = can.data === true && chosen.length <= MAX_NAMES;
  const all = useQuery({ queryKey: ['supply-products-all'], enabled: open && can.isSuccess && !search, queryFn: allProducts });
  const found = useQuery({ queryKey: ['supply-products-search', text], enabled: open && search, placeholderData: keepPreviousData, queryFn: () => products(text || undefined) });
  // Produits déjà vus : un produit choisi garde son nom quand le texte cherché change
  const [seen, setSeen] = useState<Map<string, Product>>(new Map());
  if (found.data?.some((p) => !seen.has(p.id))) setSeen(new Map([...seen, ...found.data.map((p) => [p.id, p] as const)]));
  const list = search ? [...seen.values()] : (all.data ?? []);
  const known = new Set(list.map((p) => p.id));
  const missing = (search ? found.isSuccess : all.isSuccess) ? chosen.filter((id) => !known.has(id)) : [];
  // Déjà choisi mais absent de la liste (pas cherché, corbeille…) : son nom est lu un par un, il reste choisi
  const others = useQuery({
    queryKey: ['supply-products-missing', missing],
    enabled: open && missing.length > 0,
    placeholderData: keepPreviousData,
    queryFn: () => Promise.all(missing.map((id) => api<Product>(`/api/admin/supply/products/${id}`).then((p) => ({ id, name: p.name }), () => ({ id, name: null })))),
  });
  const options = [
    ...list.map((p) => ({ value: p.id, label: p.brand ? `${p.name} · ${p.brand}` : p.name })),
    ...missing.map((value) => {
      const other = others.data?.find((o) => o.id === value);
      return { value, label: !other ? 'Chargement…' : !other.name ? 'Produit introuvable' : search ? other.name : `${other.name} (absent du catalogue)` };
    }),
  ];
  return {
    options,
    matches: search && typed.trim() ? new Set(found.data?.map((p) => p.id)) : null,
    onSearch: setTyped,
    loading: can.isFetching || all.isFetching || found.isFetching,
    error: can.error ?? all.error ?? found.error,
  };
}
