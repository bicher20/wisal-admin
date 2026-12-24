// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';
import { champ, cliquer, composant, enregistrer, envois, etat, page, type Doc } from './aide/collegue';

/** Champs de l'API des accords, seconde remise (PR #82) : identité vérifiée avant, version envoyée, nom lu par le client, cession. */
vi.mock('next/navigation', async () => ({ ...(await import('./aide/collegue')).fausseNavigation, useParams: () => ({ id: 'l1' }) }));
vi.mock('@/lib/api', async (orig) => (await import('./aide/collegue')).fausseApi(await orig()));
const { ApiError } = await import('@/lib/api');
beforeAll(installerNavigateur);
beforeEach(() => {
  etat.appels.length = 0;
  etat.lues.length = 0;
  sessionStorage.clear();
  Object.assign(etat, { refus: null, ancienne: false, droits: null, donnees: {}, adresse: '' });
});
afterEach(cleanup);
const trouver = (t: string | RegExp) => screen.findByText(t, {}, { timeout: 40_000 });
const un = (x: Doc) => ({ items: [x], total: 1 });
const PARTENAIRES = '/api/admin/partners';
const partenaire = (over: Doc = {}): Doc => ({ id: 'pa', name: 'Banque Atlas', organizationId: 'o1', organizationName: 'Studio B', shownName: 'Studio B', rubrics: ['finance'], active: true, activeConsents: 0, accepted: false, ...over });

describe('identité vérifiée puis modifiée', { timeout: 120_000 }, () => {
  it.each([
    ['praticien', '/api/admin/verifications', '', { id: 'u1', firstName: 'Lina', lastName: 'K', email: 'l@a.test', phone: '06', professionalNumber: 'CD-9', city: 'Rabat', createdAt: '2026-12-01T10:00:00Z', updatedAt: 'v1', previous: { firstName: 'Lina', lastName: 'K', professionalNumber: 'CD-1', city: 'Fès' } }, ['CD-1', 'CD-9', 'Fès', 'Rabat']],
    ['structure', '/api/admin/organizations', 'onglet=organisations', { id: 'o1', type: 'lab', name: 'Clinique Rif', city: 'Fès', verificationStatus: 'pending', rejectionReason: null, createdAt: '2026-12-01T10:00:00Z', updatedAt: 'v1', previous: { name: 'Labo Atlas', type: 'lab', city: 'Fès' } }, ['Labo Atlas', 'Clinique Rif']],
  ])('%s : ce qui avait été vérifié et ce qui a changé, avant la décision', async (_n, chemin, adresse, ligne, textes) => {
    etat.adresse = adresse;
    etat.donnees = { [chemin]: un(ligne) };
    afficher(await page(import('@/app/(admin)/verifications/page')));
    const avant = await screen.findByTestId('identite-avant', {}, { timeout: 40_000 });
    for (const t of textes) expect(avant.textContent).toContain(t);
    // Un champ inchangé n'est pas cité
    if (_n === 'structure') expect(avant.textContent).not.toContain('Ville');
  });
});

describe('version lue envoyée avec l’écriture', { timeout: 120_000 }, () => {
  it('publicité : updatedAt de la version relue ; refus CAMPAIGN_CHANGED : liste relue', async () => {
    const ads = { placements: { home: 'Accueil' }, items: [{ id: 'ad1', advertiserName: 'Annonceur', organizationId: null, placement: 'home', title: 'Campagne A', text: null, imageKey: null, href: 'https://a.test', rubric: null, startsAt: '2027-01-01T00:00:00Z', endsAt: '2027-02-01T00:00:00Z', priority: 3, active: false, updatedAt: 'v7' }] };
    etat.donnees = { '/api/admin/ads': ads };
    afficher(await page(import('@/app/(admin)/publicites/page')));
    await cliquer('Modifier');
    await waitFor(() => champ('title'), { timeout: 40_000 });
    etat.refus = () => new ApiError(409, 'CAMPAIGN_CHANGED', 'Cette campagne a changé.');
    fireEvent.change(champ('title'), { target: { value: 'Campagne B' } });
    const avant = etat.lectures('/api/admin/ads');
    enregistrer('title');
    await trouver('Cette campagne a changé.');
    expect(envois()).toEqual([['PATCH', '/api/admin/ads/ad1', { title: 'Campagne B', updatedAt: 'v7' }]]);
    await waitFor(() => expect(etat.lectures('/api/admin/ads')).toBeGreaterThan(avant + 1), { timeout: 20_000 });
  });
  it('mise à la une reprise, produit publié : updatedAt', async () => {
    etat.donnees = { '/api/admin/promotions': un({ id: 'm1', listingId: 'a1', kind: 'editorial', priority: 5, startsAt: '2027-01-01T00:00:00Z', endsAt: '2027-02-01T00:00:00Z', status: 'paused', note: null, updatedAt: 'v3', listing: { id: 'a1', title: 'Cabinet', slug: 's', rubric: 'immo', city: 'Fès', status: 'published', expiresAt: null }, eligible: true, live: false, impressions: 0, clicks: 0 }) };
    afficher(await page(import('@/app/(admin)/moderation/a-la-une/page')));
    await cliquer('Reprendre');
    await waitFor(() => expect(envois()).toEqual([['PATCH', '/api/admin/promotions/m1', { status: 'active', updatedAt: 'v3' }]]), { timeout: 20_000 });
    cleanup();
    etat.appels.length = 0;
    const p = { id: 'q1', slug: 'x', name: 'Autoclave', brand: null, model: null, condition: 'new', priceMode: 'quote', price: null, sellerType: 'wisal', sellerName: null };
    etat.donnees = { '/api/equip/products/x': { ...p, description: 'D', specs: {}, warrantyMonths: null, services: [], breadcrumb: [], photos: [], updatedAt: 'v5' } };
    afficher(await composant(import('@/components/equip/publish-product'), 'PublishProduct', { p, onDone: () => undefined }));
    fireEvent.click(await screen.findByTestId('publier-produit', {}, { timeout: 40_000 }));
    await waitFor(() => expect(envois()).toEqual([['POST', '/api/admin/equip/products/q1/status', { status: 'published', updatedAt: 'v5' }]]), { timeout: 20_000 });
  });
});

describe('partenaires', { timeout: 120_000 }, () => {
  it('nom lu par le client montré quand il diffère', async () => {
    etat.donnees = { [PARTENAIRES]: { items: [partenaire()] } };
    afficher(await page(import('@/app/(admin)/crm/partenaires/page')));
    expect(await trouver(/Le client lit : Studio B/)).toBeTruthy();
  });
  it('structure cherchée avec le droit commercial, à partir de deux lettres', async () => {
    etat.donnees = { [PARTENAIRES]: { items: [] }, '/api/admin/partners/organizations': { items: [{ id: 'o7', name: 'Banque Neuve SA', city: 'Fès' }] } };
    afficher(await page(import('@/app/(admin)/crm/partenaires/page')));
    await cliquer('Nouveau partenaire');
    const c = await waitFor(() => champ('organizationId'), { timeout: 40_000 });
    fireEvent.mouseDown(c.closest('.ant-select')!.querySelector('.ant-select-selector, .ant-select-content') ?? c);
    expect(etat.lectures('/api/admin/partners/organizations')).toBe(0);
    fireEvent.change(c, { target: { value: 'ba' } });
    await waitFor(() => expect([...document.querySelectorAll('.ant-select-item-option')].map((x) => x.textContent)).toContain('Banque Neuve SA · Fès'), { timeout: 20_000 });
    expect(etat.lectures('/api/admin/content/organizations')).toBe(0);
  });
});

describe('cession', { timeout: 120_000 }, () => {
  it('demande : au nom de qui, sans identifiant technique', async () => {
    etat.donnees = { '/api/admin/crm/leads/l1': { id: 'l1', reference: 'D-1', rubric: 'transfer', type: 'cession_cabinet', city: 'Fès', stage: 'new', stageLabel: 'Nouveau', stageKind: 'open', assigneeId: null, slaDueAt: '2099-01-01T00:00:00Z', firstContactAt: null, closedAt: null, invoicedAt: null, createdAt: '2026-12-01T10:00:00Z', partnerConsentAt: null, message: null, source: null, data: { onBehalfOf: 'organization', organizationId: '7d1c-technique', organizationName: 'Clinique Rif' }, requester: null, guest: { name: 'Lina K', email: 'l@a.test', phone: '06' }, labels: [], events: [], consents: [], consentRequests: [] } };
    afficher(await page(import('@/app/(admin)/crm/[id]/page')));
    expect(await trouver('Clinique Rif')).toBeTruthy();
    expect(await trouver('Sa structure')).toBeTruthy();
    expect(document.body.textContent).not.toContain('7d1c-technique');
  });
});

describe('projet : accord retiré (K9)', { timeout: 120_000 }, () => {
  it('« Pas d’accord en cours » dans le tableau, jamais « En attente »', async () => {
    const PROJETS = '/api/admin/designbuild/projects';
    const p = { id: 'j1', leadId: 'l1', reference: 'PJ-1', rubric: 'design', city: 'Fès', details: {}, status: 'forwarded', createdAt: '2026-12-01T10:00:00Z', wishedProfileIds: [], partnerConsent: false, generalConsentAt: null, events: [], documents: [], forwards: [{ forwardId: 'f1', forwardStatus: 'sent', profileSlug: 'f1', proName: 'Atelier Un', verified: true, quoteId: null, amountMad: null, delayWeeks: null, quotedAt: null, consentAt: null }] };
    etat.donnees = { [PROJETS]: un(p), [`${PROJETS}/j1`]: p };
    afficher(await page(import('@/app/(admin)/design-build/page')));
    await cliquer('PJ-1');
    const tr = (await trouver('Atelier Un')).closest('tr')!;
    expect(tr.textContent).toContain('Pas d’accord en cours');
    expect(tr.textContent).not.toContain('En attente');
  });
});
