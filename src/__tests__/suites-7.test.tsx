// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';
import { champ, cliquer, composant, enregistrer, envois, etat, page, type Doc } from './aide/collegue';

/** Annonces à attribuer, invitations, renvois, et petits restes du contrôle A22 (J3, titre gardé de la messagerie). */
vi.mock('next/navigation', async () => (await import('./aide/collegue')).fausseNavigation);
vi.mock('@/lib/api', async (orig) => {
  const faux = (await import('./aide/collegue')).fausseApi(await orig());
  return { ...faux, api: async (path: string, init?: { method?: string; body?: unknown; query?: Record<string, unknown> }) => {
    if (path === '/api/admin/content/listings' && init?.query) questions.push(init.query);
    const r = await faux.api(path, init);
    return init?.method || init?.body ? (reponse.valeur ?? {}) : r;
  } };
});
const reponse = { valeur: null as unknown };
/** Filtres demandés à la liste des annonces. */
const questions: Record<string, unknown>[] = [];
const { ApiError } = await import('@/lib/api');
beforeAll(() => {
  installerNavigateur();
  Element.prototype.scrollIntoView ??= () => undefined;
});
beforeEach(() => {
  etat.appels.length = 0;
  reponse.valeur = null;
  questions.length = 0;
  sessionStorage.clear();
  Object.assign(etat, { refus: null, ancienne: false, droits: null, donnees: {}, adresse: '' });
});
afterEach(cleanup);
const trouver = (t: string | RegExp) => screen.findByText(t, {}, { timeout: 40_000 });
const un = (x: Doc) => ({ items: [x], total: 1 });
const confirmer = async (t: string) => fireEvent.click(await waitFor(() => [...document.querySelectorAll<HTMLButtonElement>('.ant-popover button, .ant-popconfirm button, .ant-modal-confirm-btns button')].find((b) => b.textContent === t) ?? Promise.reject(new Error(`« ${t} » pas affiché`)), { timeout: 20_000 }));

describe('annonces à attribuer', { timeout: 120_000 }, () => {
  const LISTE = '/api/admin/content/listings';
  const annonce = (over: Doc = {}): Doc => ({ id: 'a1', slug: 's', rubric: 'transfer', status: 'archived', transaction: 'full_sale', category: 'general', title: 'Cabinet à céder', city: 'Fès', price: 1, ownerId: 'u1', ownerName: 'Lina K', ownerEmail: 'l@a.test', organizationName: null, updatedAt: 'v1', heldAt: '2026-12-20T10:00:00Z', heldOrganizationId: 'o1', ...over });
  const ouvrir = async (items: Doc[]) => {
    etat.donnees = { [LISTE]: { items, total: items.length }, [`${LISTE}/a1`]: items[0] ?? {}, '/api/admin/accounts/organizations/o1': { id: 'o1', name: 'Clinique Rif' } };
    afficher(await page(import('@/app/(admin)/moderation/a-attribuer/page')));
  };
  it('seules les annonces en attente, avec auteur et structure ; choix confirmé puis envoyé', async () => {
    await ouvrir([annonce(), annonce({ id: 'a2', title: 'Archivée ordinaire', heldAt: null, heldOrganizationId: null })]);
    const tr = (await trouver('Cabinet à céder')).closest('tr')!;
    expect(tr.textContent).toContain('Lina K');
    await waitFor(() => expect(tr.textContent).toContain('Clinique Rif'), { timeout: 20_000 });
    expect(screen.queryByText('Archivée ordinaire')).toBeNull();
    await cliquer('À la structure');
    const bulle = (await trouver(/définitif/)).closest('.ant-popover')!.textContent!;
    for (const t of ['Cabinet à céder', 'Clinique Rif', 'Lina K']) expect(bulle, t).toContain(t);
    expect(bulle).toMatch(/verront/);
    expect(envois()).toEqual([]);
    await confirmer('Attribuer à la structure');
    await waitFor(() => expect(envois()).toEqual([['POST', `${LISTE}/a1/attribution`, { to: 'organization' }]]), { timeout: 20_000 });
  });
  it('déjà tranchée par un collègue : rien ne part, c’est dit', async () => {
    await ouvrir([annonce()]);
    await trouver('Cabinet à céder');
    etat.donnees[`${LISTE}/a1`] = annonce({ heldAt: null });
    await waitFor(() => expect((screen.getByText('À la personne').closest('button') as HTMLButtonElement).disabled).toBe(false), { timeout: 20_000 });
    await cliquer('À la personne');
    await confirmer('Attribuer à la personne');
    expect(await trouver(/déjà été attribuée/)).toBeTruthy();
    expect(envois()).toEqual([]);
  });
  it('N2 : nom de la structure illisible : aucune décision possible, avec la raison', async () => {
    etat.donnees = { [LISTE]: { items: [annonce()], total: 1 }, '/api/admin/accounts/organizations/o1': new ApiError(403, 'FORBIDDEN', 'Non.') };
    afficher(await page(import('@/app/(admin)/moderation/a-attribuer/page')));
    await trouver(/Nom non lisible/);
    for (const t of ['À la structure', 'À la personne']) expect((screen.getByText(t).closest('button') as HTMLButtonElement).disabled, t).toBe(true);
  });
  it('N2 : titre changé depuis l’affichage : rien ne part', async () => {
    await ouvrir([annonce()]);
    const tr = (await trouver('Cabinet à céder')).closest('tr')!;
    await waitFor(() => expect(tr.textContent).toContain('Clinique Rif'), { timeout: 20_000 });
    etat.donnees[`${LISTE}/a1`] = annonce({ title: 'Autre titre' });
    await cliquer('À la personne');
    await confirmer('Attribuer à la personne');
    expect(await trouver(/Rien n’a été changé/)).toBeTruthy();
    expect(envois()).toEqual([]);
  });
  it('Q3 : structure supprimée : « À la personne » reste possible et le dit ; « À la structure » impossible', async () => {
    await ouvrir([annonce({ heldOrganizationId: null, heldOrganizationName: null })]);
    await trouver('Cabinet à céder');
    expect((screen.getByText('À la structure').closest('button') as HTMLButtonElement).disabled).toBe(true);
    await cliquer('À la personne');
    expect(await trouver(/n’existe plus/)).toBeTruthy();
    await confirmer('Attribuer à la personne');
    await waitFor(() => expect(envois()).toEqual([['POST', `${LISTE}/a1/attribution`, { to: 'person' }]]), { timeout: 20_000 });
  });
  it.each([
    ['nom donné avec l’annonce', { heldOrganizationName: 'Clinique Rif' }, (): void => void (etat.donnees[`${LISTE}/a1`] = annonce({ heldOrganizationName: 'Clinique Renommée' }))],
    ['nom lu à part', {}, (): void => void (etat.donnees['/api/admin/accounts/organizations/o1'] = { id: 'o1', name: 'Clinique Renommée' })],
  ])('Q6 : structure renommée depuis l’affichage (%s) : rien ne part', async (_n, over, renommer) => {
    await ouvrir([annonce(over)]);
    const tr = (await trouver('Cabinet à céder')).closest('tr')!;
    await waitFor(() => expect(tr.textContent).toContain('Clinique Rif'), { timeout: 20_000 });
    renommer();
    await cliquer('À la structure');
    await confirmer('Attribuer à la structure');
    expect(await trouver(/Rien n’a été changé/)).toBeTruthy();
    expect(envois()).toEqual([]);
  });
  it('N5 : filtre de l’API : corbeille comprise, nom de la structure lu dans la ligne, archives pas parcourues', async () => {
    etat.donnees = { [LISTE]: un(annonce({ title: 'Déjà à la corbeille', trashId: 't1', heldOrganizationName: 'Clinique Rif' })) };
    afficher(await page(import('@/app/(admin)/moderation/a-attribuer/page')));
    const tr = (await trouver('Déjà à la corbeille')).closest('tr')!;
    expect(tr.textContent).toContain('Clinique Rif');
    expect(tr.textContent).toContain('Corbeille');
    expect(questions).toEqual([{ held: true, limit: 200, offset: 0 }]);
  });
  it('N5 : API sans le filtre (elle rend tout) : les archivées sont parcourues comme avant', async () => {
    await ouvrir([annonce(), annonce({ id: 'a2', title: 'Ordinaire', heldAt: null })]);
    await trouver('Cabinet à céder');
    expect(questions.map((q) => q.status ?? q.held)).toEqual([true, 'archived']);
  });
  it('API d’avant : fonction pas encore disponible', async () => {
    const vieille = annonce();
    delete vieille.heldAt;
    await ouvrir([vieille]);
    expect(await trouver(/pas encore disponible/)).toBeTruthy();
  });
});

describe('invitations d’une structure', { timeout: 120_000 }, () => {
  const ORG = '/api/admin/accounts/organizations/o1';
  const ouvrir = async (over: Doc) => {
    etat.donnees = { [ORG]: { id: 'o1', name: 'Clinique Rif', type: 'cabinet', city: 'Fès', verificationStatus: 'approved', members: 1, ownerEmail: 'l@a.test', createdAt: 'x', memberItems: [{ userId: 'u1', name: 'Lina K', email: 'l@a.test', role: 'admin', status: 'active' }], ...over } };
    afficher(await composant(import('@/components/accounts/accounts'), 'OrgEditor', { id: 'o1', onChanged: () => undefined }));
    await cliquer('Membres (1)');
  };
  const choisirRole = async () => {
    const liste = await waitFor(() => (screen.getByText('Lina K').closest('tr') as HTMLElement).querySelector('.ant-select')!, { timeout: 20_000 });
    fireEvent.mouseDown(liste.querySelector('.ant-select-selector, .ant-select-content') ?? liste);
    fireEvent.click(await waitFor(() => [...document.querySelectorAll('.ant-select-item-option')].find((x) => x.textContent === 'Membre') ?? Promise.reject(new Error('pas ouvert')), { timeout: 20_000 }));
  };
  it('en attente et expirées, avec leur rôle et leur date', async () => {
    await ouvrir({ invitations: [{ id: 'i1', email: 'n@a.test', role: 'member', sentAt: '2026-12-20T10:00:00Z', expiresAt: '2099-12-27T10:00:00Z', expired: false }, { id: 'i2', email: 'v@a.test', role: 'admin', sentAt: '2026-12-01T10:00:00Z', expiresAt: '2026-12-08T10:00:00Z', expired: true }] });
    expect((await trouver('n@a.test')).closest('tr')!.textContent).toMatch(/Membre.*20\/12\/2026.*En attente/);
    expect(screen.getByText('v@a.test').closest('tr')!.textContent).toMatch(/Expirée/);
  });
  it('« membre ajouté » n’est jamais dit quand une invitation est partie', async () => {
    await ouvrir({ invitations: [] });
    reponse.valeur = { invited: true };
    await choisirRole();
    expect(await trouver(/Invitation enregistrée/)).toBeTruthy();
    expect(screen.queryByText('Membres mis à jour')).toBeNull();
  });
  it('API d’avant : dit que les invitations arrivent', async () => {
    await ouvrir({});
    expect(await trouver(/pas encore disponible/)).toBeTruthy();
  });
});

describe('renvois', { timeout: 120_000 }, () => {
  const membre = (over: Doc = {}): Doc => ({ id: 'm1', email: 'm@a.test', firstName: 'Sami', lastName: 'B', status: 'active', mfaEnabled: false, lastLoginAt: null, relations: ['staff'], roles: [], ...over });
  const equipe = async (m: Doc) => {
    etat.donnees = { '/api/admin/staff': un(m), '/api/admin/roles': { items: [], relations: [] } };
    afficher(await page(import('@/app/(admin)/equipe/page')));
    await trouver('m@a.test');
  };
  it('« Renvoyer l’invitation » : confirmé, envoyé', async () => {
    await equipe(membre());
    await cliquer('Renvoyer l’invitation');
    await confirmer('Renvoyer');
    await waitFor(() => expect(envois().map((e) => e.slice(0, 2))).toEqual([['POST', '/api/admin/staff/m1/invite']]), { timeout: 20_000 });
  });
  it('déjà connecté, ou compte désactivé : pas proposé', async () => {
    await equipe(membre({ lastLoginAt: '2026-12-01T10:00:00Z' }));
    expect(screen.queryByText('Renvoyer l’invitation')).toBeNull();
    cleanup();
    await equipe(membre({ status: 'disabled' }));
    expect(screen.queryByText('Renvoyer l’invitation')).toBeNull();
  });
  it('API d’avant (404) : fonction pas encore disponible', async () => {
    await equipe(membre());
    etat.refus = () => new ApiError(404, 'NOT_FOUND', 'Introuvable.');
    await cliquer('Renvoyer l’invitation');
    await confirmer('Renvoyer');
    expect(await trouver(/pas encore disponible/)).toBeTruthy();
  });
  it('e-mail dont l’adresse a changé (ADDRESS_CHANGED) : raison dite, plus de renvoi proposé sur cette ligne', async () => {
    const JOURNAL = '/api/admin/emails/deliveries';
    etat.donnees = { [JOURNAL]: un({ id: 'd1', template: 'relance', category: null, recipients: ['x@a.test'], subject: 'Objet de la relance', status: 'delivered', priority: 'engagement', audience: 'user', attempts: 1, providerId: null, lastError: null, lastEvent: null, lastEventAt: null, deferredUntil: null, isTest: false, sentAt: '2026-12-01T10:00:00Z', createdAt: '2026-12-01T10:00:00Z', resentFromId: null, resendable: true }) };
    etat.adresse = 'onglet=journal';
    afficher(await page(import('@/app/(admin)/emails/page')));
    if (!screen.queryByText('Objet de la relance')) await screen.findByText(/Journal/, {}, { timeout: 40_000 }).then((e) => fireEvent.click(e));
    const tr = (await trouver('Objet de la relance')).closest('tr')!;
    etat.refus = () => new ApiError(409, 'ADDRESS_CHANGED', 'L’adresse de ce compte a changé depuis : cette relance ne se renvoie pas.');
    fireEvent.click([...tr.querySelectorAll('a, button')].find((b) => b.textContent === 'Renvoyer')!);
    await confirmer('Renvoyer');
    expect(await trouver(/L’adresse de ce compte a changé/)).toBeTruthy();
    await waitFor(() => expect([...document.querySelectorAll('tbody a, tbody button')].some((b) => b.textContent === 'Renvoyer')).toBe(false), { timeout: 20_000 });
  });
});

describe('restes du contrôle A22', { timeout: 120_000 }, () => {
  it.each([
    ['publicité', '/api/admin/ads', () => page(import('@/app/(admin)/publicites/page')), { placements: { home: 'Accueil' }, items: [{ id: 'ad1', advertiserName: 'Annonceur', organizationId: null, placement: 'home', title: 'Campagne A', text: null, imageKey: null, href: 'https://a.test', rubric: null, startsAt: '2027-01-01T00:00:00Z', endsAt: '2027-02-01T00:00:00Z', priority: 3, active: false }] }],
    ['mise à la une', '/api/admin/promotions', () => page(import('@/app/(admin)/moderation/a-la-une/page')), un({ id: 'm1', listingId: 'a1', kind: 'editorial', priority: 5, startsAt: '2027-01-01T00:00:00Z', endsAt: '2027-02-01T00:00:00Z', status: 'paused', note: null, listing: { id: 'a1', title: 'Cabinet', slug: 's', rubric: 'immo', city: 'Fès', status: 'published', expiresAt: null }, eligible: true, live: false, impressions: 0, clicks: 0 })],
  ])('%s, priorité vidée : signalée, rien n’est annoncé comme enregistré', async (_n, chemin, ecran, donnees) => {
    etat.donnees = { [chemin]: donnees };
    afficher(await ecran());
    await cliquer('Modifier');
    await waitFor(() => champ('priority'), { timeout: 40_000 });
    fireEvent.change(champ('priority'), { target: { value: '' } });
    fireEvent.blur(champ('priority'));
    enregistrer('priority');
    expect(await trouver('Indiquez une priorité.')).toBeTruthy();
    expect(envois()).toEqual([]);
  });
  it('messagerie : ni nom ni e-mail du client dans ce qui est gardé', async () => {
    const { setDraftAccount, storeDrafts } = await import('@/lib/form-drafts');
    setDraftAccount('u');
    etat.donnees = { '/api/admin/chat': { items: [{ c: { id: 'k1', subject: 'Question', status: 'open', assigneeId: null, leadId: null, staffUnread: 0, lastMessageAt: '2026-12-01T10:00:00Z' }, user: { id: 'x', firstName: 'Lina', lastName: 'Tiers', email: 'tiers@a.test', accountType: 'practitioner' } }] }, '/api/admin/chat/k1': { conversation: { id: 'k1', subject: 'Question', status: 'open', assigneeId: null, leadId: null }, messages: [] } };
    afficher(await page(import('@/app/(admin)/chat/page')));
    await cliquer('Question');
    fireEvent.change(await screen.findByLabelText('Réponse', {}, { timeout: 20_000 }), { target: { value: 'Bonjour' } });
    act(() => storeDrafts());
    const garde = JSON.stringify({ ...sessionStorage });
    expect(garde).toContain('Bonjour');
    expect(garde).not.toMatch(/Tiers|Lina/i);
  });
});
