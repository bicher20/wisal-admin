'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { LostReason, Stage } from '@/lib/types';

export function useStages() {
  return useQuery({ queryKey: ['crm-stages'], staleTime: 300_000, queryFn: async () => (await api<{ items: Stage[] }>('/api/admin/crm/config/stages')).items });
}

export function useLostReasons() {
  return useQuery({ queryKey: ['crm-lost-reasons'], staleTime: 300_000, queryFn: async () => (await api<{ items: LostReason[] }>('/api/admin/crm/config/lost-reasons')).items });
}
