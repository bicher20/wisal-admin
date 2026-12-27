'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import type { Lead } from './types';

/**
 * Filtres du CRM, communs à la liste et au pipeline. Ils vivent dans l'adresse : retour arrière, rechargement et lien envoyé à un
 * collègue les retrouvent. La recherche libre (nom, e-mail, téléphone) n'y est jamais écrite : c'est une donnée personnelle.
 */
export type LeadFilters = { rubric?: string; stage?: string; assignee?: string; label?: string; overdue?: string; followUp?: string; priority?: string };
const KEYS = ['rubric', 'stage', 'assignee', 'label', 'overdue', 'followUp', 'priority'] as const;
const SAFE = /^[\w-]{1,60}$/;

export function parseFilters(sp: Pick<URLSearchParams, 'get'>): LeadFilters {
  const out: LeadFilters = {};
  for (const k of KEYS) {
    const v = sp.get(k);
    if (v && SAFE.test(v)) out[k] = v;
  }
  return out;
}

/** Toujours dans le même ordre : deux vues identiques ont la même adresse. */
export function filtersToQuery(f: LeadFilters, extra: Record<string, string | undefined> = {}): string {
  const u = new URLSearchParams();
  for (const k of KEYS) if (f[k]) u.set(k, f[k]);
  for (const [k, v] of Object.entries(extra)) if (v) u.set(k, v);
  return u.toString();
}

/** Paramètres de l'API. */
export const filtersToApi = (f: LeadFilters) => ({ ...f, overdue: f.overdue ? 'true' : undefined });

/** Une API d'avant ignore en silence les filtres nouveaux : la liste reçue n'est alors pas filtrée, il faut le dire. */
export const filtersIgnored = (f: LeadFilters, items: Pick<Lead, 'followUpAt'>[]) => !!(f.followUp || f.priority) && items.length > 0 && items[0]!.followUpAt === undefined;

const BACK_KEY = 'wisal-admin:crm-retour';
/** Dernière liste ou dernier pipeline affiché, avec ses filtres : où ramène une fiche. */
export function lastList(): string {
  try {
    const v = sessionStorage.getItem(BACK_KEY);
    return v && /^\/crm(\/liste)?(\?[\w=&%-]*)?$/.test(v) ? v : '/crm';
  } catch {
    return '/crm';
  }
}

export function useLeadFilters() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const query = sp.toString();
  const filters = useMemo(() => parseFilters(new URLSearchParams(query)), [query]);
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const sort = sp.get('sort') ?? undefined;
  useEffect(() => {
    try {
      sessionStorage.setItem(BACK_KEY, `${pathname}${query ? `?${query}` : ''}`);
    } catch {
      // stockage refusé : la fiche ramène au pipeline sans filtre
    }
  }, [pathname, query]);
  const go = (q: string) => router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  return {
    filters,
    page,
    sort,
    /** Tout changement de filtre revient à la première page. */
    set: (patch: LeadFilters) => go(filtersToQuery({ ...filters, ...patch }, { sort })),
    replace: (f: LeadFilters) => go(filtersToQuery(f, { sort })),
    paginate: (p: number, s: string | undefined) => go(filtersToQuery(filters, { page: p > 1 && s === sort ? String(p) : undefined, sort: s })),
  };
}

/** Vues enregistrées sur ce poste, par compte. Un nom et des filtres, rien d'autre. */
export type SavedView = { name: string; query: string };
const viewsKey = (account: string) => `wisal-admin:crm-vues:${account}`;
export function readViews(account: string): SavedView[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(viewsKey(account)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is SavedView => typeof x?.name === 'string' && typeof x?.query === 'string') : [];
  } catch {
    return [];
  }
}
/** Faux si le poste refuse d'enregistrer (navigation privée stricte, stockage plein). */
export function writeViews(account: string, views: SavedView[]): boolean {
  try {
    localStorage.setItem(viewsKey(account), JSON.stringify(views));
    return true;
  } catch {
    return false;
  }
}
