// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';
import { champ, cliquer, composant, envois, etat, page, type Doc } from './aide/collegue';

/** Saisie gardée et listes (R1), invitations d'une structure par l'équipe, droits illisibles (B8-5), connexion après une panne. */
const partis: string[] = [];
vi.mock('next/navigation', async () => (await import('./aide/collegue')).fausseNavigation);
vi.mock('@/lib/navigation', () => ({ hardRedirect: (u: string) => void partis.push(u) }));
/** Réponse de « moi » : une erreur remplace la personne. */
const moi = { erreur: null as Error | null };
vi.mock('@/lib/api', async (orig) => {
  const faux = (await import('./aide/collegue')).fausseApi(await orig());
  return { ...faux, api: async (path: string, init?: { method?: string; body?: unknown }) => {
    if (path === '/api/auth/me' && moi.erreur) throw moi.erreur;
    return faux.api(path, init);
  } };
});
const { ApiError } = await import('@/lib/api');
const { setDraftAccount, storeDrafts } = await import('@/lib/form-drafts');
beforeAll(installerNavigateur);
beforeEach(() => {
  etat.appels.length = 0;
  etat.lues.length = 0;
  partis.length = 0;
  moi.erreur = null;
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, '', '/x');
  setDraftAccount('u');
  Object.assign(etat, { refus: null, ancienne: false, droits: null, donnees: {}, adresse: '' });
});
afterEach(cleanup);
const trouver = (t: string | RegExp) => screen.findByText(t, {}, { timeout: 40_000 });
const confirmer = async (t: string) => fireEvent.click(await waitFor(() => [...document.querySelectorAll<HTMLButtonElement>('.ant-popover button')].find((b) => b.textContent === t) ?? Promise.reject(new Error(`« ${t} » pas affiché`)), { timeout: 20_000 }));
const panne = () => new ApiError(503, 'SERVICE_UNAVAILABLE', 'Service momentanément indisponible.');

describe('saisie gardée : choix faits dans une liste (R1)', { timeout: 120_000 }, () => {
  const LEAD = '/api/admin/crm/leads/l1';
  const OWNERS = '/api/admin/content/owners';
  const [LINA, ATLAS] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
  const choisir = async (id: string, texte: string) => {
    const liste = await waitFor(() => champ(id).closest('.ant-select')!, { timeout: 20_000 });
    fireEvent.mouseDown(liste.querySelector('.ant-select-selector, .ant-select-content') ?? liste);
    fireEvent.click(await waitFor(() => [...document.querySelectorAll('.ant-select-item-option')].find((x) => x.textContent?.startsWith(texte)) ?? Promise.reject(new Error(`« ${texte} » pas affiché`)), { timeout: 20_000 }));
  };
  const garder = () => {
    act(() => storeDrafts());
    cleanup();
  };
  const compte = (role: string) => ({ items: [{ id: LINA, name: 'Lina K', email: 'l@a.test', accountType: 'practitioner', status: 'active', organizations: [{ id: ATLAS, name: 'Cabinet Atlas', type: 'cabinet', role }] }] });
  const cession = async (role: string) => {
    etat.donnees = { [LEAD]: { id: 'l1', reference: 'D-1', rubric: 'transfer', type: 'cession_cabinet', city: 'Fès', createdAt: '2026-12-01T10:00:00Z', data: { onBehalfOf: 'self' }, requester: { id: LINA, firstName: 'Lina', lastName: 'K', email: 'l@a.test', phone: '06' }, guest: null, events: [], labels: [] }, [OWNERS]: compte(role) };
    afficher(await composant(import('@/components/content/listing-editor'), 'ListingCreate', { rubric: 'transfer', leadId: 'l1', onCreated: () => undefined }));
    await waitFor(() => champ('organizationId'), { timeout: 40_000 });
  };
  it('cession : structure perdue depuis : le texte revient, le choix est reposé, jamais un code ni l’ancienne structure', async () => {
    await cession('owner');
    await choisir('organizationId', 'Cabinet Atlas');
    fireEvent.change(champ('title'), { target: { value: 'Cabinet à céder' } });
    garder();
    await cession('member');
    fireEvent.click(await trouver('Reprendre ma saisie'));
    await waitFor(() => expect(champ('title').value).toBe('Cabinet à céder'), { timeout: 20_000 });
    const liste = champ('organizationId').closest('.ant-select')!.textContent;
    expect(liste).not.toMatch(/2222|Atlas/);
    // Ni « en son nom » remis sans le dire : le choix est vide et demandé
    expect(liste).not.toContain('en son nom');
    expect((await screen.findByTestId('choix-a-refaire', {}, { timeout: 20_000 })).textContent).toContain('Au nom de');
    fireEvent.click(screen.getByText('Créer en brouillon'));
    expect(await trouver(/Dites au nom de qui/)).toBeTruthy();
    expect(envois()).toEqual([]);
  });
  it('compte choisi dans une création : à choisir de nouveau, jamais son code', async () => {
    const ouvrir = async () => {
      etat.donnees = { [OWNERS]: compte('owner') };
      afficher(await composant(import('@/components/content/listing-editor'), 'ListingCreate', { rubric: 'immo', onCreated: () => undefined }));
      await waitFor(() => champ('title'), { timeout: 40_000 });
    };
    await ouvrir();
    fireEvent.change(document.querySelector('[data-testid=owner-select] input')!, { target: { value: 'lina' } });
    await choisir('ownerId', 'Lina K');
    fireEvent.change(champ('title'), { target: { value: 'Local' } });
    garder();
    await ouvrir();
    fireEvent.click(await trouver('Reprendre ma saisie'));
    await waitFor(() => expect(champ('title').value).toBe('Local'), { timeout: 20_000 });
    expect(document.querySelector('[data-testid=owner-select]')!.textContent).not.toContain('1111');
    expect((await screen.findByTestId('choix-a-refaire')).textContent).toContain('Compte de l’annonceur');
  });
  it('code retiré d’une liste entre-temps (motif de perte) : choix à refaire, jamais le code brut', async () => {
    const motifs = (codes: string[]) => codes.map((key) => ({ id: key, key, label: key === 'trop_cher' ? 'Trop cher' : 'Autre motif', active: true, excludeFromConversion: false, recontactAfterDays: null }));
    const ouvrir = async (codes: string[]) => {
      afficher(await composant(import('@/components/crm/stage-change-modal'), 'StageChangeModal', { open: true, leadId: 'l1', stage: { id: 's', key: 'lost', label: 'Perdue', kind: 'lost', position: 1, countsAsContact: false, active: true }, lostReasons: motifs(codes), pending: false, onCancel: () => undefined, onConfirm: () => undefined }));
      await waitFor(() => champ('lostReason'), { timeout: 40_000 });
    };
    await ouvrir(['trop_cher', 'autre_motif']);
    await choisir('lostReason', 'Trop cher');
    fireEvent.change(champ('note'), { target: { value: 'Ma note' } });
    garder();
    await ouvrir(['autre_motif']);
    fireEvent.click(await trouver('Reprendre ma saisie'));
    await waitFor(() => expect(champ('note').value).toBe('Ma note'), { timeout: 20_000 });
    await waitFor(() => expect(champ('lostReason').closest('.ant-select')!.textContent).not.toContain('trop_cher'), { timeout: 20_000 });
    expect((await screen.findByTestId('choix-a-refaire')).textContent).toContain('Motif');
  });
  it('code toujours proposé : remis avec son libellé', async () => {
    const lostReasons = [{ id: 'm', key: 'trop_cher', label: 'Trop cher', active: true, excludeFromConversion: false, recontactAfterDays: null }];
    const ouvrir = async () => {
      afficher(await composant(import('@/components/crm/stage-change-modal'), 'StageChangeModal', { open: true, leadId: 'l1', stage: { id: 's', key: 'lost', label: 'Perdue', kind: 'lost', position: 1, countsAsContact: false, active: true }, lostReasons, pending: false, onCancel: () => undefined, onConfirm: () => undefined }));
      await waitFor(() => champ('lostReason'), { timeout: 40_000 });
    };
    await ouvrir();
    await choisir('lostReason', 'Trop cher');
    garder();
    await ouvrir();
    fireEvent.click(await trouver('Reprendre ma saisie'));
    await new Promise((r) => setTimeout(r, 4_000));
    expect(champ('lostReason').closest('.ant-select')!.textContent).toContain('Trop cher');
    expect(screen.queryByTestId('choix-a-refaire')).toBeNull();
  });
});

describe('invitations d’une structure : renvoyer, annuler', { timeout: 120_000 }, () => {
  const ORG = '/api/admin/accounts/organizations/o1';
  const ouvrir = async () => {
    etat.donnees = { [ORG]: { id: 'o1', name: 'Clinique Rif', type: 'cabinet', city: 'Fès', verificationStatus: 'approved', members: 1, ownerEmail: 'l@a.test', createdAt: 'x', memberItems: [], invitations: [{ id: 'i1', email: 'n@a.test', role: 'member', sentAt: '2026-12-20T10:00:00Z', expiresAt: '2099-12-27T10:00:00Z', expired: false }] } };
    afficher(await composant(import('@/components/accounts/accounts'), 'OrgEditor', { id: 'o1', onChanged: () => undefined }));
    await cliquer('Membres (0)');
    await trouver('n@a.test');
  };
  it('« Renvoyer » : confirmé, envoyé ; le message ne dit ni e-mail parti, ni compte existant', async () => {
    await ouvrir();
    await cliquer('Renvoyer');
    await confirmer('Renvoyer');
    await waitFor(() => expect(envois().map((e) => e.slice(0, 2))).toEqual([['POST', `${ORG}/invitations/i1/resend`]]), { timeout: 20_000 });
    const texte = (await trouver(/Invitation renouvelée/)).textContent!;
    expect(texte).not.toMatch(/envoyé|compte|inscrit/i);
  });
  it('« Annuler l’invitation » : confirmé, envoyé, liste relue', async () => {
    await ouvrir();
    const avant = etat.lectures(ORG);
    await cliquer('Annuler l’invitation');
    await confirmer('Annuler l’invitation');
    await waitFor(() => expect(envois().map((e) => e.slice(0, 2))).toEqual([['DELETE', `${ORG}/invitations/i1`]]), { timeout: 20_000 });
    await waitFor(() => expect(etat.lectures(ORG)).toBeGreaterThan(avant), { timeout: 20_000 });
  });
  it('404 : invitation finie ou API d’avant : les deux sont dites, liste relue', async () => {
    await ouvrir();
    const avant = etat.lectures(ORG);
    etat.refus = () => new ApiError(404, 'NOT_FOUND', 'Introuvable.');
    await cliquer('Renvoyer');
    await confirmer('Renvoyer');
    const texte = (await trouver(/n’est plus en attente/)).textContent!;
    expect(texte).toMatch(/pas encore disponible/);
    await waitFor(() => expect(etat.lectures(ORG)).toBeGreaterThan(avant), { timeout: 20_000 });
  });
});

describe('droits illisibles (503 de « moi »)', { timeout: 120_000 }, () => {
  const coque = async (contenu: Doc = {}) => {
    void contenu;
    const { AdminShell } = await import('@/components/admin-shell');
    return afficher(<AdminShell><p>Contenu de la page</p></AdminShell>);
  };
  it('à l’ouverture : « Vos droits n’ont pas pu être lus », jamais « Accès refusé » ; « Réessayer » suffit', async () => {
    moi.erreur = panne();
    await coque();
    expect(await trouver('Vos droits n’ont pas pu être lus')).toBeTruthy();
    expect(screen.queryByText('Accès refusé')).toBeNull();
    expect(partis).toEqual([]);
    moi.erreur = null;
    fireEvent.click(screen.getByText('Réessayer'));
    expect(await trouver('Contenu de la page')).toBeTruthy();
  });
  it('page déjà ouverte : elle reste, avec les derniers droits lus', async () => {
    const { client } = await coque();
    await trouver('Contenu de la page');
    moi.erreur = panne();
    await act(async () => void (await client.refetchQueries({ queryKey: ['me'] })));
    expect(screen.getByText('Contenu de la page')).toBeTruthy();
    expect(screen.queryByText('Accès refusé')).toBeNull();
  });
  it('connexion réussie, droits illisibles ensuite : l’admin s’ouvre et propose « Réessayer », sans redemander le code', async () => {
    afficher(await page(import('@/app/connexion/page')));
    fireEvent.change(await screen.findByLabelText('Email', {}, { timeout: 40_000 }), { target: { value: 'e@a.test' } });
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'fictif-fictif' } });
    moi.erreur = panne();
    fireEvent.click(screen.getByText('Se connecter'));
    await waitFor(() => expect(partis).toEqual(['/']), { timeout: 20_000 });
  });
  it('après une déconnexion que le serveur n’a pas pu finir : dit sur la page de connexion', async () => {
    etat.adresse = 'deconnexion=poste';
    afficher(await page(import('@/app/connexion/page')));
    expect(await trouver('Vous êtes déconnecté de ce poste. Le service est momentanément indisponible : votre session n’a pas pu être fermée sur le serveur. Si vous craignez un accès, reconnectez-vous plus tard et choisissez « Déconnecter tous les appareils ».')).toBeTruthy();
  });
});

describe('mes appareils connectés', { timeout: 120_000 }, () => {
  const SESSIONS = '/api/account/sessions';
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
  const TEL = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const session = (over: Doc): Doc => ({ id: 's1', userAgent: UA, ip: '192.0.2.1', createdAt: '2026-12-20T10:00:00Z', lastUsedAt: '2026-12-24T10:00:00Z', current: true, ...over });
  const ouvrir = async () => {
    const { AdminShell } = await import('@/components/admin-shell');
    etat.donnees = { [SESSIONS]: { items: [session({}), session({ id: 's2', userAgent: TEL, ip: '192.0.2.2', current: false })] } };
    afficher(<AdminShell><p>Contenu de la page</p></AdminShell>);
    await trouver('Contenu de la page');
    fireEvent.mouseEnter(document.querySelector('.ant-pro-sider-actions-avatar, [class*="actions-avatar"]')!);
    fireEvent.mouseOver(document.querySelector('.ant-avatar')!);
  };
  it('menu du compte : tout déconnecter demande une confirmation qui cite ce poste', async () => {
    await ouvrir();
    await cliquer('Déconnecter tous les appareils');
    expect(await trouver(/celui-ci compris/)).toBeTruthy();
    expect(envois()).toEqual([]);
    fireEvent.click(document.querySelector('.ant-modal-confirm-btns button:last-child')!);
    await waitFor(() => expect(envois().map((e) => e.slice(0, 2))).toEqual([['POST', '/api/auth/logout-all']]), { timeout: 20_000 });
    await waitFor(() => expect(partis).toEqual(['/connexion']), { timeout: 20_000 });
  });
  it('liste : appareil lisible, ce poste reconnu ; un seul se ferme, pas ce poste', async () => {
    await ouvrir();
    await cliquer('Mes appareils connectés');
    const tel = (await trouver('Safari sur iPhone')).closest('tr')!;
    const ici = screen.getByText('Chrome sur Windows').closest('tr')!;
    expect(ici.textContent).toContain('Ce poste');
    expect(ici.querySelector('a, button')).toBeNull();
    fireEvent.click(tel.querySelector('a, button')!);
    await confirmer('Déconnecter');
    await waitFor(() => expect(envois().map((e) => e.slice(0, 2))).toEqual([['DELETE', `${SESSIONS}/s2`]]), { timeout: 20_000 });
    expect(partis).toEqual([]);
  });
  it('page de connexion : les autres appareils ne sont pas dits fermés', async () => {
    etat.adresse = 'deconnexion=autres';
    afficher(await page(import('@/app/connexion/page')));
    expect(await trouver(/vos autres appareils sont peut-être encore connectés/i)).toBeTruthy();
  });
});
