'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { fullName } from './format';
import type { Staff } from './types';

/**
 * Liste de l'équipe pour afficher les noms et choisir un responsable.
 * Réservée aux super admins côté API : pour les autres, on n'affiche que les identifiants connus.
 */
export function useStaff() {
  const q = useQuery({ queryKey: ['staff'], staleTime: 300_000, retry: false, queryFn: () => api<{ items: Staff[] }>('/api/admin/staff') });
  const items = q.data?.items ?? [];
  const name = (id?: string | null) => {
    if (!id) return 'Non attribué';
    const s = items.find((x) => x.id === id);
    return s ? fullName(s) : 'Membre de l’équipe';
  };
  return { ...q, items, name, options: items.filter((s) => s.status === 'active').map((s) => ({ value: s.id, label: fullName(s) })) };
}
