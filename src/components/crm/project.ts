'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { LeadDetail, LeadEvent } from '@/lib/types';

/** Demande d'aménagement ou de travaux : formes et libellés (repli du dictionnaire du site, `useDisplay().projectStatus`), communs à la liste (Aménagement et travaux) et à la fiche du CRM. */
export const RUBRIC = { design: 'Aménagement', build: 'Travaux' } as const;
export type Rubric = keyof typeof RUBRIC;
export const PROJECT_STATUS: Record<string, { label: string; color: string }> = {
  received: { label: 'Reçue', color: 'gold' },
  forwarded: { label: 'Présentée aux professionnels', color: 'blue' },
  quoted: { label: 'Réponse reçue', color: 'geekblue' },
  in_progress: { label: 'En cours', color: 'cyan' },
  completed: { label: 'Clôturée', color: 'success' },
  cancelled: { label: 'Annulée', color: 'default' },
};
export const CLOSED = ['completed', 'cancelled'];
export type Project = { id: string; leadId: string; reference: string; rubric: Rubric; city: string; details: Record<string, unknown>; status: string; createdAt: string; wishedProfileIds: string[] | null };
export type ForwardRow = {
  forwardId: string;
  forwardStatus: string;
  profileSlug: string;
  proName: string;
  verified: boolean;
  quoteId: string | null;
  amountMad: number | null;
  delayWeeks: number | null;
  quotedAt: string | null;
  message?: string | null;
  validUntil?: string | null;
  documentId?: string | null;
  /** Accord du client pour ce professionnel : absent des API d'avant les accords nommés. */
  consentAt?: string | null;
  declineReason?: string | null;
  forwardedAt?: string | null;
  viewedAt?: string | null;
  /** Proposition retenue par le client ; absent des API antérieures au 27/12/2026. */
  chosen?: boolean;
};
export type ProjectDetail = Project & {
  partnerConsent: boolean;
  /** Absent des API d'avant les accords nommés (24/12/2026). */
  generalConsentAt?: string | null;
  chosenForwardId?: string | null;
  events: { id: string; type: string; note: string | null; createdAt: string }[];
  forwards: ForwardRow[];
  documents: { id: string; filename: string }[];
};

/** Identifiant du projet d'une demande : donné par la fiche, ou par son sujet avec une API d'avant. */
export const projectIdOf = (l: LeadDetail) => l.projectRequest?.id ?? (l.subjectType === 'project_request' ? l.subjectId : null);

export const useProject = (id: string | null, enabled = true) => useQuery({ queryKey: ['db-project', id], enabled: enabled && !!id, retry: false, queryFn: () => api<ProjectDetail>(`/api/admin/designbuild/projects/${id}`) });

export const isChosen = (p: ProjectDetail, f: ForwardRow) => f.chosen === true || (!!p.chosenForwardId && p.chosenForwardId === f.forwardId);
export const quotesOf = (p: ProjectDetail) => p.forwards.filter((f) => f.quoteId);

/** Motif du refus : sur la transmission, ou dans l'historique de la demande avec une API d'avant. */
export function declineReason(f: ForwardRow, events: LeadEvent[]): string | null {
  if (f.declineReason) return f.declineReason;
  const e = events.find((x) => x.meta?.kind === 'pro_declined' && x.meta.forwardId === f.forwardId);
  return typeof e?.meta?.reason === 'string' && e.meta.reason ? e.meta.reason : null;
}

/** Professionnels et devis donnés par la fiche : ce que lit la personne à qui la demande est confiée sans droit commercial. */
export function forwardsFromLead(l: LeadDetail): ForwardRow[] {
  const p = l.projectRequest;
  return (p?.forwards ?? []).map((f) => {
    const q = p?.quotes?.find((x) => x.forwardId === f.id);
    return { forwardId: f.id, forwardStatus: f.status, profileSlug: f.profileSlug ?? '', proName: f.proName, verified: !!f.verified, consentAt: f.consentAt, declineReason: f.declineReason, forwardedAt: f.forwardedAt, viewedAt: f.viewedAt, quoteId: q?.id ?? null, amountMad: q?.amountMad ?? null, delayWeeks: q?.delayWeeks ?? null, message: q?.message, validUntil: q?.validUntil, documentId: q?.documentId, quotedAt: q?.quotedAt ?? null, chosen: q?.chosen };
  });
}
