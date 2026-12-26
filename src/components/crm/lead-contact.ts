import { dayjs, fmtDateTime, fullName } from '@/lib/format';
import type { Lead } from '@/lib/types';

type Contact = {
  name: string;
  email: string | null;
  phone: string | null;
  /** Demande faite sans connexion : ces coordonnées sont celles saisies dans le formulaire. */
  guest: boolean;
  /** Compte dont l'adresse correspond à celle saisie. Son titulaire n'a pas forcément fait la demande, ni donné d'accord. */
  account?: { id: string; name: string };
};

/**
 * Coordonnées du demandeur. Un visiteur qui a saisi les siennes est montré tel quel, même si son adresse correspond à un compte :
 * afficher le titulaire lui prêterait une demande et des accords qui ne sont peut-être pas les siens (E1).
 */
export function leadContact(l: Pick<Lead, 'requester' | 'guest'>): Contact {
  const g = l.guest;
  const account = l.requester?.id ? { id: l.requester.id, name: fullName(l.requester) } : undefined;
  if (g?.name || g?.email || g?.phone) return { name: g.name || 'Visiteur', email: g.email, phone: g.phone, guest: true, ...(account ? { account } : {}) };
  if (account) return { name: account.name, email: l.requester!.email, phone: l.requester!.phone, guest: false };
  return { name: 'Visiteur', email: null, phone: null, guest: true };
}

/** Numéro attendu par wa.me : indicatif du pays, sans « + ». Un numéro marocain saisi « 06… » reçoit le 212. */
export function whatsappNumber(phone: string | null | undefined): string | null {
  const d = (phone ?? '').replace(/(?!^\+)\D/g, '');
  const n = d.startsWith('+') ? d.slice(1) : d.startsWith('00') ? d.slice(2) : /^0\d{9}$/.test(d) ? `212${d.slice(1)}` : d;
  return /^[1-9]\d{9,14}$/.test(n) ? n : null;
}

export function slaState(l: Pick<Lead, 'slaDueAt' | 'firstContactAt' | 'closedAt'>): 'ok' | 'late' | 'done' {
  if (l.firstContactAt || l.closedAt) return 'done';
  return new Date(l.slaDueAt).getTime() < Date.now() ? 'late' : 'ok';
}

export type Deadline = { kind: 'followUp' | 'firstContact'; at: string; late: boolean; text: string };

/** Prochaine échéance d'une demande ouverte : le rappel posé par l'équipe ou la première réponse attendue, la plus proche des deux. */
export function deadline(l: Pick<Lead, 'slaDueAt' | 'firstContactAt' | 'closedAt' | 'followUpAt'>): Deadline | null {
  if (l.closedAt) return null;
  const dates: [Deadline['kind'], string][] = [];
  if (l.followUpAt) dates.push(['followUp', l.followUpAt]);
  if (!l.firstContactAt) dates.push(['firstContact', l.slaDueAt]);
  const next = dates.sort((a, b) => new Date(a[1]).getTime() - new Date(b[1]).getTime())[0];
  if (!next) return null;
  const [kind, at] = next;
  const late = new Date(at).getTime() <= Date.now();
  const what = kind === 'followUp' ? 'Rappel' : 'Première réponse';
  return { kind, at, late, text: late ? `${what} en retard de ${dayjs(at).fromNow(true)}` : `${what} avant le ${fmtDateTime(at)}`.replace('Rappel avant', 'Rappel') };
}
