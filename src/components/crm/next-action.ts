import type { LeadDetail } from '@/lib/types';
import { fmtDate } from '@/lib/format';
import { deadline, leadContact } from './lead-contact';
import { CLOSED, isChosen, projectIdOf, quotesOf, type ProjectDetail } from './project';

/** Bloc de la fiche où l'action se fait. */
export type Place = 'echange' | 'traitement' | 'accords' | 'suivi';
export type NextAction = { key: string; title: string; why?: string; go?: { place: Place; label: string } };

const many = (n: number, one: string, more: string) => (n > 1 ? `${n} ${more}` : `1 ${one}`);

/**
 * La seule chose à faire maintenant, déduite de ce que contient la demande : jamais d'une supposition. `project` : projet lié, s'il
 * est chargé ; sans lui, rien n'est dit des professionnels.
 */
export function nextAction(l: LeadDetail, project?: ProjectDetail): NextAction {
  const c = leadContact(l);
  if (l.closedAt || l.stageKind !== 'open') {
    if (l.recontactAt) return { key: 'relance', title: `Demande close, relance prévue le ${fmtDate(l.recontactAt)}` };
    return { key: 'close', title: l.stageKind === 'won' ? 'Demande gagnée : rien à faire' : 'Demande close : rien à faire' };
  }
  const d = deadline(l);
  if (d?.kind === 'followUp' && d.late) return { key: 'rappel', title: `Rappeler ${c.name}`, why: l.followUpNote ?? undefined, go: { place: 'echange', label: 'Noter l’échange' } };
  if (!l.firstContactAt) return { key: 'premier_contact', title: `Contacter ${c.name}`, why: 'Aucun premier contact n’est encore noté.', go: { place: 'echange', label: 'Noter l’échange' } };
  if (!l.assigneeId) return { key: 'attribuer', title: 'Choisir un responsable', why: 'Personne ne suit encore cette demande.', go: { place: 'suivi', label: 'Attribuer' } };

  if (l.clientRequestClosed) return { key: 'relancer', title: `Reprendre contact avec ${c.name}`, why: 'Relance prévue à la clôture. Pour lui, sa demande est toujours close.', go: { place: 'echange', label: 'Noter l’échange' } };

  if (project && !CLOSED.includes(project.status)) {
    const go = (label: string) => ({ place: 'traitement' as const, label });
    const active = project.forwards.filter((f) => f.forwardStatus !== 'declined');
    const quotes = quotesOf(project);
    const chosen = project.forwards.find((f) => isChosen(project, f));
    if (!project.forwards.length) return { key: 'choisir_pros', title: 'Choisir les professionnels à solliciter', why: 'Aucun professionnel n’a encore reçu cette demande.', go: go('Choisir') };
    if (!active.length) return { key: 'autres_pros', title: 'Solliciter d’autres professionnels', why: 'Tous ceux qui ont reçu la demande l’ont déclinée.', go: go('Choisir') };
    if (chosen) return project.status === 'in_progress' ? { key: 'suivre', title: `Suivre le projet avec ${chosen.proName}`, why: 'Le client a retenu sa proposition.', go: go('Voir la proposition') } : { key: 'retenue', title: `Confirmer le démarrage avec ${chosen.proName}`, why: 'Le client a retenu sa proposition.', go: go('Voir la proposition') };
    if (project.status === 'in_progress') return { key: 'suivre', title: 'Suivre le projet en cours', go: go('Voir le projet') };
    if (quotes.length) return { key: 'comparer', title: `Aider le client à choisir : ${many(quotes.length, 'devis reçu', 'devis reçus')}`, why: 'Il n’a pas encore retenu de proposition.', go: go('Comparer') };
    const named = active.some((f) => f.consentAt !== undefined);
    if (named && !active.some((f) => f.consentAt)) return { key: 'accord_client', title: `Obtenir l’accord de ${c.name}`, why: 'Les professionnels sollicités ne voient ni ses coordonnées, ni son message, ni ses pièces.', go: { place: 'accords', label: 'Voir les accords' } };
    return { key: 'attendre_devis', title: `Suivre les réponses : ${many(active.length, 'professionnel sollicité', 'professionnels sollicités')}, aucun devis`, go: go('Voir les réponses') };
  }
  // Projet pas chargé (ou réservé aux responsables) : rien n'est supposé
  if (projectIdOf(l)) return { key: 'projet', title: 'Faire avancer le projet', go: { place: 'traitement', label: 'Voir le projet' } };

  const accepted = (l.consents ?? []).filter((x) => !x.withdrawnAt);
  const toSend = accepted.find((x) => !sentTo(l, x.partnerId, x.grantedAt));
  if (toSend) return { key: 'envoyer', title: `Envoyer le dossier à ${toSend.partnerName}`, why: 'Le client a donné son accord, aucun envoi n’est noté.', go: { place: 'echange', label: 'Noter l’envoi' } };
  const waiting = (l.consentRequests ?? []).filter((r) => !accepted.some((c) => c.partnerId === r.partnerId)).map((r) => r.partnerName);
  if (!d && waiting.length) return { key: 'accord_attendu', title: `Relancer ${c.name} pour son accord`, why: `Demandé pour ${waiting.join(', ')}, sans réponse. Rien ne part sans lui.`, go: { place: 'suivi', label: 'Poser un rappel' } };
  if (d) return { key: 'prevu', title: `Rappeler ${c.name} à la date prévue`, why: l.followUpNote ?? undefined };
  if (l.followUpAt === undefined) return { key: 'suivre_demande', title: 'Faire avancer la demande', go: { place: 'suivi', label: 'Voir le suivi' } };
  return { key: 'planifier', title: 'Prévoir la suite', why: 'Aucun rappel n’est posé : la demande peut être oubliée.', go: { place: 'suivi', label: 'Poser un rappel' } };
}

/** Dernier envoi noté à ce partenaire depuis son accord en cours. Une carte déplacée à l'étape « Transmis au partenaire » n'en est pas un. */
export function sentTo(l: LeadDetail, partnerId: string, since?: string) {
  return [...l.events].reverse().find((e) => e.meta?.partnerId === partnerId && e.type === 'transferred_to_partner' && (!since || new Date(e.createdAt) >= new Date(since)));
}

/** Besoin en une phrase, avec les seules données saisies. `value` et `type` : libellés de l'écran (useDisplay). */
export function needSentence(l: Pick<LeadDetail, 'type' | 'city' | 'data'>, type: string, value: (k: string, v: unknown) => string): string {
  const d: Record<string, unknown> = { ...l.data, ...((l.data?.details as Record<string, unknown> | undefined) ?? {}) };
  const bits: string[] = [];
  const text = (k: string) => (d[k] === undefined || d[k] === null || d[k] === '' ? null : value(k, d[k]));
  const title = [d.listingTitle, d.courseTitle].find((x) => typeof x === 'string' && x);
  if (title) bits.push(`« ${String(title)} »`);
  if (text('object') || text('objet')) bits.push((text('object') ?? text('objet'))!.toLowerCase());
  if (text('amount') || text('montant')) bits.push((text('amount') ?? text('montant'))!);
  if (typeof d.surfaceM2 === 'number') bits.push(`${value('surfaceM2', d.surfaceM2)} m²`);
  if (typeof d.chairs === 'number') bits.push(`${d.chairs} fauteuil${d.chairs > 1 ? 's' : ''}`);
  if (d.premises === 'searching' && typeof d.surfaceM2 !== 'number') bits.push('local pas encore trouvé');
  if (typeof d.budgetMad === 'number') bits.push(`budget de ${value('budgetMad', d.budgetMad)}`);
  if (typeof d.timeline === 'string') bits.push(value('timeline', d.timeline).toLowerCase());
  return `${type}${l.city ? ` à ${l.city}` : ''}${bits.length ? ` : ${bits.join(', ')}` : ''}`;
}
