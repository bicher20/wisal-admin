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

/**
 * admin-03 : équipe pour le CRM. Les commerciaux (droit CRM) sont lus sur GET /api/admin/crm/assignees, ouvert à tout
 * membre qui gère les demandes (et plus seulement au super admin) ; la liste complète de l'équipe, si elle est lisible,
 * complète les noms (auteurs de l'historique). Responsables proposés = commerciaux actifs.
 */
export function useCrmStaff() {
  const staff = useStaff();
  const assignees = useQuery({
    queryKey: ['crm-assignees'],
    staleTime: 300_000,
    retry: false,
    queryFn: () => api<{ items: { id: string; name: string; email: string }[] }>('/api/admin/crm/assignees'),
  });
  const sales = assignees.data?.items ?? [];
  const name = (id?: string | null) => {
    if (!id) return 'Non attribué';
    const a = sales.find((x) => x.id === id);
    if (a) return a.name;
    return staff.name(id);
  };
  // Route des commerciaux absente (API plus ancienne) : liste complète de l'équipe, comme avant
  const options = assignees.isSuccess ? sales.map((s) => ({ value: s.id, label: s.name })) : staff.options;
  return { name, options, isError: assignees.isError && staff.isError, isPending: assignees.isPending && staff.isPending };
}
