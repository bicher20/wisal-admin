// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';
import { champ, cliquer, composant, enregistrer, envois, etat, page, type Doc } from './aide/collegue';

/** Champs de l'API des accords, seconde remise (PR #82) : identité vérifiée avant, version envoyée, nom lu par le client, cession. */
vi.mock('next/navigation', async () => ({ ...(await import('./aide/collegue')).fausseNavigation, useParams: () => ({ id: 'l1' }), useRouter: () => ({ push() {}, replace: (u: string) => void adresses.push(u) }) }));
const adresses: string[] = [];
vi.mock('@/lib/api', async (orig) => {
  const faux = (await import('./aide/collegue')).fausseApi(await orig());
  return { ...faux, api: (path: string, init?: { method?: string; body?: unknown; query?: Record<string, unknown> }) => {
    if (init?.query) questions.push([path, init.query]);
    return faux.api(path, init);
  } };
});
/** Recherches faites, avec leurs filtres. */
const questions: [string, Record<string, unknown>][] = [];
const { ApiError } = await import('@/lib/api');
beforeAll(installerNavigateur);
beforeEach(() => {
  etat.appels.length = 0;
  etat.lues.length = 0;
  questions.length = 0;
  adresses.length = 0;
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

describe('versions et champs sans essai propre jusqu’ici', { timeout: 120_000 }, () => {
  const promo = { id: 'p1', code: 'NOEL', kind: 'percent', value: 10, minSubtotalCents: 0, maxUses: null, oncePerCustomer: true, startsAt: null, expiresAt: null, active: true, usedCount: 0, revision: 4 };
  const flash = { id: 'f1', name: 'Soldes', discountPercent: 15, startsAt: '2027-01-01T00:00:00Z', endsAt: '2027-02-01T00:00:00Z', active: true, productIds: ['q1'], revision: 7 };
  const ecran = async () => {
    etat.donnees = { '/api/admin/supply/promos': un(promo), '/api/admin/supply/flash-sales': un(flash) };
    afficher(await page(import('@/app/(admin)/supply/promotions/page')));
  };
  it('code promo : révision de la version relue envoyée', async () => {
    await ecran();
    await trouver('NOEL');
    (etat.donnees['/api/admin/supply/promos'] as { items: Doc[] }).items[0]!.revision = 5;
    await cliquer('Modifier');
    await waitFor(() => champ('percent'), { timeout: 40_000 });
    fireEvent.change(champ('percent'), { target: { value: '20' } });
    enregistrer('percent');
    await waitFor(() => expect(envois()).toHaveLength(1), { timeout: 20_000 });
    expect(envois()[0]).toMatchObject(['PUT', '/api/admin/supply/promos/p1', { value: 20, revision: 5 }]);
  });
  it('vente flash : révision envoyée', async () => {
    await ecran();
    await cliquer('Ventes flash');
    await trouver('Soldes');
    fireEvent.click([...(await trouver('Soldes')).closest('tr')!.querySelectorAll('a')].find((a) => a.textContent === 'Modifier')!);
    await waitFor(() => champ('name'), { timeout: 40_000 });
    fireEvent.change(champ('name'), { target: { value: 'Soldes d’hiver' } });
    enregistrer('name');
    await waitFor(() => expect(envois()).toHaveLength(1), { timeout: 20_000 });
    expect(envois()[0]).toMatchObject(['PUT', '/api/admin/supply/flash-sales/f1', { name: 'Soldes d’hiver', revision: 7 }]);
  });
  it('formation : lien de la classe virtuelle montré ; changé, rien n’est publié', async () => {
    const SESSIONS = '/api/admin/academy/sessions';
    const formation = { id: 'c1', slug: 'c', title: 'Implantologie', summary: 'R', description: 'Programme lu', objectives: [], theme: 't', audiences: [], level: 'l', language: 'fr', format: 'live_online', durationHours: 8, trainers: 'A', accreditation: null, elearningPrice: null, elearningUrl: null, status: 'pending_review', rejectionReason: null, submittedAt: null, organizationName: 'Institut', organizationVerified: true, authorEmail: 'a@a.test', updatedAt: 'v1' };
    const seance = (onlineUrl: string) => un({ id: 's1', startsAt: '2027-03-01T09:00:00Z', endsAt: '2027-03-01T17:00:00Z', city: null, venue: null, online: true, onlineUrl, capacity: 20, seatsTaken: 0, price: 0, status: 'scheduled', cancelReason: null, course: { id: 'c1', slug: 'c', title: 'Implantologie', status: 'pending_review', format: 'live_online' }, organizationName: 'Institut', counts: { confirmed: 0, waitlisted: 0, pendingPayment: 0, cancelled: 0, paidOnline: 0 } });
    etat.donnees = { '/api/admin/academy/courses': un(formation), [SESSIONS]: seance('https://salle.test/a'), '/api/academy/meta': { themes: {}, audiences: {}, levels: {}, languages: {}, formats: {} } };
    afficher(await page(import('@/app/(admin)/academy/page')));
    await cliquer('Implantologie');
    expect(await trouver(/https:\/\/salle\.test\/a/)).toBeTruthy();
    etat.donnees[SESSIONS] = seance('https://autre.test/b');
    await cliquer('Approuver et publier');
    expect((await trouver(/Rien n’a été publié/)).textContent).toContain('Sessions');
    expect(envois()).toEqual([]);
  });
  it('accord demandé, adresse du client effacée entre-temps (NO_CLIENT_EMAIL) : dit, demande relue', async () => {
    const LEAD = '/api/admin/crm/leads/l1';
    const demande = (email: string | null) => ({ id: 'l1', reference: 'D-1', rubric: 'finance', type: 'devis', city: 'Fès', stage: 'new', stageLabel: 'Nouveau', stageKind: 'open', assigneeId: null, slaDueAt: '2099-01-01T00:00:00Z', firstContactAt: null, closedAt: null, invoicedAt: null, createdAt: '2026-12-01T10:00:00Z', partnerConsentAt: null, message: null, source: null, data: {}, requester: null, guest: { name: 'Lina K', email, phone: '06' }, labels: [], events: [], consents: [], consentRequests: [] });
    etat.donnees = { [LEAD]: demande('l@a.test'), [PARTENAIRES]: { items: [partenaire()] } };
    afficher(await page(import('@/app/(admin)/crm/[id]/page')));
    const bouton = await trouver('Demander l’accord');
    etat.refus = () => {
      etat.donnees[LEAD] = demande(null);
      return new ApiError(409, 'NO_CLIENT_EMAIL', 'L’adresse de ce client a été effacée.');
    };
    fireEvent.click(bouton);
    expect(await trouver('L’adresse de ce client a été effacée.')).toBeTruthy();
    expect(await trouver(/n’a pas d’adresse e-mail/)).toBeTruthy();
  });
});

describe('cession créée par l’équipe d’après une demande', { timeout: 120_000 }, () => {
  const LEAD = '/api/admin/crm/leads/l1';
  const OWNERS = '/api/admin/content/owners';
  const demande = (data: Doc) => ({ id: 'l1', reference: 'D-1', rubric: 'transfer', type: 'cession_cabinet', city: 'Fès', stage: 'new', stageLabel: 'Nouveau', stageKind: 'open', assigneeId: null, slaDueAt: '2099-01-01T00:00:00Z', firstContactAt: null, closedAt: null, invoicedAt: null, createdAt: '2026-12-01T10:00:00Z', partnerConsentAt: null, message: null, source: null, data, requester: { id: 'u9', firstName: 'Lina', lastName: 'K', email: 'l@a.test', phone: '06' }, guest: null, labels: [], events: [], consents: [], consentRequests: [] });
  const compte = (organizations: Doc[]) => ({ items: [{ id: 'autre', name: 'Autre', email: 'autre.l@a.test', accountType: 'practitioner', status: 'active', organizations: [] }, { id: 'u9', name: 'Lina K', email: 'l@a.test', accountType: 'practitioner', status: 'active', organizations }] });
  const RIF = { id: 'o1', name: 'Clinique Rif', type: 'cabinet', role: 'admin' };
  const ouvrir = async (data: Doc, organizations: Doc[] = [RIF]) => {
    etat.donnees = { [LEAD]: demande(data), [OWNERS]: compte(organizations) };
    afficher(await composant(import('@/components/content/listing-editor'), 'ListingCreate', { rubric: 'transfer', leadId: 'l1', onCreated: () => undefined }));
    await waitFor(() => champ('title'), { timeout: 40_000 });
  };
  const choix = (id: string) => waitFor(() => champ(id).closest('.ant-select')!.textContent, { timeout: 20_000 });
  it.each([
    ['au nom de la structure', { onBehalfOf: 'organization', organizationId: 'o1', organizationName: 'Clinique Rif' }, 'Clinique Rif'],
    ['en son nom', { onBehalfOf: 'self' }, 'La personne, en son nom'],
  ])('%s : compte et choix repris de la demande', async (_n, data, attendu) => {
    await ouvrir(data);
    expect(await trouver(/D’après la demande D-1/)).toBeTruthy();
    expect(document.querySelector('[data-testid=owner-select]')!.textContent).toContain('Lina K');
    expect(await choix('organizationId')).toContain(attendu);
  });
  it('envoyée avec le compte et la structure de la demande', async () => {
    await ouvrir({ onBehalfOf: 'organization', organizationId: 'o1', organizationName: 'Clinique Rif' });
    const { creationBody } = await import('@/components/content/listing-editor');
    expect(creationBody('transfer', { ownerId: 'u9', organizationId: 'o1', title: 'T' })).toMatchObject({ rubric: 'transfer', ownerId: 'u9', organizationId: 'o1' });
    expect(creationBody('transfer', { ownerId: 'u9', organizationId: 'self', title: 'T' })).toMatchObject({ organizationId: null });
    expect(creationBody('transfer', { ownerId: 'u9', title: 'T' }).organizationId).toBeUndefined();
  });
  it('structure que la personne n’administre plus : dite par son nom, rien n’est choisi d’office', async () => {
    await ouvrir({ onBehalfOf: 'organization', organizationId: 'o1', organizationName: 'Clinique Rif' }, [{ ...RIF, id: 'o2', name: 'Autre cabinet' }]);
    expect((await trouver(/n’administre plus/)).textContent).toContain('Clinique Rif');
    expect(await choix('organizationId')).not.toContain('Autre cabinet');
  });
  it('Q1 : simple membre aujourd’hui : même avertissement, structure ni choisie ni choisissable', async () => {
    await ouvrir({ onBehalfOf: 'organization', organizationId: 'o1', organizationName: 'Clinique Rif' }, [{ ...RIF, role: 'member' }, { ...RIF, id: 'o2', name: 'Cabinet Tenu', role: 'owner' }]);
    expect((await trouver(/n’administre plus/)).textContent).toContain('Clinique Rif');
    const liste = await waitFor(() => champ('organizationId').closest('.ant-select')!, { timeout: 20_000 });
    expect(liste.textContent).not.toContain('Clinique Rif');
    fireEvent.mouseDown(liste.querySelector('.ant-select-selector, .ant-select-content') ?? liste);
    const options = () => [...document.querySelectorAll('.ant-select-item-option')].map((x) => x.textContent ?? '');
    await waitFor(() => expect(options().some((o) => o.startsWith('Cabinet Tenu'))).toBe(true), { timeout: 20_000 });
    expect(options().some((o) => o.startsWith('Clinique Rif'))).toBe(false);
  });
  it('Q1 : simple membre et rien d’autre : le choix reste demandé, jamais « en son nom » sans le dire', async () => {
    await ouvrir({ onBehalfOf: 'organization', organizationId: 'o1', organizationName: 'Clinique Rif' }, [{ ...RIF, role: 'member' }]);
    await waitFor(() => champ('organizationId'), { timeout: 20_000 });
    fireEvent.click(await trouver('Créer en brouillon'));
    expect(await trouver(/Dites au nom de qui/)).toBeTruthy();
  });
  it('Q4 : compte cherché par son identifiant', async () => {
    await ouvrir({ onBehalfOf: 'self' });
    expect(questions.filter(([p]) => p === OWNERS).map(([, q]) => q)).toEqual([{ q: 'u9' }]);
  });
  it('Q5 : cession déjà créée depuis la demande : dite avant d’en créer une autre', async () => {
    const LISTE = '/api/admin/content/listings';
    etat.donnees = { [LEAD]: demande({ onBehalfOf: 'self' }), [OWNERS]: compte([]), [LISTE]: { items: [{ id: 'a1', title: 'Cabinet déjà créé', status: 'draft', createdAt: '2026-12-10T10:00:00Z' }, { id: 'a0', title: 'Cession d’avant', status: 'archived', createdAt: '2025-01-01T10:00:00Z' }], total: 2 } };
    afficher(await composant(import('@/components/content/listing-editor'), 'ListingCreate', { rubric: 'transfer', leadId: 'l1', onCreated: () => undefined }));
    const avis = await screen.findByTestId('cession-deja-creee', {}, { timeout: 40_000 });
    expect(avis.textContent).toContain('Cabinet déjà créé');
    expect(avis.textContent).not.toContain('Cession d’avant');
    expect(questions).toContainEqual([LISTE, expect.objectContaining({ rubric: 'transfer', ownerId: 'u9' })]);
  });
  it('Q5 : la création ne se rouvre pas : adresse nettoyée dès l’ouverture, et rien au retour sur l’onglet', async () => {
    etat.adresse = 'demande=l1';
    etat.donnees = { [LEAD]: demande({ onBehalfOf: 'self' }), [OWNERS]: compte([]) };
    afficher(await page(import('@/app/(admin)/transfer/page')));
    await trouver(/D’après la demande D-1/);
    expect(adresses).toEqual(['/transfer']);
    await cliquer('Demandes d’accès aux dossiers');
    await waitFor(() => expect(screen.queryByText(/D’après la demande D-1/)).toBeNull(), { timeout: 20_000 });
    await cliquer('Annonces');
    await screen.findByTestId('new-listing', {}, { timeout: 40_000 });
    await new Promise((r) => setTimeout(r, 500));
    expect(screen.queryByText(/D’après la demande D-1/)).toBeNull();
  });
  it('depuis la fiche de la demande : lien vers la création', async () => {
    etat.donnees = { [LEAD]: demande({ onBehalfOf: 'self' }) };
    afficher(await page(import('@/app/(admin)/crm/[id]/page')));
    const lien = (await trouver('Créer l’annonce de cession')).closest('a')!;
    expect(lien.getAttribute('href')).toBe('/transfer?demande=l1');
  });
});

describe('projet : accord retiré (K9)', { timeout: 120_000 }, () => {
  it('« Pas d’accord en cours » dans la fiche, jamais « En attente »', async () => {
    const PROJETS = '/api/admin/designbuild/projects';
    const p = { id: 'j1', leadId: 'l1', reference: 'PJ-1', rubric: 'design', city: 'Fès', details: {}, status: 'forwarded', createdAt: '2026-12-01T10:00:00Z', wishedProfileIds: [], partnerConsent: false, generalConsentAt: null, events: [], documents: [], forwards: [{ forwardId: 'f1', forwardStatus: 'sent', profileSlug: 'f1', proName: 'Atelier Un', verified: true, quoteId: null, amountMad: null, delayWeeks: null, quotedAt: null, consentAt: null }] };
    const lead = { id: 'l1', reference: 'D-1', rubric: 'design', type: 'brief_conception', city: 'Fès', subjectType: 'project_request', subjectId: 'j1', stage: 'new', stageLabel: 'Nouveau', stageKind: 'open', assigneeId: null, slaDueAt: '2099-01-01T00:00:00Z', firstContactAt: null, closedAt: null, invoicedAt: null, createdAt: '2026-12-01T10:00:00Z', partnerConsentAt: null, message: null, source: null, data: {}, requester: null, guest: { name: 'Lina K', email: 'l@a.test', phone: '06' }, labels: [], events: [], consents: [], consentRequests: [] };
    etat.donnees = { [`${PROJETS}/j1`]: p, '/api/admin/crm/leads/l1': lead };
    afficher(await page(import('@/app/(admin)/crm/[id]/page')));
    const tr = await screen.findByTestId('pro-f1', {}, { timeout: 40_000 });
    expect(tr.textContent).toContain('Pas d’accord en cours');
    expect(tr.textContent).not.toContain('En attente');
  });
});
