import type { Lead } from '@/lib/types';
import { fullName } from '@/lib/format';

/** Coordonnées du demandeur : compte inscrit ou visiteur sans compte. */
export function leadContact(l: Pick<Lead, 'requester' | 'guest'>) {
  if (l.requester?.id) return { name: fullName(l.requester), email: l.requester.email, phone: l.requester.phone, guest: false };
  return { name: l.guest?.name ?? 'Visiteur', email: l.guest?.email ?? null, phone: l.guest?.phone ?? null, guest: true };
}

export function slaState(l: Pick<Lead, 'slaDueAt' | 'firstContactAt' | 'closedAt'>): 'ok' | 'late' | 'done' {
  if (l.firstContactAt || l.closedAt) return 'done';
  return new Date(l.slaDueAt).getTime() < Date.now() ? 'late' : 'ok';
}
