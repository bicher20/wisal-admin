'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { ListingRubric } from '@/lib/content-fields';

type Term = { code: string; label: string; children?: Term[] };

/** Schémas de la taxonomie (catégories gérées par l'équipe dans Contenus > Catégories) pour chaque rubrique. */
const SCHEMES: Record<ListingRubric, { transactions: string; categories: string }> = {
  immo: { transactions: 'immo.transaction', categories: 'immo.category' },
  transfer: { transactions: 'transfer.transaction', categories: 'transfer.practice' },
  career: { transactions: 'career.contract', categories: 'career.profession' },
};

const flatten = (items: Term[], depth = 0): [string, string][] => items.flatMap((t) => [[t.code, `${depth ? '— ' : ''}${t.label}`] as [string, string], ...flatten(t.children ?? [], depth + 1)]);

/** Liste d'un schéma (code → libellé, sous-catégories comprises) ; `fallback` tant que l'API n'a pas répondu. */
export function useTaxonomy(scheme: string, fallback: Record<string, string>): Record<string, string> {
  const q = useQuery({ queryKey: ['taxonomy', scheme], staleTime: 300_000, retry: false, queryFn: () => api<{ items: Term[] }>(`/api/taxonomy/${scheme}`) });
  return q.data?.items.length ? Object.fromEntries(flatten(q.data.items)) : fallback;
}

/** Types d'opération et catégories d'une rubrique à annonces, depuis la taxonomie. */
export function useRubricLists(rubric: ListingRubric, fallback: { transactions: Record<string, string>; categories: Record<string, string> }) {
  return { transactions: useTaxonomy(SCHEMES[rubric].transactions, fallback.transactions), categories: useTaxonomy(SCHEMES[rubric].categories, fallback.categories) };
}
