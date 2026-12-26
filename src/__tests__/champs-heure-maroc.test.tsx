// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { afficher, installerNavigateur, saisirDate } from './aide/ecran';
import { cliquer, composant, envois, etat, page, type Doc } from './aide/collegue';
import { anciennesDonnees } from './aide/fuseaux';

/** N3 : poste réglé sur Paris, navigateur aux anciennes données de fuseaux. Les champs lisent et écrivent l'heure du Maroc. */
vi.mock('next/navigation', async () => (await import('./aide/collegue')).fausseNavigation);
vi.mock('@/lib/api', async (orig) => (await import('./aide/collegue')).fausseApi(await orig()));
vi.mock('@/components/cms/block-editor', () => ({ BlockEditor: () => null, cleanBlocks: (b: unknown) => b ?? [] }));
beforeAll(installerNavigateur);
beforeEach(() => {
  vi.stubEnv('TZ', 'Europe/Paris');
  anciennesDonnees();
  etat.appels.length = 0;
  Object.assign(etat, { refus: null, ancienne: false, droits: null, donnees: {}, adresse: '' });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const LONG = 'Texte enregistré, assez long pour passer les contrôles de longueur du formulaire de cette fiche.';
const un = (x: Doc) => ({ items: [x], total: 1 });
/** 2 h 30 le 28/03/2027 n'existe pas à Paris (passage à l'heure d'été) : un champ à l'heure du poste ne peut même pas l'afficher. */
const DEBUT = '2027-03-28T02:30:00.000Z';
const FIN = '2027-04-02T17:00:00.000Z';

type Cas = { chemin: string; doc: () => Doc; rendre: () => Promise<ReactNode>; ouvrir: () => Promise<unknown>; champs: number; envoi: Doc };
const modifier = (onglet?: string) => async () => {
  if (onglet) await cliquer(onglet);
  const lignes = await waitFor(() => {
    const l = [...document.querySelectorAll('.ant-tabs-tabpane-active, body')].flatMap((e) => [...e.querySelectorAll('a, button')]).filter((e) => e.textContent === 'Modifier' && !e.closest('.ant-tabs-tabpane-hidden'));
    if (!l.length) throw new Error('liste pas encore affichée');
    return l;
  }, { timeout: 40_000 });
  fireEvent.click(lignes[0]!);
};
const CAS: [string, Cas][] = [
  ['session de formation', {
    chemin: '/api/admin/content/courses/c1', rendre: () => composant(import('@/components/content/content-courses'), 'CourseEditor', { id: 'c1', onChanged: () => undefined }), ouvrir: modifier('Sessions (1)'), champs: 3,
    doc: () => ({ id: 'c1', slug: 'c', title: 'Implantologie avancée', summary: LONG, description: LONG, objectives: [], theme: 'implantologie', audiences: ['dentist'], level: 'all', format: 'in_person', language: 'fr', durationHours: 8, trainers: 'Dr A', accreditation: null, elearningPrice: null, elearningUrl: null, status: 'published', organizationId: null, organizationName: 'Wisal', updatedAt: 'v1', tags: [], sessions: [{ id: 's1', startsAt: DEBUT, endsAt: FIN, city: 'Fès', venue: 'Salle A', onlineUrl: null, capacity: 20, seatsTaken: 0, price: 500, registrationDeadline: null, status: 'scheduled', cancelReason: null }], trash: null, impact: {} }),
    envoi: { startsAt: '2027-03-29T10:00:00.000Z', endsAt: FIN, registrationDeadline: null },
  }],
  ['événement Campus', {
    chemin: '/api/admin/campus/events', rendre: () => page(import('@/app/(admin)/career/page')), ouvrir: modifier('Événements Campus'), champs: 2,
    doc: () => un({ id: 'e1', title: 'Journée portes ouvertes', kind: 'open_day', description: LONG, city: 'Fès', venue: null, startsAt: DEBUT, endsAt: FIN, organizer: null, externalUrl: null, status: 'draft' }),
    envoi: { startsAt: '2027-03-29T10:00:00.000Z' },
  }],
  ['mise en avant « À la une »', {
    chemin: '/api/admin/promotions', rendre: () => page(import('@/app/(admin)/moderation/a-la-une/page')), ouvrir: modifier(), champs: 2,
    doc: () => un({ id: 'm1', listingId: 'a1', kind: 'editorial', priority: 5, startsAt: DEBUT, endsAt: FIN, status: 'active', note: null, listing: { id: 'a1', title: 'Cabinet', slug: 's', rubric: 'immo', city: 'Fès', status: 'published', expiresAt: null }, eligible: true, live: false, impressions: 0, clicks: 0 }),
    envoi: { startsAt: '2027-03-29T10:00:00.000Z' },
  }],
  ['campagne publicitaire', {
    chemin: '/api/admin/ads', rendre: () => page(import('@/app/(admin)/publicites/page')), ouvrir: modifier(), champs: 2,
    doc: () => ({ placements: { home: 'Accueil' }, ...un({ id: 'ad1', advertiserName: 'Annonceur', organizationId: null, placement: 'home', title: 'Campagne A', text: null, imageKey: null, href: 'https://a.test', rubric: null, startsAt: DEBUT, endsAt: FIN, priority: 0, active: false, impressions: 1 }) }),
    envoi: { startsAt: '2027-03-29T10:00:00.000Z' },
  }],
  ['code promo', {
    chemin: '/api/admin/supply/promos', rendre: () => page(import('@/app/(admin)/supply/promotions/page')), ouvrir: modifier(), champs: 2,
    doc: () => un({ id: 'c1', code: 'NOEL', kind: 'percent', value: 10, minSubtotalCents: 0, maxUses: null, usedCount: 3, oncePerCustomer: true, startsAt: DEBUT, expiresAt: FIN, active: true }),
    envoi: { startsAt: '2027-03-29T10:00:00.000Z', expiresAt: FIN },
  }],
  ['vente flash', {
    chemin: '/api/admin/supply/flash-sales', rendre: () => page(import('@/app/(admin)/supply/promotions/page')), ouvrir: modifier('Ventes flash'), champs: 2,
    doc: () => un({ id: 'f1', name: 'Soldes', discountPercent: 15, startsAt: DEBUT, endsAt: FIN, active: true, productIds: ['p1'] }),
    envoi: { startsAt: '2027-03-29T10:00:00.000Z', endsAt: FIN },
  }],
];
const dates = () => [...document.querySelectorAll<HTMLInputElement>('.ant-modal .ant-picker input')];

describe('champs de date et heure à l’heure du Maroc', { timeout: 120_000 }, () => {
  it.each(CAS)('%s : heure enregistrée affichée telle quelle, heure tapée envoyée telle quelle', async (_, cas) => {
    etat.donnees = { [cas.chemin]: cas.doc() };
    afficher(await cas.rendre());
    await cas.ouvrir();
    await waitFor(() => expect(dates()).toHaveLength(cas.champs), { timeout: 40_000 });
    expect(dates().slice(0, 2).map((d) => d.value)).toEqual(['28/03/2027 02:30', '02/04/2027 17:00']);
    const periode = !!document.querySelector('.ant-modal .ant-picker-range');
    await saisirDate(dates()[0]!, '29/03/2027 10:00');
    if (periode) await saisirDate(dates()[1]!, '02/04/2027 17:00');
    fireEvent.click([...document.querySelectorAll<HTMLButtonElement>('.ant-modal-footer button')].find((b) => b.textContent === 'Enregistrer')!);
    await waitFor(() => expect(envois()).toHaveLength(1), { timeout: 20_000 });
    expect(envois()[0]![2]).toMatchObject(cas.envoi);
  });

  it('publication programmée d’une page : l’heure tapée est celle du Maroc', async () => {
    const chemin = '/api/admin/cms/pages/undefined';
    etat.donnees = { [chemin]: { id: 'p1', type: 'article', slug: 'mon-article', locale: 'fr', title: 'Titre initial', status: 'draft', publishAt: null, version: 1, updatedAt: DEBUT, excerpt: '', coverKey: null, rubric: null, city: null, blocks: [], seo: {}, publishedAt: null, draft: null, draftUpdatedAt: null, draftUpdatedById: null } };
    afficher(await page(import('@/app/(admin)/cms/pages/[id]/page')));
    await saisirDate(await screen.findByPlaceholderText('Date de publication', {}, { timeout: 40_000 }), '28/03/2027 02:30');
    await cliquer('Programmer');
    await waitFor(() => expect(envois().at(-1)).toEqual(['POST', `${chemin}/publication`, { action: 'schedule', publishAt: DEBUT }]), { timeout: 20_000 });
  });

  it('date sans heure (disponibilité, début d’un contrat) : jamais décalée', async () => {
    const { ProForm, ProFormDatePicker } = await import('@ant-design/pro-components');
    const recu = vi.fn();
    afficher(<ProForm initialValues={{ debut: '2027-01-20' }} onFinish={async (v) => recu(v)}><ProFormDatePicker name="debut" label="Début" fieldProps={{ format: 'DD/MM/YYYY' }} /></ProForm>);
    await waitFor(() => expect(document.querySelector<HTMLInputElement>('.ant-picker input')?.value).toBe('20/01/2027'), { timeout: 20_000 });
    fireEvent.click(document.querySelector('button.ant-btn-primary')!);
    await waitFor(() => expect(recu).toHaveBeenCalledWith({ debut: '2027-01-20' }), { timeout: 20_000 });
  });
});
