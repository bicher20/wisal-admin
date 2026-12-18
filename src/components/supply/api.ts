'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { madToCents } from '@/lib/rubrics';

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

