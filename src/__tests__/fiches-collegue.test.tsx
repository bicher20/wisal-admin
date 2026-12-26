// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { afficher, installerNavigateur } from './aide/ecran';
import { champ, cliquer, composant, enregistrer, envois, etat, page, pret, refusNomme, saisir, type Doc } from './aide/collegue';

/** Fiches et menus (E15) : seuls les champs changés partent, le travail d'un collègue reste, un conflit est nommé. */
vi.mock('next/navigation', async () => (await import('./aide/collegue')).fausseNavigation);
vi.mock('@/lib/api', async (orig) => (await import('./aide/collegue')).fausseApi(await orig()));
// La carte elle-même n'est pas chargée (pas de fournisseur)
vi.mock('@/lib/maps/provider', () => ({ useProviderConfig: () => ({ data: undefined }), resolveMapKind: () => 'selfhosted', tilesBase: () => null, reportGoogleMapLoad: () => undefined }));
const { ApiError } = await import('@/lib/api');
beforeAll(installerNavigateur);
beforeEach(() => {
  etat.appels.length = 0;
  etat.adresse = '';
  etat.refus = null;
});
afterEach(cleanup);

const LONG = 'Texte enregistré, assez long pour passer les contrôles de longueur du formulaire de cette fiche.';
const onChanged = () => undefined;
const annonce = (over: Doc = {}) => ({ id: 'a1', slug: 's', rubric: 'transfer', status: 'published', transaction: 'full_sale', category: 'general', title: 'Cabinet à céder à Fès', description: `${LONG} ${LONG}`, city: 'Fès', district: 'Centre', addressPrivate: null, lat: null, lng: null, placeId: null, price: 100000, priceUnit: 'total', surfaceM2: null, details: { chairs: 3, reason: 'retirement' }, ownerName: 'A', ownerEmail: 'a@a.ma', organizationName: null, updatedAt: 'v1', photoItems: [], trash: null, impact: {}, tags: [], ...over });
const session = { id: 's1', startsAt: '2027-03-01T09:00:00.000Z', endsAt: '2027-03-01T17:00:00.000Z', city: 'Fès', venue: 'Salle A', onlineUrl: null, capacity: 20, seatsTaken: 0, price: 500, registrationDeadline: null, status: 'scheduled', cancelReason: null };
const formation = () => ({ id: 'c1', slug: 'c', title: 'Implantologie avancée', summary: LONG, description: LONG, objectives: [], theme: 'implantologie', audiences: ['dentist'], level: 'all', format: 'in_person', language: 'fr', durationHours: 8, trainers: 'Dr A', accreditation: null, elearningPrice: null, elearningUrl: null, status: 'published', organizationId: null, organizationName: 'Wisal', updatedAt: 'v1', tags: [], sessions: [{ ...session }], trash: null, impact: {} });

type Cas = { nom: string; chemin: string; doc: () => Doc; rendre: () => Promise<ReactNode>; ouvrir?: () => Promise<unknown>; id: string; valeur: string; libelle: string; autre: (d: Doc) => void; meme: (d: Doc) => void; envoi: [path: string, body: unknown] };
const CAS: Cas[] = [
  {
    nom: 'Annonce', chemin: '/api/admin/content/listings/a1', doc: annonce, rendre: () => composant(import('@/components/content/listing-editor'), 'ListingEditor', { id: 'a1', onChanged }),
    id: 'city', valeur: 'Rabat', libelle: 'Ville', autre: (d) => Object.assign(d, { title: 'Titre du collègue', details: { chairs: 5, reason: 'health' } }), meme: (d) => void (d.city = 'Meknès'),
    envoi: ['/api/admin/content/listings/a1', { data: { city: 'Rabat' } }],
  },
  {
    nom: 'Annonce, détail', chemin: '/api/admin/content/listings/a1', doc: annonce, rendre: () => composant(import('@/components/content/listing-editor'), 'ListingEditor', { id: 'a1', onChanged }),
    id: 'details_chairs', valeur: '4', libelle: 'Fauteuils', autre: (d) => Object.assign(d, { details: { chairs: 3, reason: 'health' } }), meme: (d) => Object.assign(d, { details: { chairs: 9, reason: 'retirement' } }),
    envoi: ['/api/admin/content/listings/a1', { data: { details: { chairs: 4 } } }],
  },
  {
    nom: 'Compte', chemin: '/api/admin/accounts/users/u1', rendre: () => composant(import('@/components/accounts/accounts'), 'AccountEditor', { id: 'u1', onChanged }),
    doc: () => ({ id: 'u1', email: 'a@a.ma', firstName: 'Lina', lastName: 'K', phone: '0612345678', accountType: 'practitioner', status: 'active', deletionRequestedAt: null, organizationItems: [], listings: 0, publishedListings: 0 }),
    id: 'lastName', valeur: 'Alami', libelle: 'Nom', autre: (d) => void (d.phone = '0699999999'), meme: (d) => void (d.lastName = 'Bennis'),
    envoi: ['/api/admin/accounts/users/u1', { lastName: 'Alami' }],
  },
  {
    nom: 'Structure', chemin: '/api/admin/accounts/organizations/o1', rendre: () => composant(import('@/components/accounts/accounts'), 'OrgEditor', { id: 'o1', onChanged }),
    doc: () => ({ id: 'o1', name: 'Cabinet A', type: 'cabinet', city: 'Fès', verificationStatus: 'approved', memberItems: [] }),
    id: 'name', valeur: 'Cabinet Atlas', libelle: 'Nom', autre: (d) => void (d.city = 'Rabat'), meme: (d) => void (d.name = 'Cabinet B'),
    envoi: ['/api/admin/accounts/organizations/o1', { name: 'Cabinet Atlas' }],
  },
  {
    nom: 'Formation', chemin: '/api/admin/content/courses/c1', doc: formation, rendre: () => composant(import('@/components/content/content-courses'), 'CourseEditor', { id: 'c1', onChanged }),
    id: 'title', valeur: 'Implantologie, niveau 2', libelle: 'Titre', autre: (d) => Object.assign(d, { trainers: 'Dr B', theme: 'chirurgie' }), meme: (d) => void (d.title = 'Titre du collègue'),
    envoi: ['/api/admin/content/courses/c1', { title: 'Implantologie, niveau 2' }],
  },
  {
    nom: 'Session de formation', chemin: '/api/admin/content/courses/c1', doc: formation, rendre: () => composant(import('@/components/content/content-courses'), 'CourseEditor', { id: 'c1', onChanged }), ouvrir: async () => (await cliquer('Sessions (1)'), cliquer('Modifier')),
    id: 'capacity', valeur: '30', libelle: 'Places', autre: (d) => void ((d.sessions as Doc[])[0]!.venue = 'Salle B'), meme: (d) => void ((d.sessions as Doc[])[0]!.capacity = 25),
    envoi: ['/api/admin/content/sessions/s1', { capacity: 30 }],
  },
  {
    nom: 'Professionnel', chemin: '/api/admin/content/pros/p1', rendre: () => composant(import('@/components/content/content-pros'), 'ProEditor', { id: 'p1', onChanged }),
    doc: () => ({ id: 'p1', slug: 'p', organizationName: 'Atelier', rubrics: ['design'], headline: 'Architecte de cabinets', description: LONG, services: [], cities: ['Fès'], priceMinMad: null, priceMaxMad: null, priceUnit: null, yearsExperience: null, dentalProjectsCount: null, website: 'https://a.ma', status: 'published', updatedAt: 'v1', members: [], photoItems: [], trash: null, forwards: 0 }),
    id: 'headline', valeur: 'Architecte dentaire', libelle: 'Accroche', autre: (d) => void (d.website = 'https://b.ma'), meme: (d) => void (d.headline = 'Accroche du collègue'),
    envoi: ['/api/admin/content/pros/p1', { data: { headline: 'Architecte dentaire' } }],
  },
];
const ouvrir = async (c: Cas) => {
  etat.donnees = { [c.chemin]: c.doc() };
  afficher(await c.rendre());
  await c.ouvrir?.();
  await pret(c.id);
};

describe('un collègue a changé autre chose : seul mon champ part', { timeout: 120_000 }, () => {
  it.each(CAS.map((c) => [c.nom, c] as const))('%s', async (_n, c) => {
    await ouvrir(c);
    saisir(c.id, c.valeur);
    c.autre(etat.donnees[c.chemin] as Doc);
    enregistrer(c.id);
    await waitFor(() => expect(envois()).toEqual([['PATCH', ...c.envoi]]), { timeout: 20_000 });
  });
});

describe('un collègue a changé le même champ : refus nommé, puis accepté', { timeout: 120_000 }, () => {
  it.each(CAS.map((c) => [c.nom, c] as const))('%s', async (_n, c) => {
    await ouvrir(c);
    saisir(c.id, c.valeur);
    c.meme(etat.donnees[c.chemin] as Doc);
    enregistrer(c.id);
    await refusNomme(c.libelle);
    expect(envois()).toEqual([]);
    enregistrer(c.id);
    await waitFor(() => expect(envois()).toEqual([['PATCH', ...c.envoi]]), { timeout: 20_000 });
  });
});

describe('champ d’annonce vidé', { timeout: 120_000 }, () => {
  const vider = async () => {
    await ouvrir(CAS[0]!);
    saisir('district', '');
    enregistrer('district');
  };
  it('part à null : l’ancienne valeur ne reste pas sans le dire', async () => {
    await vider();
    await waitFor(() => expect(envois()).toEqual([['PATCH', '/api/admin/content/listings/a1', { data: { district: null } }]]), { timeout: 20_000 });
  });
  it('refusé par l’API : c’est dit avec le nom du champ, rien n’est annoncé enregistré', async () => {
    etat.refus = () => new ApiError(400, 'VALIDATION_ERROR', 'Données invalides.', [{ path: ['district'], message: 'Attendu : texte' }]);
    await vider();
    expect(await screen.findByText(/« Quartier » ne peut pas être vidé/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(screen.queryByText('Annonce enregistrée')).toBeNull();
  });
});

describe('annonce Immobilier : position et prix', { timeout: 120_000 }, () => {
  const A1 = '/api/admin/content/listings/a1';
  const immo = (over: Doc = {}) => annonce({ rubric: 'immo', transaction: 'rent', category: 'bare_premises', lat: 34, lng: -5, placeId: 'ChIJexemple0', price: 9000, priceUnit: 'month', surfaceM2: 90, details: { dentalSuitable: true }, ...over });
  const ouvrirImmo = async (over: Doc = {}) => {
    etat.donnees = { [A1]: immo(over) };
    afficher(await composant(import('@/components/content/listing-editor'), 'ListingEditor', { id: 'a1', onChanged }));
    await pret('city');
  };
  /** Champ visible : un champ caché du même nom garde la valeur quand le panneau est fermé. */
  const coordonnee = (nom: string) => {
    const el = [...document.querySelectorAll<HTMLInputElement>(`.ant-collapse input[id$="_${nom}"]`)][0];
    if (!el) throw new Error('coordonnées pas encore affichées');
    return el;
  };
  const saisirCoordonnee = (nom: string, value: string) => {
    const el = coordonnee(nom);
    fireEvent.change(el, { target: { value } });
    fireEvent.blur(el);
  };
  const manuel = async () => {
    await cliquer('Saisie manuelle des coordonnées (secours si la carte est indisponible)');
    await waitFor(() => coordonnee('lat'), { timeout: 20_000 });
  };

  it('latitude ici, longitude chez un collègue : un seul champ « Position sur la carte », jamais un point mélangé (F5)', async () => {
    await ouvrirImmo();
    await manuel();
    saisirCoordonnee('lat', '34.5');
    Object.assign(etat.donnees[A1] as Doc, { lng: -6 });
    enregistrer('city');
    await refusNomme('Position sur la carte');
    expect(envois()).toEqual([]);
    expect((await screen.findByTestId('saisie-gardee', {}, { timeout: 20_000 })).textContent).toMatch(/Position sur la carte — version enregistrée : 34, -6/);
    enregistrer('city');
    await waitFor(() => expect(envois()).toEqual([['PATCH', A1, { data: expect.objectContaining({ lat: 34.5, lng: -5, locationConfirmed: true }) }]]), { timeout: 20_000 });
  });

  it('latitude seule vidée : rien n’est effacé, et c’est dit (F5)', async () => {
    await ouvrirImmo();
    await manuel();
    saisirCoordonnee('lat', '');
    enregistrer('city');
    expect(await screen.findByText(/latitude et longitude vont ensemble/i, {}, { timeout: 20_000 })).toBeTruthy();
    expect(envois()).toEqual([]);
  });

  it('« Retirer l’épingle » retire la position (F5)', async () => {
    await ouvrirImmo();
    fireEvent.click(await screen.findByTestId('pin-clear', {}, { timeout: 20_000 }));
    enregistrer('city');
    await waitFor(() => expect(envois()).toEqual([['PATCH', A1, { data: { lat: null, lng: null } }]]), { timeout: 20_000 });
  });

  it('épingle déplacée mais non confirmée : le reste est enregistré, elle non, et c’est dit (F5)', async () => {
    localStorage.setItem('wisal-admin:epingle:listing:a1', JSON.stringify({ lat: 33.5, lng: -7.6, placeId: null, at: Date.now() }));
    await ouvrirImmo();
    await screen.findByTestId('pin-pending', {}, { timeout: 20_000 });
    enregistrer('city');
    expect(await screen.findByText(/Rien n’a été enregistré : l’épingle déplacée n’est pas confirmée/, {}, { timeout: 20_000 })).toBeTruthy();
    saisir('city', 'Rabat');
    enregistrer('city');
    expect(await screen.findByText(/Annonce enregistrée, sauf l’épingle déplacée/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(envois()).toEqual([['PATCH', A1, { data: { city: 'Rabat' } }]]);
    localStorage.clear();
  });

  it('un prix garde toujours une unité, et une vente s’affiche en prix total (F6)', async () => {
    const { immoPriceProblem } = await import('@/lib/content-fields');
    expect(immoPriceProblem({ transaction: 'rent', price: 9000 })).toMatch(/unité/);
    expect(immoPriceProblem({ transaction: 'sale', price: 9000, priceUnit: 'month' })).toMatch(/prix total/);
    for (const bon of [{ transaction: 'rent' }, { transaction: 'rent', price: 9000, priceUnit: 'month' }, { transaction: 'sale', price: 9000, priceUnit: 'total' }]) expect(immoPriceProblem(bon)).toBeNull();
    // Contrôlé aussi une fois posé sur ce qu'un collègue vient d'enregistrer
    await ouvrirImmo();
    saisir('price', '9500');
    Object.assign(etat.donnees[A1] as Doc, { transaction: 'sale' });
    enregistrer('city');
    expect(await screen.findByText(/Une vente s’affiche en prix total/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(envois()).toEqual([]);
  });

  it('unité vidée à l’écran : le formulaire le refuse (F6)', async () => {
    await ouvrirImmo({ priceUnit: null });
    enregistrer('city');
    expect(await screen.findByText(/Précisez l’unité du prix/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(envois()).toEqual([]);
  });
});

describe('champ qui a toujours une valeur : pas de croix pour le vider (F7)', { timeout: 120_000 }, () => {
  it.each([
    ['Formation', ['level', 'language']],
    ['Compte', ['accountType']],
    ['Structure', ['type']],
  ] as const)('%s', async (nom, ids) => {
    const c = CAS.find((x) => x.nom === nom)!;
    await ouvrir(c);
    for (const id of ids) {
      const liste = await waitFor(() => champ(id).closest('.ant-select')!, { timeout: 20_000 });
      fireEvent.mouseEnter(liste);
      expect(liste.querySelector('.ant-select-clear'), id).toBeNull();
    }
  });
});

describe('ce qui se contrôle ensemble part ensemble', () => {
  it('prix et unité, salaires, dates, position', async () => {
    const { listingChanges, RUBRIC_SPECS } = await import('@/lib/content-fields');
    const immo = { transaction: 'rent', price: 9000, priceUnit: 'month', city: 'Fès', lat: 34, lng: -5, placeId: 'abc', locationConfirmed: true, details: { parking: true, floor: 1 } };
    expect(listingChanges(RUBRIC_SPECS.immo, immo, { ...immo, price: 9500 })).toEqual({ transaction: 'rent', price: 9500, priceUnit: 'month' });
    expect(listingChanges(RUBRIC_SPECS.immo, immo, { ...immo, lat: 34.1 })).toEqual({ lat: 34.1, lng: -5, placeId: 'abc', locationConfirmed: true });
    expect(listingChanges(RUBRIC_SPECS.immo, immo, { ...immo, lat: null, lng: null, placeId: null, locationConfirmed: false })).toEqual({ lat: null, lng: null });
    // Case « position vérifiée » seule : aucune coordonnée à renvoyer
    expect(listingChanges(RUBRIC_SPECS.immo, { ...immo, lat: undefined, lng: undefined, placeId: undefined, locationConfirmed: false }, { ...immo, lat: undefined, lng: undefined, placeId: undefined })).toEqual({});
    expect(listingChanges(RUBRIC_SPECS.immo, immo, { ...immo, details: { parking: false, floor: undefined } })).toEqual({ details: { parking: false, floor: null } });
    const emploi = { transaction: 'cdi', price: 5000, tags: ['a'], details: { salaryMax: 8000, salaryPeriod: 'month', startDate: '2027-01-05', endDate: '2027-02-05', specialties: ['x'], urgent: false } };
    expect(listingChanges(RUBRIC_SPECS.career, emploi, { ...emploi, price: 6000 })).toEqual({ transaction: 'cdi', price: 6000, details: { salaryMax: 8000, salaryPeriod: 'month' } });
    expect(listingChanges(RUBRIC_SPECS.career, emploi, { ...emploi, details: { ...emploi.details, endDate: '2027-03-01' } })).toEqual({ details: { startDate: '2027-01-05', endDate: '2027-03-01' } });
    expect(listingChanges(RUBRIC_SPECS.career, emploi, { ...emploi, tags: [], details: { ...emploi.details, specialties: [] } })).toEqual({ tags: [], details: { specialties: [] } });
  });
});

describe('menus du site : le brouillon d’un collègue n’est pas remplacé', { timeout: 120_000 }, () => {
  const MENU = '/api/admin/cms/menus/header';
  const lien = (label: string) => ({ label, href: '/x' });
  const menu = (draft: unknown[] | null) => ({ items: [lien('Accueil')], exists: true, updatedAt: null, draft, draftUpdatedAt: draft && '2026-12-23T10:00:00Z', draftUpdatedById: null });
  const ouvrirMenu = async () => {
    etat.donnees = { [MENU]: menu(null) };
    afficher(await page(import('@/app/(admin)/cms/menus/page')));
    await pret('items_0_label');
  };
  const collegue = () => void (etat.donnees[MENU] = menu([lien('Lien du collègue')]));
  const publier = async () => {
    await cliquer('Publier');
    await screen.findByText('Publier ce menu sur le site ?', {}, { timeout: 20_000 });
    fireEvent.click([...document.querySelectorAll<HTMLButtonElement>('.ant-popconfirm button, .ant-popover button')].find((b) => b.textContent === 'Publier')!);
  };

  it('« Enregistrer le brouillon » : refus, sa version est montrée, un second essai garde la mienne', async () => {
    await ouvrirMenu();
    saisir('items_0_label', 'Mon lien');
    collegue();
    enregistrer('items_0_label');
    await refusNomme('Liens du menu');
    expect(envois()).toEqual([]);
    // Son brouillon n'est pas dans l'historique : ses liens sont lisibles avant d'être remplacés (F4)
    expect((await screen.findByTestId('saisie-gardee', {}, { timeout: 20_000 })).textContent).toContain('Lien du collègue');
    expect(champ('items_0_label').value).toBe('Mon lien');
    enregistrer('items_0_label');
    await waitFor(() => expect(envois()).toEqual([['PUT', `${MENU}/draft`, { items: [{ href: '/x', label: 'Mon lien' }] }]]), { timeout: 20_000 });
  });

  it('« Publier » sans rien avoir changé : son brouillon, jamais vu, n’est ni publié ni effacé', async () => {
    await ouvrirMenu();
    collegue();
    await publier();
    expect(await screen.findByText(/Menu non publié : quelqu’un d’autre a modifié ce menu/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(envois()).toEqual([]);
    await waitFor(() => expect(champ('items_0_label').value).toBe('Lien du collègue'), { timeout: 20_000 });
  });

  const besoins = () => [{ label: 'Mon projet', href: '/projet' }, { label: 'Financer', children: [{ rubric: 'finance' }, { label: 'Déposer un dossier', href: '/finance/demande', title: 'Dossier' }] }];
  it('« Par besoin » : sous-liens montrés, modifiés et gardés à la publication', async () => {
    etat.donnees = { [MENU]: { ...menu(null), items: besoins() } };
    afficher(await page(import('@/app/(admin)/cms/menus/page')));
    await pret('items_1_children_1_label');
    await waitFor(() => expect(screen.getByTestId('par-besoin').textContent).toContain('Financer : Financement, Déposer un dossier'), { timeout: 20_000 });
    saisir('items_1_children_1_label', 'Mon dossier');
    await publier();
    await waitFor(() => expect(envois()[0]).toEqual(['PUT', `${MENU}/draft`, { items: [besoins()[0], { label: 'Financer', children: [{ rubric: 'finance' }, { label: 'Mon dossier', href: '/finance/demande', title: 'Dossier' }] }] }]), { timeout: 20_000 });
  });
  it('publier sans rien changer un menu à besoins : rien n’est perdu', async () => {
    etat.donnees = { [MENU]: { ...menu(null), items: besoins() } };
    afficher(await page(import('@/app/(admin)/cms/menus/page')));
    await pret('items_1_children_1_label');
    await publier();
    await waitFor(() => expect(envois()[0]).toEqual(['PUT', `${MENU}/draft`, { items: besoins() }]), { timeout: 20_000 });
  });
  it('menu jamais publié : on part du menu d’origine, besoins compris', async () => {
    etat.donnees = { [MENU]: { ...menu(null), items: [], exists: false } };
    afficher(await page(import('@/app/(admin)/cms/menus/page')));
    await cliquer('Partir du menu d’origine');
    expect((await screen.findByTestId('par-besoin', {}, { timeout: 20_000 })).textContent).toContain('Aménager : Aménagement, Travaux');
  });

  it('« Publier » ma version : brouillon puis publication', async () => {
    await ouvrirMenu();
    saisir('items_0_label', 'Mon lien');
    await publier();
    await waitFor(() => expect(envois()).toEqual([['PUT', `${MENU}/draft`, { items: [{ href: '/x', label: 'Mon lien' }] }], ['POST', `${MENU}/draft/publish`, undefined]]), { timeout: 20_000 });
  });
});
