// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { afficher, installerNavigateur } from './aide/ecran';
import { champ, choisir, cliquer, composant, enregistrer, envois, etat, page, pret, type Doc } from './aide/collegue';

/** Toute publication porte sur ce qui a été affiché (G3) ; newsletter en cours d'envoi. */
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
const LONG = 'Texte enregistré, assez long pour passer les contrôles de longueur du formulaire de cette fiche.';
const trouver = (t: string | RegExp) => screen.findByText(t, {}, { timeout: 40_000 });
const bouton = (t: string) => screen.getAllByText(t).at(-1)!.closest('button') as HTMLButtonElement;
const onChanged = () => undefined;
const un = (x: Doc) => ({ items: [x], total: 1 });

describe('formation soumise par un organisme', { timeout: 120_000 }, () => {
  const LISTE = '/api/admin/academy/courses';
  const SESSIONS = '/api/admin/academy/sessions';
  const DECIDER = '/api/admin/academy/courses/c1/decision';
  const formation = (over: Doc = {}) => ({ id: 'c1', slug: 'c', title: 'Implantologie', summary: 'Résumé lu', description: 'Programme lu', objectives: [], theme: 'implantologie', audiences: ['dentist'], level: 'advanced', language: 'fr', format: 'elearning', durationHours: 8, trainers: 'Dr A', accreditation: null, elearningPrice: 500, elearningUrl: 'https://cours.test/a', status: 'pending_review', rejectionReason: null, submittedAt: null, organizationName: 'Institut', organizationVerified: true, authorEmail: 'a@a.ma', updatedAt: 'v1', ...over });
  const seance = (over: Doc = {}) => ({ id: 's1', startsAt: '2027-03-01T09:00:00Z', endsAt: '2027-03-01T17:00:00Z', city: 'Fès', venue: 'Salle A', online: false, capacity: 20, seatsTaken: 0, price: 500, status: 'scheduled', cancelReason: null, course: { id: 'c1', slug: 'c', title: 'Implantologie', status: 'pending_review', format: 'elearning' }, organizationName: 'Institut', counts: { confirmed: 0, waitlisted: 0, pendingPayment: 0, cancelled: 0, paidOnline: 0 }, ...over });
  const ouvrir = async () => {
    etat.donnees = { [LISTE]: un(formation()), [SESSIONS]: un(seance()), '/api/academy/meta': { themes: { implantologie: 'Implantologie (thème)' }, audiences: { dentist: 'Chirurgiens-dentistes' }, levels: { advanced: 'Avancé' }, languages: { fr: 'Français' }, formats: {} } };
    afficher(await page(import('@/app/(admin)/academy/page')));
    await cliquer('Implantologie');
    await trouver('Programme lu');
    await trouver('Salle A, Fès');
  };
  it('tout ce que le site publiera est montré, puis publié avec la date de la version', async () => {
    await ouvrir();
    for (const t of ['Implantologie (thème)', 'Chirurgiens-dentistes', 'Avancé', 'Français', 'https://cours.test/a']) expect(await trouver(t)).toBeTruthy();
    fireEvent.click(bouton('Approuver et publier'));
    await waitFor(() => expect(envois()).toEqual([['POST', DECIDER, { decision: 'approve', updatedAt: 'v1' }]]), { timeout: 20_000 });
  });
  it.each([
    ['programme', () => void (etat.donnees[LISTE] = un(formation({ description: 'Programme nouveau', updatedAt: 'v2' }))), 'Programme'],
    ['public', () => void (etat.donnees[LISTE] = un(formation({ audiences: ['student'], updatedAt: 'v2' }))), 'Public'],
    ['date seule', () => void (etat.donnees[LISTE] = un(formation({ updatedAt: 'v2' }))), 'une information non affichée ici'],
    ['session', () => void (etat.donnees[SESSIONS] = un(seance({ price: 900 }))), 'Sessions'],
  ])('%s changé depuis l’affichage : rien n’est publié, c’est nommé et montré', async (_n, changer, nom) => {
    await ouvrir();
    changer();
    fireEvent.click(bouton('Approuver et publier'));
    expect((await trouver(/Rien n’a été publié/)).textContent).toContain(nom);
    expect(envois()).toEqual([]);
  });
  it('retirée de la file entre-temps : dit, rien n’est publié', async () => {
    await ouvrir();
    etat.donnees[LISTE] = { items: [] };
    fireEvent.click(bouton('Approuver et publier'));
    expect(await trouver(/n’est plus dans cette file/)).toBeTruthy();
    expect(envois()).toEqual([]);
  });
});

type Publication = { chemin: string; doc: () => Doc; rendre: () => Promise<ReactNode>; ouvrir?: () => Promise<unknown>; publier: () => Promise<unknown>; changer: (d: Doc) => void; compteur?: (d: Doc) => void; envoi: [string, string] };
const annonce = () => ({ id: 'a1', slug: 's', rubric: 'transfer', status: 'draft', transaction: 'full_sale', category: 'general', title: 'Cabinet à céder à Fès', description: `${LONG} ${LONG}`, city: 'Fès', district: null, addressPrivate: null, lat: null, lng: null, placeId: null, price: 100000, priceUnit: 'total', surfaceM2: null, details: {}, ownerName: 'A', ownerEmail: 'a@a.ma', organizationName: null, updatedAt: 'v1', viewsCount: 1, photoItems: [], trash: null, impact: {}, tags: [] });
const cours = () => ({ id: 'c1', slug: 'c', title: 'Implantologie avancée', summary: LONG, description: LONG, objectives: [], theme: 'implantologie', audiences: ['dentist'], level: 'all', format: 'in_person', language: 'fr', durationHours: 8, trainers: 'Dr A', accreditation: null, elearningPrice: null, elearningUrl: null, status: 'draft', organizationId: null, organizationName: 'Wisal', updatedAt: 'v1', tags: [], sessions: [], trash: null, impact: {} });
const pro = () => ({ id: 'p1', slug: 'p', organizationName: 'Atelier', rubrics: ['design'], headline: 'Architecte', description: LONG, services: [], cities: ['Fès'], priceMinMad: null, priceMaxMad: null, priceUnit: null, yearsExperience: null, dentalProjectsCount: null, website: null, status: 'draft', updatedAt: 'v1', members: [], photoItems: [], trash: null, forwards: 0 });
const labo = () => ({ organization: { id: 'l1', name: 'Labo', city: null, verificationStatus: 'approved' }, profile: { description: LONG, workTypes: ['crown'], materials: [], citiesServed: [], turnaroundDays: null, acceptsDigital: true, phone: null, website: null, published: false, slug: 'l' }, photos: [] });
const premier = (d: Doc) => (d.items as Doc[])[0]!;
const onglet = async () => {
  await cliquer('Publication');
  fireEvent.click(await screen.findByTestId('publish', {}, { timeout: 20_000 }));
};
const CAS: [nom: string, p: Publication][] = [
  ['annonce, depuis sa fiche', { chemin: '/api/admin/content/listings/a1', doc: annonce, rendre: () => composant(import('@/components/content/listing-editor'), 'ListingEditor', { id: 'a1', onChanged }), publier: onglet, changer: (d) => Object.assign(d, { description: 'Texte nouveau', updatedAt: 'v2' }), compteur: (d) => void (d.viewsCount = 99), envoi: ['POST', '/api/admin/content/listings/a1/status'] }],
  ['formation, depuis sa fiche', { chemin: '/api/admin/content/courses/c1', doc: cours, rendre: () => composant(import('@/components/content/content-courses'), 'CourseEditor', { id: 'c1', onChanged }), publier: onglet, changer: (d) => Object.assign(d, { description: 'Texte nouveau', updatedAt: 'v2' }), compteur: (d) => void Object.assign(d, { impact: { registrations: 4 }, registrations: 4, upcomingSessions: 1 }), envoi: ['POST', '/api/admin/content/courses/c1/status'] }],
  ['professionnel, depuis sa fiche', { chemin: '/api/admin/content/pros/p1', doc: pro, rendre: () => composant(import('@/components/content/content-pros'), 'ProEditor', { id: 'p1', onChanged }), publier: onglet, changer: (d) => void (d.photoItems = [{ id: 'ph', small: 's', large: 'l', caption: null }]), compteur: (d) => void (d.forwards = 3), envoi: ['POST', '/api/admin/content/pros/p1/status'] }],
  [
    'laboratoire',
    {
      chemin: '/api/lab/my-labs/l1/profile', doc: labo, rendre: () => composant(import('@/components/content/lab-profiles'), 'LabEditor', { orgId: 'l1', onChanged }),
      publier: async () => {
        await pret('description');
        fireEvent.click(document.querySelector('button[role=switch][id$="published"]')!);
        enregistrer('description');
      },
      changer: (d) => void ((d.profile as Doc).description = `${LONG} Changé.`), envoi: ['PUT', '/api/lab/my-labs/l1/profile'],
    },
  ],
  [
    'événement Campus',
    {
      chemin: '/api/admin/campus/events', doc: () => un({ id: 'e1', title: 'Journée portes ouvertes', kind: 'open_day', description: LONG, city: 'Fès', venue: null, startsAt: '2027-03-01T09:00:00.000Z', endsAt: null, organizer: null, externalUrl: null, status: 'draft' }), rendre: () => page(import('@/app/(admin)/career/page')), ouvrir: () => cliquer('Événements Campus'),
      publier: async () => {
        await cliquer('Modifier');
        await waitFor(() => champ('status'), { timeout: 40_000 });
        await choisir('status', 'Publié');
        enregistrer('title');
      },
      changer: (d) => void (premier(d).description = `${LONG} Changé.`), envoi: ['PATCH', '/api/admin/campus/events/e1'],
    },
  ],
  [
    'newsletter',
    {
      chemin: '/api/admin/automations/newsletter', doc: () => un({ id: 'n1', period: '2026-12', subject: 'Objet A', body: '<p>Texte A</p>', status: 'draft', sentAt: null, recipients: 0 }), rendre: () => ((etat.adresse = 'onglet=newsletter'), page(import('@/app/(admin)/automatisations/page'))),
      publier: () => cliquer('Valider'), changer: (d) => void (premier(d).body = '<p>Texte nouveau</p>'), envoi: ['POST', '/api/admin/automations/newsletter/n1/approve'],
    },
  ],
  [
    'publicité activée',
    {
      chemin: '/api/admin/ads', doc: () => ({ placements: { home: 'Accueil' }, ...un({ id: 'ad1', advertiserName: 'Annonceur', organizationId: 'org1', placement: 'home', title: 'Campagne A', text: 'Texte lu', imageKey: null, href: 'https://a.test', rubric: null, startsAt: '2027-01-01T00:00:00.123Z', endsAt: '2027-02-01T00:00:00.000Z', priority: 0, active: false, impressions: 1 }) }),
      rendre: () => page(import('@/app/(admin)/publicites/page')),
      publier: async () => {
        await cliquer('Modifier');
        await waitFor(() => champ('title'), { timeout: 40_000 });
        fireEvent.click(document.querySelector('button[role=switch][id$="active"]')!);
        enregistrer('title');
      },
      changer: (d) => void (premier(d).text = 'Texte du collègue'), envoi: ['PATCH', '/api/admin/ads/ad1'],
    },
  ],
  [
    'mise à la une reprise',
    {
      chemin: '/api/admin/promotions', doc: () => un({ id: 'm1', listingId: 'a1', kind: 'editorial', priority: 5, startsAt: '2027-01-01T00:00:00.000Z', endsAt: '2027-02-01T00:00:00.000Z', status: 'paused', note: null, listing: { id: 'a1', title: 'Cabinet', slug: 's', rubric: 'immo', city: 'Fès', status: 'published', expiresAt: null }, eligible: true, live: false, impressions: 0, clicks: 0 }),
      rendre: () => page(import('@/app/(admin)/moderation/a-la-une/page')), publier: () => cliquer('Reprendre'),
      changer: (d) => void (premier(d).endsAt = '2027-06-01T00:00:00.000Z'), envoi: ['PATCH', '/api/admin/promotions/m1'],
    },
  ],
];
describe('publication depuis un écran d’édition', { timeout: 120_000 }, () => {
  const ouvrir = async (p: Publication) => {
    etat.donnees = { [p.chemin]: p.doc(), '/api/admin/automations': { items: [], proMode: true, guards: { weeklyCapPerUser: 2, conversionWindowDays: 7 }, openTracking: false } };
    afficher(await p.rendre());
    await p.ouvrir?.();
  };
  it.each(CAS)('%s inchangé (compteurs mis à part) : publié', async (_n, p) => {
    await ouvrir(p);
    if (p.compteur) {
      await cliquer('Publication');
      p.compteur(etat.donnees[p.chemin] as Doc);
    }
    await p.publier();
    await waitFor(() => expect(envois().map((e) => e.slice(0, 2))).toEqual([p.envoi]), { timeout: 20_000 });
  });
  it.each(CAS)('%s changé depuis l’affichage : rien n’est publié, et c’est dit', async (_n, p) => {
    await ouvrir(p);
    const publier = p.publier;
    // Le changement arrive une fois la fiche affichée
    await waitFor(() => expect(etat.lectures(p.chemin)).toBeGreaterThan(0), { timeout: 40_000 });
    await new Promise((r) => setTimeout(r, 300));
    p.changer(etat.donnees[p.chemin] as Doc);
    await publier();
    expect(await trouver(/Rien n’a été (publié|validé)/)).toBeTruthy();
    expect(envois()).toEqual([]);
  });
  it('publication groupée : une fiche changée depuis l’affichage arrête tout, avec son nom', async () => {
    const ligne = { ...annonce(), title: 'Cabinet de Fès' };
    etat.donnees = { '/api/admin/content/listings': un(ligne), '/api/admin/content/listings/a1': { ...ligne, updatedAt: 'v2' } };
    afficher(await composant(import('@/components/content/content-listings'), 'ContentListings', { rubric: 'transfer', title: 'Annonces' }));
    await trouver('Cabinet de Fès');
    fireEvent.click(document.querySelector('tbody input[type=checkbox]')!);
    fireEvent.click(await screen.findByTestId('bulk-publish', {}, { timeout: 20_000 }));
    await waitFor(() => expect(document.querySelector('.ant-modal-confirm-btns .ant-btn-primary, .ant-modal-confirm-btns .ant-btn-color-primary')).toBeTruthy(), { timeout: 20_000 });
    fireEvent.click(document.querySelector('.ant-modal-confirm-btns button:last-child')!);
    expect((await trouver(/Rien n’a été publié/)).textContent).toContain('Cabinet de Fès');
    expect(envois()).toEqual([]);
  });
});

describe('fenêtres de publicité et de mise à la une : seuls les champs changés partent', { timeout: 120_000 }, () => {
  it('publicité : le texte d’un collègue et la structure de l’annonceur sont gardés', async () => {
    const c = CAS.find(([n]) => n === 'publicité activée')![1];
    etat.donnees = { [c.chemin]: c.doc() };
    afficher(await c.rendre());
    await cliquer('Modifier');
    await waitFor(() => champ('title'), { timeout: 40_000 });
    premier(etat.donnees[c.chemin] as Doc).text = 'Texte du collègue';
    fireEvent.change(champ('title'), { target: { value: 'Campagne B' } });
    enregistrer('title');
    await waitFor(() => expect(envois()).toEqual([['PATCH', '/api/admin/ads/ad1', { title: 'Campagne B' }]]), { timeout: 20_000 });
  });
  it('mise à la une : la priorité d’un collègue est gardée ; même champ changé, c’est nommé', async () => {
    const c = CAS.find(([n]) => n === 'mise à la une reprise')![1];
    etat.donnees = { [c.chemin]: c.doc() };
    afficher(await c.rendre());
    await cliquer('Modifier');
    await waitFor(() => champ('note'), { timeout: 40_000 });
    premier(etat.donnees[c.chemin] as Doc).priority = 9;
    fireEvent.change(champ('note'), { target: { value: 'Ma note' } });
    enregistrer('note');
    await waitFor(() => expect(envois()).toEqual([['PATCH', '/api/admin/promotions/m1', { note: 'Ma note' }]]), { timeout: 20_000 });
  });
});

describe('produit d’équipement Wisal', { timeout: 120_000 }, () => {
  const LISTE = '/api/admin/equip/products';
  const FICHE = '/api/equip/products/autoclave';
  const ligne = { id: 'q1', slug: 'autoclave', name: 'Autoclave B', brand: 'Marque', model: 'M1', condition: 'new', priceMode: 'fixed', price: 1000, sellerType: 'wisal', verifiedByWisal: true, featured: false, photo: null, sku: 'S1', status: 'draft', basePrice: 1000, coefficient: null, source: 'wisal', sellerName: null };
  const fiche = (over: Doc = {}) => ({ ...ligne, description: 'Description lue', specs: { Volume: '18 L' }, warrantyMonths: 24, services: [], breadcrumb: [{ slug: 's', name: 'Stérilisation' }], photos: [{ id: 'f1', caption: 'Face avant', small: 's.webp', large: 'l.webp' }], updatedAt: 'v1', ...over });
  const ouvrir = async () => {
    etat.donnees = { [LISTE]: un(ligne), [FICHE]: fiche() };
    afficher(await page(import('@/app/(admin)/equip/produits/page')));
    const tr = (await trouver('Autoclave B')).closest('tr')!;
    fireEvent.mouseEnter([...tr.querySelectorAll('a')].find((x) => x.textContent === 'Statut')!);
    fireEvent.click(await trouver('Publier'));
  };
  it('description et photos montrées avant de publier', async () => {
    await ouvrir();
    for (const t of ['Description lue', 'Face avant', '18 L']) expect(await trouver(t)).toBeTruthy();
    expect(envois()).toEqual([]);
    fireEvent.click(await screen.findByTestId('publier-produit'));
    await waitFor(() => expect(envois()).toEqual([['POST', `${LISTE}/q1/status`, { status: 'published', updatedAt: 'v1' }]]), { timeout: 20_000 });
  });
  it.each([
    ['description', { description: 'Description du collègue' }, 'Description', 'Description du collègue'],
    ['photo', { photos: [{ id: 'f2', caption: 'Autre photo', small: 's2.webp', large: 'l2.webp' }] }, 'Photos', 'Autre photo'],
  ])('%s changée après l’affichage : rien n’est publié, nouvelle version montrée', async (_n, over, nom, texte) => {
    await ouvrir();
    await trouver('Description lue');
    etat.donnees[FICHE] = fiche({ ...over, updatedAt: 'v2' });
    fireEvent.click(await screen.findByTestId('publier-produit'));
    expect((await trouver(/Rien n’a été publié/)).textContent).toContain(nom);
    expect(await trouver(texte)).toBeTruthy();
    expect(envois()).toEqual([]);
  });
});

describe('newsletter en cours d’envoi', { timeout: 120_000 }, () => {
  const LETTRE = '/api/admin/automations/newsletter';
  const ouvrir = async (over: Doc) => {
    etat.adresse = 'onglet=newsletter';
    etat.donnees = { [LETTRE]: un({ id: 'n1', period: '2026-12', subject: 'Objet A', body: '<p>Texte A</p>', status: 'approved', sentAt: null, recipients: 0, ...over }), '/api/admin/automations': { items: [], proMode: true, guards: { weeklyCapPerUser: 2, conversionWindowDays: 7 }, openTracking: false } };
    afficher(await page(import('@/app/(admin)/automatisations/page')));
    await trouver('Objet A');
  };
  it('« Envoi en cours » : ni modification, ni nouvel envoi, ni abandon', async () => {
    await ouvrir({ sending: true });
    expect(screen.getByText('Envoi en cours')).toBeTruthy();
    expect(screen.getByText('Aperçu')).toBeTruthy();
    for (const t of ['Modifier', 'Valider et envoyer', 'Écarter', 'Valider']) expect(screen.queryByText(t), t).toBeNull();
  });
  it('envoi commencé entre-temps (409 NEWSLETTER_SENDING) : dit, liste relue', async () => {
    await ouvrir({ sending: false });
    etat.refus = () => {
      premier(etat.donnees[LETTRE] as Doc).sending = true;
      return new ApiError(409, 'NEWSLETTER_SENDING', 'L’envoi de cette newsletter a commencé : elle ne peut plus être modifiée ni abandonnée.');
    };
    await cliquer('Écarter');
    fireEvent.click(await waitFor(() => {
      const b = [...document.querySelectorAll<HTMLButtonElement>('.ant-popconfirm button, .ant-popover button')].find((x) => /Écarter/.test(x.textContent ?? ''));
      if (!b) throw new Error('confirmation pas encore affichée');
      return b;
    }, { timeout: 20_000 }));
    expect(await trouver(/L’envoi de cette newsletter a commencé/)).toBeTruthy();
    expect(await trouver('Envoi en cours')).toBeTruthy();
  });
});
