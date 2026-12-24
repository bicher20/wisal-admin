// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { afficher, installerNavigateur } from './aide/ecran';
import { envois, etat, page, type Doc } from './aide/collegue';

/** Badge « vérifié » (H1) : la décision porte sur l'identité affichée. Changée entre-temps : rien ne part, ancienne et nouvelle valeur montrées. */
vi.mock('next/navigation', async () => (await import('./aide/collegue')).fausseNavigation);
vi.mock('@/lib/api', async (orig) => (await import('./aide/collegue')).fausseApi(await orig()));
const { ApiError } = await import('@/lib/api');
beforeAll(installerNavigateur);
beforeEach(() => {
  etat.appels.length = 0;
  etat.lues.length = 0;
  Object.assign(etat, { refus: null, ancienne: false, droits: null, donnees: {}, adresse: '' });
});
afterEach(cleanup);
const ORGS = '/api/admin/organizations';
const PROS = '/api/admin/verifications';
const structure = (over: Doc = {}) => ({ id: 'o1', type: 'lab', name: 'Labo Atlas', city: 'Fès', verificationStatus: 'pending', rejectionReason: null, createdAt: '2026-12-01T10:00:00Z', updatedAt: 'v1', ...over });
const praticien = (over: Doc = {}) => ({ id: 'u1', firstName: 'Lina', lastName: 'K', email: 'l@a.test', phone: '0600000000', professionalNumber: 'CD-1234', createdAt: '2026-12-01T10:00:00Z', ...over });
const liste = (...x: Doc[]) => ({ items: x, total: x.length });
const trouver = (t: string | RegExp) => screen.findByText(t, {}, { timeout: 40_000 });
type Cas = { chemin: string; doc: (o?: Doc) => Doc; ecran: () => Promise<ReactNode>; vu: string; valider: string; change: Doc; avis: string[]; envoi: string; date?: string };
const verifs = () => page(import('@/app/(admin)/verifications/page'));
const CAS: [string, Cas][] = [
  ['structure', { chemin: ORGS, doc: structure, ecran: () => ((etat.adresse = 'onglet=organisations'), verifs()), vu: 'Labo Atlas', valider: 'Valider', change: { name: 'Clinique Rif', updatedAt: 'v2' }, avis: ['Nom', 'Labo Atlas', 'Clinique Rif'], envoi: `${ORGS}/o1/decision`, date: 'v1' }],
  ['praticien', { chemin: PROS, doc: praticien, ecran: verifs, vu: 'CD-1234', valider: 'Valider', change: { professionalNumber: 'CD-9999' }, avis: ['N° d’inscription', 'CD-1234', 'CD-9999'], envoi: `${PROS}/u1` }],
  ['laboratoire', { chemin: ORGS, doc: structure, ecran: () => page(import('@/app/(admin)/lab/page')), vu: 'Labo Atlas', valider: 'Vérifier', change: { city: 'Meknès', updatedAt: 'v2' }, avis: ['Ville', 'Fès', 'Meknès'], envoi: `${ORGS}/o1/decision`, date: 'v1' }],
];
const ouvrir = async (c: Cas) => {
  etat.donnees = { [c.chemin]: liste(c.doc()) };
  afficher(await c.ecran());
  await trouver(c.vu);
};
const bouton = (t: string) => screen.getAllByText(t).map((e) => e.closest('button')).filter((b) => b && b.closest('td')).at(-1)!;

describe('vérification d’une identité', { timeout: 120_000 }, () => {
  it.each(CAS)('%s inchangé : la décision part, avec la date de la version lue si l’API la donne', async (_n, c) => {
    await ouvrir(c);
    fireEvent.click(bouton(c.valider));
    await waitFor(() => expect(envois()).toEqual([['POST', c.envoi, { decision: 'approve', ...(c.date ? { updatedAt: c.date } : {}) }]]), { timeout: 20_000 });
  });
  it.each(CAS)('%s, API d’avant : la décision part sans la date', async (_n, c) => {
    etat.ancienne = true;
    await ouvrir(c);
    fireEvent.click(bouton(c.valider));
    await waitFor(() => expect(envois()).toEqual([['POST', c.envoi, { decision: 'approve' }]]), { timeout: 20_000 });
  });
  it.each(CAS)('%s changé depuis l’affichage : rien ne part, ancienne et nouvelle valeur montrées, puis décision possible', async (_n, c) => {
    await ouvrir(c);
    etat.donnees[c.chemin] = liste(c.doc(c.change));
    fireEvent.click(bouton(c.valider));
    const avis = await screen.findByTestId('identite-changee', {}, { timeout: 20_000 });
    for (const t of c.avis) expect(avis.textContent).toContain(t);
    expect(envois()).toEqual([]);
    await waitFor(() => expect(bouton(c.valider).closest('tr')!.textContent).toContain(c.avis[2]), { timeout: 20_000 });
    fireEvent.click(bouton(c.valider));
    await waitFor(() => expect(envois()).toHaveLength(1), { timeout: 20_000 });
    await waitFor(() => expect(screen.queryByTestId('identite-changee')).toBeNull());
  });
  it.each(CAS)('%s changé pendant la décision (409 de l’API) : dit, nouvelle valeur montrée', async (_n, c) => {
    await ouvrir(c);
    etat.refus = () => {
      etat.donnees[c.chemin] = liste(c.doc(c.change));
      return new ApiError(409, 'IDENTITY_CHANGED', 'Cette fiche a changé.');
    };
    fireEvent.click(bouton(c.valider));
    const avis = await screen.findByTestId('identite-changee', {}, { timeout: 20_000 });
    expect(avis.textContent).toContain(c.avis[2]);
  });
  it.each(CAS)('%s traité ou retiré entre-temps : dit, rien ne part', async (_n, c) => {
    await ouvrir(c);
    etat.donnees[c.chemin] = liste();
    fireEvent.click(bouton(c.valider));
    expect(await trouver(/n’est plus à traiter/)).toBeTruthy();
    expect(envois()).toEqual([]);
  });
  it.each(CAS)('%s, refus motivé d’une fiche changée : rien ne part non plus', async (_n, c) => {
    await ouvrir(c);
    etat.donnees[c.chemin] = liste(c.doc(c.change));
    fireEvent.click(bouton('Refuser'));
    fireEvent.change(await waitFor(() => document.querySelector<HTMLTextAreaElement>('.ant-modal textarea') ?? Promise.reject(new Error('pas ouvert')), { timeout: 20_000 }), { target: { value: 'Numéro absent' } });
    fireEvent.click(document.querySelector('.ant-modal-confirm-btns button:last-child')!);
    await screen.findByTestId('identite-changee', {}, { timeout: 20_000 });
    expect(envois()).toEqual([]);
  });
});
