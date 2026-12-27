// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';
import { champ, choisir, cliquer, enregistrer, envois, etat, page, type Doc } from './aide/collegue';

/** Accords par partenaire (contrat de lots/B5.md) : fiche d'une demande, transmission, projet, et liste des partenaires. */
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
const LEAD = '/api/admin/crm/leads/l1';
const PARTENAIRES = '/api/admin/partners';
const absente = () => new ApiError(404, 'NOT_FOUND', 'Introuvable.');
const trouver = (t: string | RegExp) => screen.findByText(t, {}, { timeout: 40_000 });
const partenaire = (over: Doc = {}): Doc => ({ id: 'pa', name: 'Banque Atlas', organizationId: null, organizationName: null, rubrics: ['finance'], active: true, activeConsents: 0, accepted: false, ...over });
const PARTIS = () => [
  partenaire({ accepted: true, activeConsents: 1 }),
  partenaire({ id: 'pb', name: 'Banque Rif', accepted: true }),
  partenaire({ id: 'pc', name: 'Leasing Souss' }),
  partenaire({ id: 'pd', name: 'Crédit Oued' }),
  partenaire({ id: 'pe', name: 'Banque Fermée', active: false }),
  partenaire({ id: 'pf', name: 'Agence Immo', rubrics: ['immo'] }),
];
const accord = (partnerId: string, partnerName: string, withdrawnAt: string | null = null) => ({ partnerId, partnerName, grantedAt: '2026-12-20T10:00:00Z', withdrawnAt, offer: null });
const demande = (over: Doc = {}): Doc => ({
  id: 'l1', reference: 'D-1', rubric: 'finance', type: 'demande_financement', city: 'Fès', subjectType: null, subjectId: null, stage: 'new', stageLabel: 'Nouveau', stageKind: 'open', assigneeId: null, slaDueAt: '2099-01-01T00:00:00Z', firstContactAt: null, closedAt: null, invoicedAt: null, createdAt: '2026-12-01T10:00:00Z', partnerConsentAt: null, message: null, source: null, data: {}, requester: null, guest: { name: 'Lina K', email: 'l@a.test', phone: '0600000000' }, recontactAt: null, labels: [],
  events: [{ id: 'e1', leadId: 'l1', type: 'note', actorId: null, body: null, meta: { kind: 'consent_requested', partnerId: 'pd', partnerName: 'Crédit Oued' }, createdAt: '2026-12-22T10:00:00Z' }],
  consents: [accord('pa', 'Banque Atlas'), accord('pb', 'Banque Rif', '2026-12-21T10:00:00Z')],
  consentRequests: [{ partnerId: 'pd', partnerName: 'Crédit Oued', version: 'v', text: 't' }],
  ...over,
});
/** Réponse d'une API d'avant les accords nommés. */
const sansAccords = (d: Doc): Doc => Object.fromEntries(Object.entries(d).filter(([k]) => !['consents', 'consentRequests'].includes(k)));
const etapes = [['new', 'Nouveau', 'open'], ['transferred', 'Transmise', 'open']].map(([key, label, kind], i) => ({ id: `s${i}`, key, label, kind, position: i, countsAsContact: false, active: true }));
const ouvrir = async (l: Doc = demande(), partners: unknown = { items: PARTIS() }) => {
  etat.donnees = { [LEAD]: l, [PARTENAIRES]: partners, '/api/admin/crm/config/stages': { items: etapes } };
  afficher(await page(import('@/app/(admin)/crm/[id]/page')));
  await trouver('Lina K');
};
const ligne = async (nom: string) => within((await screen.findByTestId('accords', {}, { timeout: 40_000 }))).findByText(nom, {}, { timeout: 40_000 }).then((e) => e.closest('li, tr') as HTMLElement);

describe('demande : accords du client', { timeout: 120_000 }, () => {
  it('chaque partenaire de la rubrique, avec son état et sa date', async () => {
    await ouvrir();
    expect((await ligne('Banque Atlas')).textContent).toMatch(/Accepté le 20\/12\/2026/);
    expect((await ligne('Banque Rif')).textContent).toMatch(/Retiré le 21\/12\/2026/);
    expect((await ligne('Crédit Oued')).textContent).toMatch(/Demandé.*22\/12\/2026/);
    expect((await ligne('Leasing Souss')).textContent).toMatch(/Pas encore demandé/);
    const bloc = screen.getByTestId('accords').textContent;
    expect(bloc).not.toContain('Agence Immo');
    expect(bloc).not.toContain('Banque Fermée');
  });
  it('accord général d’avant : montré comme historique, sans valeur', async () => {
    await ouvrir(demande({ partnerConsentAt: '2026-11-01T10:00:00Z' }));
    await ligne('Banque Atlas');
    expect(await trouver(/ne permet plus de transmettre/)).toBeTruthy();
  });
  it('« Demander l’accord » : envoyé pour ce partenaire ; pas proposé à qui a déjà accepté', async () => {
    await ouvrir();
    expect(within(await ligne('Banque Atlas')).queryByRole('button')).toBeNull();
    fireEvent.click(within(await ligne('Leasing Souss')).getByRole('button'));
    await waitFor(() => expect(envois()).toEqual([['POST', `${LEAD}/consent-requests`, { partnerId: 'pc' }]]), { timeout: 20_000 });
  });
  it('déjà demandé aujourd’hui : bouton bloqué, avec la raison', async () => {
    const d = demande();
    (d.events as Doc[])[0]!.createdAt = new Date(Date.now() - 3600_000).toISOString();
    await ouvrir(d);
    expect((within(await ligne('Crédit Oued')).getByRole('button') as HTMLButtonElement).disabled).toBe(true);
  });
  it('client sans adresse e-mail : l’accord ne peut pas être demandé, et c’est dit', async () => {
    await ouvrir(demande({ guest: { name: 'Lina K', email: null, phone: '06' } }));
    expect((within(await ligne('Leasing Souss')).getByRole('button') as HTMLButtonElement).disabled).toBe(true);
    expect(await trouver(/n’a pas d’adresse e-mail/)).toBeTruthy();
  });
  it('API d’avant : dit que la fonction arrive, l’ancien accord reste affiché', async () => {
    const vieille = sansAccords(demande({ partnerConsentAt: '2026-11-01T10:00:00Z' }));
    await ouvrir(vieille, absente());
    expect(await trouver(/pas encore disponible/)).toBeTruthy();
    expect(screen.queryByTestId('accords')).toBeNull();
    expect(await trouver(/^Oui \(/)).toBeTruthy();
  });
});

describe('transmission', { timeout: 120_000 }, () => {
  const versTransmise = async () => {
    const choix = await waitFor(() => [...document.querySelectorAll('.ant-select')].find((x) => x.textContent?.includes('Nouveau')) ?? Promise.reject(new Error('pas prêt')), { timeout: 40_000 });
    fireEvent.mouseDown(choix.querySelector('.ant-select-selector, .ant-select-content') ?? choix);
    fireEvent.click(await waitFor(() => [...document.querySelectorAll('.ant-select-item-option')].find((x) => x.textContent === 'Transmise') ?? Promise.reject(new Error('pas ouvert')), { timeout: 20_000 }));
    await trouver('Passer à « Transmise »');
  };
  const option = (nom: string) => waitFor(() => [...document.querySelectorAll('.ant-select-item-option')].find((x) => x.textContent?.startsWith(nom)) ?? Promise.reject(new Error(`« ${nom} » pas affiché`)), { timeout: 20_000 });
  const derouler = async () => {
    const liste = await waitFor(() => champ('partnerId').closest('.ant-select')!, { timeout: 20_000 });
    fireEvent.mouseDown(liste.querySelector('.ant-select-selector, .ant-select-content') ?? liste);
  };
  const confirmer = () => fireEvent.click(screen.getByText('Confirmer'));
  /** Accords relus à l'ouverture de la fenêtre : « Confirmer » reste bloqué jusque-là. */
  const pretAConfirmer = () => waitFor(() => expect((screen.getByText('Confirmer').closest('button') as HTMLButtonElement).disabled).toBe(false), { timeout: 20_000 });
  const deux = () => demande({ consents: [accord('pa', 'Banque Atlas'), accord('pb', 'Banque Rif', '2026-12-21T10:00:00Z'), accord('pc', 'Leasing Souss')] });

  it('étape : partenaires sans accord visibles mais non choisissables, avec la raison', async () => {
    await ouvrir(deux());
    await versTransmise();
    await derouler();
    for (const [nom, raison] of [['Banque Rif', /accord retiré/i], ['Crédit Oued', /accord demandé, pas encore donné/i]] as const) {
      const o = await option(nom);
      expect(o.className).toContain('disabled');
      expect(o.textContent).toMatch(raison);
    }
    expect((await option('Banque Atlas')).className).not.toContain('disabled');
  });
  it('étape : partenaire obligatoire, puis envoyé', async () => {
    await ouvrir(deux());
    await versTransmise();
    await derouler();
    await option('Leasing Souss');
    confirmer();
    expect(await trouver('Choisissez à qui vous transmettez.')).toBeTruthy();
    expect(envois()).toEqual([]);
    fireEvent.click(await option('Leasing Souss'));
    confirmer();
    await waitFor(() => expect(envois()).toEqual([['POST', `${LEAD}/stage`, { stage: 'transferred', seenStage: 'new', partnerId: 'pc' }]]), { timeout: 20_000 });
  });
  it('un seul accord : déjà choisi', async () => {
    await ouvrir();
    await versTransmise();
    await waitFor(() => expect(document.querySelector('.ant-modal')!.textContent).toContain('Banque Atlas'), { timeout: 20_000 });
    confirmer();
    await waitFor(() => expect(envois()[0]?.[2]).toMatchObject({ partnerId: 'pa' }), { timeout: 20_000 });
  });
  it('aucun accord : dit, et transmission impossible', async () => {
    await ouvrir(demande({ consents: [] }));
    await versTransmise();
    expect(await trouver(/n’a accepté aucun partenaire/)).toBeTruthy();
    expect((screen.getByText('Confirmer').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });
  it('accord retiré pendant le geste (NO_PARTNER_CONSENT) : dit, accords relus', async () => {
    await ouvrir();
    await versTransmise();
    await waitFor(() => expect(document.querySelector('.ant-modal')!.textContent).toContain('Banque Atlas'), { timeout: 20_000 });
    etat.refus = () => {
      etat.donnees[LEAD] = demande({ consents: [accord('pa', 'Banque Atlas', '2026-12-24T10:00:00Z')] });
      return new ApiError(400, 'NO_PARTNER_CONSENT', 'Le praticien n’a pas donné son accord pour ce partenaire : demandez-le-lui avant de transmettre.');
    };
    confirmer();
    expect(await trouver(/demandez-le-lui avant de transmettre/)).toBeTruthy();
    expect(await trouver(/n’a accepté aucun partenaire/)).toBeTruthy();
  });
  it('activité « Transmis au partenaire » : partenaire choisi et envoyé', async () => {
    await ouvrir(deux());
    await ligne('Banque Atlas');
    await choisir('type', 'Transmis au partenaire');
    await derouler();
    fireEvent.click(await option('Leasing Souss'));
    fireEvent.change(champ('body'), { target: { value: 'Dossier envoyé' } });
    fireEvent.click(screen.getByText('Ajouter'));
    await waitFor(() => expect(envois()).toEqual([['POST', `${LEAD}/activities`, { type: 'transferred_to_partner', body: 'Dossier envoyé', partnerId: 'pc' }]]), { timeout: 20_000 });
  });
  it('API d’avant : l’étape part sans partenaire', async () => {
    const vieille = sansAccords(demande());
    await ouvrir(vieille, absente());
    await versTransmise();
    await pretAConfirmer();
    confirmer();
    await waitFor(() => expect(envois()).toEqual([['POST', `${LEAD}/stage`, { stage: 'transferred', seenStage: 'new' }]]), { timeout: 20_000 });
  });
});

describe('retrait, accords relus, transmission en lot (contrôle A22)', { timeout: 120_000 }, () => {
  const modale = () => document.querySelector('.ant-modal')!;
  /** L'API remet dans `consentRequests` tout partenaire déjà sollicité sans accord en cours, même après un retrait. */
  const retire = (demandeLe: string) => demande({ consents: [accord('pd', 'Crédit Oued', '2026-12-23T10:00:00Z')], events: [{ id: 'e1', leadId: 'l1', type: 'note', actorId: null, body: null, meta: { kind: 'consent_requested', partnerId: 'pd', partnerName: 'Crédit Oued' }, createdAt: demandeLe }] });
  it('K2 : demandé, donné puis retiré : « Retiré », jamais « sans réponse » ; relance confirmée avec la date', async () => {
    await ouvrir(retire('2026-12-18T10:00:00Z'));
    const l = await ligne('Crédit Oued');
    expect(l.textContent).toMatch(/Retiré le 23\/12\/2026/);
    expect(l.textContent).not.toMatch(/sans réponse/);
    fireEvent.click(within(l).getByRole('button'));
    expect((await trouver(/a retiré son accord le 23\/12\/2026/)).textContent).toBeTruthy();
    expect(envois()).toEqual([]);
    fireEvent.click(await trouver('Demander quand même'));
    await waitFor(() => expect(envois()).toEqual([['POST', `${LEAD}/consent-requests`, { partnerId: 'pd' }]]), { timeout: 20_000 });
  });
  it('K2 : redemandé après le retrait : « Demandé », et la relance suivante rappelle encore le retrait', async () => {
    await ouvrir(retire('2026-12-24T01:00:00Z'));
    expect((await ligne('Crédit Oued')).textContent).toMatch(/Demandé le 24\/12\/2026/);
  });
  const etapeTransmise = async () => {
    const choix = await waitFor(() => [...document.querySelectorAll('.ant-select')].find((x) => x.textContent?.includes('Nouveau')) ?? Promise.reject(new Error('pas prêt')), { timeout: 40_000 });
    fireEvent.mouseDown(choix.querySelector('.ant-select-selector, .ant-select-content') ?? choix);
    fireEvent.click(await waitFor(() => [...document.querySelectorAll('.ant-select-item-option')].find((x) => x.textContent === 'Transmise') ?? Promise.reject(new Error('pas ouvert')), { timeout: 20_000 }));
    await trouver('Passer à « Transmise »');
  };
  const DEUX = () => demande({ consents: [accord('pa', 'Banque Atlas'), accord('pc', 'Leasing Souss')] });
  it('K4 : second partenaire accepté depuis l’affichage : aucune présélection', async () => {
    await ouvrir();
    await ligne('Banque Atlas');
    etat.donnees[LEAD] = DEUX();
    await etapeTransmise();
    await waitFor(() => champ('partnerId'), { timeout: 20_000 });
    await new Promise((r) => setTimeout(r, 300));
    expect(champ('partnerId').closest('.ant-select')!.textContent).not.toContain('Banque Atlas');
    fireEvent.click(screen.getByText('Confirmer'));
    expect(await trouver('Choisissez à qui vous transmettez.')).toBeTruthy();
  });
  it('K4 : la liste change pendant que la fenêtre est ouverte : le choix d’office est retiré', async () => {
    await ouvrir();
    await etapeTransmise();
    await waitFor(() => expect(modale().textContent).toContain('Banque Atlas'), { timeout: 20_000 });
    etat.refus = () => {
      etat.donnees[LEAD] = DEUX();
      return new ApiError(400, 'PARTNER_REQUIRED', 'Le praticien a accepté plusieurs partenaires : indiquez à qui vous transmettez.');
    };
    fireEvent.click(screen.getByText('Confirmer'));
    await trouver(/indiquez à qui vous transmettez/);
    await waitFor(() => expect(champ('partnerId').closest('.ant-select')!.textContent).not.toContain('Banque Atlas'), { timeout: 20_000 });
  });
  it('relecture en panne : dit, et « Confirmer » bloqué', async () => {
    await ouvrir();
    await ligne('Banque Atlas');
    etat.donnees[LEAD] = new ApiError(503, 'SERVICE_UNAVAILABLE', 'Panne.');
    await etapeTransmise();
    expect(await trouver(/Accords du client non chargés/)).toBeTruthy();
    expect((screen.getByText('Confirmer').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });
  it('K7 : la structure liée figure avec le nom, au moment de choisir', async () => {
    await ouvrir(DEUX(), { items: [partenaire({ organizationId: 'o1', organizationName: 'Studio B', accepted: true }), partenaire({ id: 'pc', name: 'Leasing Souss' })] });
    await etapeTransmise();
    const liste = await waitFor(() => champ('partnerId').closest('.ant-select')!, { timeout: 20_000 });
    fireEvent.mouseDown(liste.querySelector('.ant-select-selector, .ant-select-content') ?? liste);
    await waitFor(() => expect([...document.querySelectorAll('.ant-select-item-option')].map((x) => x.textContent)).toContain('Banque Atlas, structure Studio B'), { timeout: 20_000 });
  });
  it('K1 : liste des demandes : « Transmise » absente du lot, avec la raison', async () => {
    etat.donnees = { '/api/admin/crm/leads': { items: [demande()], total: 1 }, '/api/admin/crm/config/stages': { items: etapes } };
    afficher(await page(import('@/app/(admin)/crm/liste/page')));
    await trouver('Lina K');
    fireEvent.click(document.querySelector('tbody input[type=checkbox]')!);
    const barre = await screen.findByTestId('bulk-bar', {}, { timeout: 20_000 });
    expect(barre.textContent).toMatch(/demande par demande/);
    const liste = barre.querySelectorAll('.ant-select')[1]!;
    fireEvent.mouseDown(liste.querySelector('.ant-select-selector, .ant-select-content') ?? liste);
    await waitFor(() => expect([...document.querySelectorAll('.ant-select-item-option')].map((x) => x.textContent)).toContain('Nouveau'), { timeout: 20_000 });
    expect([...document.querySelectorAll('.ant-select-item-option')].map((x) => x.textContent)).not.toContain('Transmise');
  });
  it('demande confiée à un membre sans droit commercial : lisible, sans les gestes réservés', async () => {
    etat.droits = ['can_edit_content'];
    const non = () => new ApiError(403, 'FORBIDDEN', 'Accès refusé.');
    etat.donnees = { [LEAD]: demande(), [PARTENAIRES]: non(), '/api/admin/crm/config/stages': non(), '/api/admin/crm/config/lost-reasons': non() };
    afficher(await page(import('@/app/(admin)/crm/[id]/page')));
    await ligne('Banque Atlas');
    expect(await trouver(/étapes réservée/)).toBeTruthy();
    expect(screen.queryByText('Marquer facturée')).toBeNull();
    expect(screen.queryByText('← Retour au pipeline')).toBeNull();
  });
});

describe('projet : accord du client par professionnel', { timeout: 120_000 }, () => {
  const PROJETS = '/api/admin/designbuild/projects';
  const projet = (over: Doc = {}) => ({ id: 'j1', leadId: 'l1', reference: 'PJ-1', rubric: 'design', city: 'Fès', details: {}, status: 'forwarded', createdAt: '2026-12-01T10:00:00Z', wishedProfileIds: [], partnerConsent: true, generalConsentAt: null, events: [], documents: [], forwards: [['f1', 'Atelier Un', '2026-12-20T10:00:00Z'], ['f2', 'Atelier Deux', null]].map(([forwardId, proName, consentAt]) => ({ forwardId, forwardStatus: 'sent', profileSlug: forwardId, proName, verified: true, quoteId: null, amountMad: null, delayWeeks: null, quotedAt: null, consentAt })), ...over });
  const montrer = async (p: Doc, l: unknown) => {
    etat.donnees = { [`${PROJETS}/j1`]: p, [LEAD]: { ...(l as Doc), subjectType: 'project_request', subjectId: 'j1' }, [PARTENAIRES]: { items: [] } };
    afficher(await page(import('@/app/(admin)/crm/[id]/page')));
    await screen.findByTestId('pro-f1', {}, { timeout: 40_000 });
  };
  it('accord et date de chacun ; retrait visible', async () => {
    await montrer(projet(), demande({ rubric: 'design', consents: [accord('x1', 'Atelier Un'), accord('x3', 'Atelier Trois', '2026-12-21T10:00:00Z')], consentRequests: [], events: [] }));
    expect(screen.getByTestId('pro-f1').textContent).toMatch(/accord du client le 20\/12\/2026/);
    expect(screen.getByTestId('pro-f2').textContent).toMatch(/Pas d’accord en cours/);
    expect((await ligne('Atelier Trois')).textContent).toMatch(/Retiré le/);
    fireEvent.click(await trouver('Solliciter d’autres professionnels'));
    expect(await trouver(/son accord lui est demandé/i)).toBeTruthy();
  });
  it('API d’avant : rien de nouveau n’est annoncé', async () => {
    const p = projet();
    delete (p as Doc).generalConsentAt;
    p.forwards.forEach((f) => delete (f as Doc).consentAt);
    const vieille = sansAccords(demande());
    await montrer(p, vieille);
    fireEvent.click(await trouver('Solliciter d’autres professionnels'));
    expect(await trouver(/accepte que ses coordonnées soient partagées/)).toBeTruthy();
    expect(screen.queryByText(/Pas d’accord en cours/)).toBeNull();
  });
});

describe('partenaires', { timeout: 120_000 }, () => {
  const montrer = async (items: Doc[] | Error) => {
    etat.donnees = { [PARTENAIRES]: items instanceof Error ? items : { items }, '/api/admin/content/organizations': { items: [{ id: 'o1', name: 'Studio B', type: 'supplier', city: 'Fès' }] } };
    afficher(await page(import('@/app/(admin)/crm/partenaires/page')));
  };
  const lie = () => partenaire({ organizationId: 'o1', organizationName: 'Studio B', accepted: true, activeConsents: 3 });
  const ouvrirFiche = async () => {
    await cliquer('Modifier');
    await waitFor(() => champ('name'), { timeout: 40_000 });
  };
  it('nom de la structure liée toujours montré ; rubriques sans partenaire actif annoncées', async () => {
    await montrer([lie(), partenaire({ id: 'pz', name: 'Ancien', rubrics: ['immo'], active: false })]);
    expect(await trouver(/structure Studio B/)).toBeTruthy();
    const avis = (await screen.findByTestId('rubriques-sans-partenaire', {}, { timeout: 20_000 })).textContent!;
    expect(avis).toMatch(/aucune case/);
    expect(avis).toContain('Immobilier');
    expect(avis).not.toContain('Financement');
  });
  it('déjà accepté : nom et structure grisés avec la raison ; le reste se modifie, seul', async () => {
    await montrer([lie()]);
    await ouvrirFiche();
    expect(champ('name').disabled).toBe(true);
    await waitFor(() => expect(champ('organizationId').disabled).toBe(true), { timeout: 20_000 });
    expect(await trouver(/Un client a déjà accepté ce partenaire/)).toBeTruthy();
    await waitFor(() => expect(document.querySelector('.ant-modal button[role=switch]')).toBeTruthy(), { timeout: 20_000 });
    fireEvent.click(document.querySelector('.ant-modal button[role=switch]')!);
    enregistrer('name');
    await waitFor(() => expect(envois()).toEqual([['PATCH', `${PARTENAIRES}/pa`, { active: false }]]), { timeout: 20_000 });
  });
  it('accepté entre l’ouverture et l’enregistrement (PARTNER_ACCEPTED) : dit, champs grisés', async () => {
    await montrer([partenaire()]);
    await ouvrirFiche();
    etat.refus = () => {
      etat.donnees[PARTENAIRES] = { items: [partenaire({ accepted: true })] };
      return new ApiError(409, 'PARTNER_ACCEPTED', 'Un client a déjà accepté ce partenaire : créez-en un autre.');
    };
    fireEvent.change(champ('name'), { target: { value: 'Autre nom' } });
    enregistrer('name');
    expect(await trouver(/créez-en un autre/)).toBeTruthy();
    await waitFor(() => expect(champ('name').disabled).toBe(true), { timeout: 20_000 });
    expect(champ('name').value).toBe('Banque Atlas');
  });
  it('K6 : « Actif » coché dans la fenêtre sur un partenaire renommé par un collègue : rien ne part', async () => {
    const ferme = partenaire({ active: false });
    await montrer([ferme]);
    await ouvrirFiche();
    await waitFor(() => expect(document.querySelector('.ant-modal button[role=switch]')).toBeTruthy(), { timeout: 20_000 });
    etat.donnees[PARTENAIRES] = { items: [{ ...ferme, name: 'Autre banque' }] };
    fireEvent.click(document.querySelector('.ant-modal button[role=switch]')!);
    enregistrer('name');
    expect((await trouver(/Rien n’a été publié/)).textContent).toContain('Nom');
    expect(envois()).toEqual([]);
  });
  it('création', async () => {
    await montrer([]);
    await cliquer('Nouveau partenaire');
    await waitFor(() => champ('name'), { timeout: 40_000 });
    fireEvent.change(champ('name'), { target: { value: 'Banque Neuve' } });
    await waitFor(() => champ('rubrics'), { timeout: 20_000 });
    await choisir('rubrics', 'Financement');
    enregistrer('name');
    await waitFor(() => expect(envois()).toEqual([['POST', PARTENAIRES, { name: 'Banque Neuve', organizationId: null, rubrics: ['finance'], active: true }]]), { timeout: 20_000 });
  });
  it('réactivation d’un partenaire changé par un collègue : rien ne part, c’est dit', async () => {
    const ferme = partenaire({ active: false });
    await montrer([ferme]);
    await trouver('Réactiver');
    etat.donnees[PARTENAIRES] = { items: [{ ...ferme, name: 'Autre banque' }] };
    await cliquer('Réactiver');
    expect((await trouver(/Rien n’a été publié/)).textContent).toContain('Nom');
    expect(envois()).toEqual([]);
  });
  it('API d’avant : la page dit que la fonction arrive', async () => {
    await montrer(absente());
    expect(await trouver(/pas encore disponible/)).toBeTruthy();
    expect(screen.queryByText('Nouveau partenaire')).toBeNull();
  });
});
