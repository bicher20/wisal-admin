'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type Category = { id: string; parentId: string | null; slug: string; name: string; description: string | null; position: number; coefficient: number | null; active: boolean; children?: Category[] };

export function useCategories() {
  const q = useQuery({ queryKey: ['equip-categories'], queryFn: async () => (await api<{ items: Category[] }>('/api/admin/equip/categories')).items });
  const flat = (q.data ?? []).flatMap((c) => [c, ...(c.children ?? [])]);
  const options = (q.data ?? []).map((c) => ({ label: c.name, options: [{ value: c.id, label: `${c.name} (général)` }, ...(c.children ?? []).map((s) => ({ value: s.id, label: s.name }))] }));
  return { ...q, flat, options };
}
