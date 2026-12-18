'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type TagFacet = 'specialty' | 'skill' | 'theme' | 'clinical_use' | 'space';
export type TagTarget = 'listing' | 'candidate' | 'course' | 'page' | 'product' | 'inspiration';
export const FACET_LABELS: Record<TagFacet, string> = {
  specialty: 'Spécialités cliniques',
  skill: 'Compétences',
  theme: 'Thèmes',
  clinical_use: 'Usages cliniques',
  space: 'Espaces du cabinet',
};
export const FACET_COLORS: Record<TagFacet, string> = { specialty: 'blue', skill: 'cyan', theme: 'geekblue', clinical_use: 'green', space: 'purple' };
export const TARGET_LABELS: Record<TagTarget, string> = {
  listing: 'Offres',
  candidate: 'Profils candidats',
  course: 'Formations',
  page: 'Articles et guides',
  product: 'Produits',
  inspiration: 'Galerie',
};

export type AdminTag = {
  id: string;
  slug: string;
  facet: TagFacet;
  facetLabel: string;
  labelFr: string;
  labelAr: string | null;
  description: string | null;
  synonyms: string[];
  sourceKeys: string[];
  status: 'active' | 'archived';
  sortOrder: number;
  mergedIntoId: string | null;
  mergedInto: string | null;
  usage: Partial<Record<TagTarget, number>>;
  usageTotal: number;
};

export type TagOption = { slug: string; label: string; facet: TagFacet; facetLabel: string; usage: number };

export function useAdminTags(q: { facet?: TagFacet; status: 'active' | 'archived' | 'all'; q?: string; page: number }) {
  return useQuery({
    queryKey: ['admin-tags', q],
    queryFn: () => api<{ items: AdminTag[]; total: number }>('/api/admin/tags', { query: { ...q, pageSize: 50 } }),
  });
}

/** Autocomplétion des tags actifs (facettes autorisées pour un type de contenu). */
export function useTagOptions(target: TagTarget | undefined, q: string) {
  return useQuery({
    queryKey: ['tag-options', target, q],
    queryFn: () => api<{ items: TagOption[] }>('/api/tags', { query: { target, q, limit: 30 } }),
    staleTime: 30_000,
  });
}

export type CrmLabel = { id: string; name: string; color: CrmColor; archived: boolean; sortOrder: number; usage: number };
export type CrmColor = 'blue' | 'green' | 'orange' | 'red' | 'purple' | 'gray';
export const CRM_COLORS: Record<CrmColor, { label: string; antd: string }> = {
  blue: { label: 'Bleu', antd: 'blue' },
  green: { label: 'Vert', antd: 'green' },
  orange: { label: 'Orange', antd: 'orange' },
  red: { label: 'Rouge', antd: 'red' },
  purple: { label: 'Violet', antd: 'purple' },
  gray: { label: 'Gris', antd: 'default' },
};

export function useCrmLabels(archived = false) {
  return useQuery({ queryKey: ['crm-labels', archived], queryFn: () => api<{ items: CrmLabel[] }>('/api/admin/crm-labels', { query: { archived: String(archived) } }) });
}
