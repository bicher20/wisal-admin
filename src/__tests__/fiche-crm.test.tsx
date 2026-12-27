// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';
import type { LeadDetail, Stage } from '@/lib/types';
import { champ, choisir, cliquer, envois, etat, page, type Doc } from './aide/collegue';

/** Fiche d'une demande : tout le traitement sur un écran (contrat du 27/12/2026). */
vi.mock('next/navigation', async () => ({ ...(await import('./aide/collegue')).fausseNavigation, useParams: () => ({ id: 'l1' }) }));
vi.mock('@/lib/api', async (orig) => (await import('./aide/collegue')).fausseApi(await orig()));
const { ApiError } = await import('@/lib/api');
const { fmtMad } = await import('@/lib/format');
const { nextAction } = await import('@/components/crm/next-action');
const { closingNotice } = await import('@/components/crm/stage-change-modal');
const { morningIn } = await import('@/components/crm/follow-up');
beforeAll(installerNavigateur);
beforeEach(() => {
  etat.appels.length = 0;
  etat.lues.length = 0;
  sessionStorage.clear();
  Object.assign(etat, { refus: null, ancienne: false, droits: null, donnees: {}, adresse: '' });
});
afterEach(cleanup);
const LEAD = '/api/admin/crm/leads/l1';
const PROJET = '/api/admin/designbuild/projects/j1';
const T = { timeout: 40_000 };
const trouver = (t: string | RegExp) => screen.findByText(t, {}, T);
const hier = new Date(Date.now() - 24 * 3600_000).toISOString();
const demande = (over: Doc = {}): Doc => ({
  id: 'l1', reference: 'D-1', rubric: 'design', type: 'brief_conception', city: 'Fès', subjectType: 'project_request', subjectId: 'j1', stage: 'new', stageLabel: 'Nouveau', stageKind: 'open', assigneeId: 'u', slaDueAt: '2099-01-01T00:00:00Z', firstContactAt: '2026-12-02T10:00:00Z', closedAt: null, invoicedAt: null, createdAt: '2026-12-01T10:00:00Z', partnerConsentAt: null, message: null, source: null,
  data: { details: { surfaceM2: 120, chairs: 3 }, wishedProfileIds: ['w1'], listingId: null }, requester: { id: 'c1', firstName: 'Lina', lastName: 'K', email: 'l@a.test', phone: '0612345678' }, guest: { name: null, email: null, phone: null }, recontactAt: null, followUpAt: null, followUpNote: null, priority: 0, labels: [], events: [], consents: [], consentRequests: [], projectRequest: { id: 'j1', status: 'quoted', quotes: [], forwards: [] }, cabinetProject: null, ...over,
});
const pro = (n: string, over: Doc = {}): Doc => ({ forwardId: `f${n}`, forwardStatus: 'quoted', profileSlug: `s${n}`, proName: `Atelier ${n}`, verified: true, quoteId: `q${n}`, amountMad: 500000, delayWeeks: 8, quotedAt: hier, message: `Message ${n}`, validUntil: '2099-01-10T00:00:00Z', documentId: null, consentAt: null, chosen: false, ...over });
const projet = (over: Doc = {}): Doc => ({ id: 'j1', leadId: 'l1', reference: 'D-1', rubric: 'design', city: 'Fès', details: {}, status: 'quoted', createdAt: '2026-12-01T10:00:00Z', wishedProfileIds: [], partnerConsent: false, generalConsentAt: null, events: [], documents: [], forwards: [pro('1', { documentId: 'pdf1' }), pro('2', { amountMad: 400000, delayWeeks: 12 }), pro('3', { forwardStatus: 'declined', quoteId: null, amountMad: null, delayWeeks: null, message: null, declineReason: 'Planning complet' })], ...over });
const etapes = [['new', 'Nouveau', 'open'], ['won', 'Gagné', 'won'], ['lost', 'Perdu', 'lost']].map(([key, label, kind], i) => ({ id: `s${i}`, key, label, kind, position: i, countsAsContact: false, active: true }));
const ouvrir = async (l: Doc = demande(), p: unknown = projet(), autres: Doc = {}) => {
  etat.donnees = { [LEAD]: l, [PROJET]: p, '/api/admin/crm/config/stages': { items: etapes }, '/api/admin/crm/config/lost-reasons': { items: [{ id: 'r', key: 'price', label: 'Trop cher', active: true }] }, '/api/admin/settings': { 'designbuild.maxForwards': 5 }, ...autres };
  afficher(await page(import('@/app/(admin)/crm/[id]/page')));
  await screen.findByTestId('fiche-entete', {}, T);
};
const prochaine = () => screen.getByTestId('prochaine-action').textContent!;

describe('en-tête', { timeout: 120_000 }, () => {
  it('besoin en une phrase, appel, WhatsApp et e-mail', async () => {
    await ouvrir();
    expect(await trouver('Projet d’aménagement à Fès : 120 m², 3 fauteuils')).toBeTruthy();
    const liens = [...screen.getByTestId('fiche-entete').querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(liens).toEqual(['tel:0612345678', 'https://wa.me/212612345678', 'mailto:l@a.test']);
  });
  it('coordonnées saisies par un visiteur : jamais remplacées par celles du compte de même adresse (E1)', async () => {
    await ouvrir(demande({ guest: { name: 'Nadia Saisie', email: 'l@a.test', phone: '0699999999' }, events: [{ id: 'e', leadId: 'l1', type: 'note', actorId: null, body: null, meta: { kind: 'consent_requested', origin: 'form', partnerId: 'p', partnerName: 'Atelier P' }, createdAt: hier }], consentRequests: [{ partnerId: 'p', partnerName: 'Atelier P' }] }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nadia Saisie');
    expect(screen.getByTestId('fiche-entete').innerHTML).toContain('tel:0699999999');
    expect(document.body.innerHTML).not.toContain('0612345678');
    expect(screen.getByTestId('compte-existant').textContent).toMatch(/compte de Lina K.*Rien ne prouve/);
    // Accord coché sans connexion : ni accepté, ni « demandé » au titulaire comme s'il devait répondre à l'équipe
    const accords = (await screen.findByTestId('accords', {}, T)).textContent;
    expect(accords).toContain('À confirmer par le client');
    expect(accords).not.toContain('Accepté');
  });
  it('compte connecté : pas d’avertissement', async () => {
    await ouvrir();
    expect(screen.queryByTestId('compte-existant')).toBeNull();
  });
});

describe('traitement d’un projet dans la fiche', { timeout: 120_000 }, () => {
  it('devis comparables : montant, délai, validité, message, PDF, motif du refus', async () => {
    await ouvrir();
    const un = await screen.findByTestId('pro-f1', {}, T);
    expect(un.textContent).toMatch(/500.000 MAD.*8 semaines.*Le plus court.*10\/01\/2099.*Message 1.*Ouvrir le devis PDF/);
    expect(screen.getByTestId('pro-f2').textContent).toMatch(/400.000 MAD.*Le moins cher.*Pas de PDF/);
    expect(screen.getByTestId('pro-f3').textContent).toContain('Motif : Planning complet');
    expect(prochaine()).toContain('Aider le client à choisir : 2 devis reçus');
  });
  it('proposition retenue par le client : en tête, et prochaine action', async () => {
    await ouvrir(demande(), projet({ status: 'in_progress', forwards: [pro('1'), pro('2', { chosen: true })] }));
    await screen.findByTestId('pro-f2', {}, T);
    expect([...document.querySelectorAll('.crm-pro')].map((x) => x.getAttribute('data-testid'))).toEqual(['pro-f2', 'pro-f1']);
    expect(screen.getByTestId('pro-f2').textContent).toContain('Retenue par le client');
    expect(prochaine()).toContain('Suivre le projet avec Atelier 2');
  });
  it('pièce du client et PDF : ouverts par leur lien signé', async () => {
    const ouvert = vi.spyOn(window, 'open').mockReturnValue(null);
    await ouvrir(demande(), projet({ documents: [{ id: 'd1', filename: 'plan.pdf' }] }), { '/api/projects/documents/d1/link': { url: '/files/d1' }, '/api/projects/documents/pdf1/link': { url: '/files/pdf1' } });
    fireEvent.click(await trouver('plan.pdf'));
    fireEvent.click(await trouver('Ouvrir le devis PDF'));
    await waitFor(() => expect(ouvert.mock.calls.map((c) => String(c[0]).replace(/^https?:\/\/[^/]+/, ''))).toEqual(['/files/d1', '/files/pdf1']), T);
    ouvert.mockRestore();
  });
  it('transmettre : confirmé avant l’envoi, avec la note', async () => {
    await ouvrir(demande(), projet({ status: 'received', forwards: [], wishedProfileIds: ['w1'] }), { '/api/admin/designbuild/candidates': { items: [{ id: 'w1', slug: 'x', name: 'Studio Rif', verified: true, headline: '', cities: ['Fès'], services: [] }] } });
    await trouver('Studio Rif');
    expect(prochaine()).toContain('Choisir les professionnels');
    fireEvent.change(champ('note'), { target: { value: 'Urgent' } });
    fireEvent.click(await trouver('Transmettre à 1 professionnel(s)'));
    await trouver(/ne se reprend pas/);
    expect(envois()).toEqual([]);
    fireEvent.click(await trouver('Transmettre'));
    await waitFor(() => expect(envois()).toEqual([['POST', `${PROJET}/forward`, { profileIds: ['w1'], noteToPro: 'Urgent' }]]), T);
  });
  it('clore sans suite : rien sans motif, puis motif et note envoyés', async () => {
    await ouvrir();
    await screen.findByTestId('pro-f1', {}, T);
    await cliquer('Clore la demande');
    fireEvent.click(await trouver(/^Sans suite/));
    const valider = await trouver('Clore sans suite');
    fireEvent.click(valider);
    expect(await trouver('Choisissez un motif.')).toBeTruthy();
    expect(envois()).toEqual([]);
    await choisir('lostReason', 'Trop cher');
    fireEvent.click(valider);
    await waitFor(() => expect(envois()).toEqual([['POST', `${PROJET}/status`, { status: 'cancelled', lostReason: 'price' }]]), T);
  });
  it('API d’avant : même geste sans le motif, et l’écart entre CRM et projet est dit', async () => {
    etat.ancienne = true;
    const vieille = Object.fromEntries(Object.entries(demande()).filter(([k]) => !['projectRequest', 'cabinetProject', 'followUpAt', 'followUpNote', 'priority'].includes(k)));
    await ouvrir(vieille, projet({ status: 'cancelled' }));
    expect(await trouver('Projet clos, demande encore ouverte dans le CRM')).toBeTruthy();
    expect(screen.queryByText('Poser un rappel')).toBeNull();
    expect(screen.queryByText('Marquer prioritaire')).toBeNull();
  });
  it('confiée sans droit commercial : devis lisibles, aucun geste réservé', async () => {
    etat.droits = ['can_edit_content'];
    await ouvrir(demande({ projectRequest: { id: 'j1', status: 'quoted', forwards: [{ id: 'f1', proName: 'Atelier 1', status: 'quoted' }], quotes: [{ id: 'q1', forwardId: 'f1', amountMad: 300000, delayWeeks: 2, message: 'Bonjour' }] } }), new Error('ne doit pas être lu'));
    expect((await screen.findByTestId('pro-f1', {}, T)).textContent).toMatch(/300.000 MAD/);
    expect(screen.queryByText('Solliciter d’autres professionnels')).toBeNull();
    expect(etat.lectures(PROJET)).toBe(0);
  });
});

describe('client sans compte : son choix enregistré par l’équipe', { timeout: 120_000 }, () => {
  const sansCompte = () => demande({ requester: null, guest: { name: 'Lina K', email: 'l@a.test', phone: '06' } });
  const remplir = async () => {
    await cliquer('Enregistrer son choix');
    await trouver(/n’ouvre pas les coordonnées/);
    await waitFor(() => champ('choix_forwardId'), T);
    await choisir('choix_forwardId', `Atelier 2 · ${fmtMad(400000)}`);
  };
  const valider = async () => fireEvent.click((await screen.findAllByText('Enregistrer', {}, T)).at(-1)!);
  it('note obligatoire, puis envoyée avec la proposition', async () => {
    await ouvrir(sansCompte());
    await remplir();
    await valider();
    expect(await trouver('Dites comment le client a donné son choix.')).toBeTruthy();
    expect(envois()).toEqual([]);
    fireEvent.change(champ('choix_note'), { target: { value: 'Par téléphone' } });
    await valider();
    await waitFor(() => expect(envois()).toEqual([['POST', `${LEAD}/project-choice`, { forwardId: 'f2', note: 'Par téléphone' }]]), T);
  });
  it('compte créé entre-temps (CLIENT_HAS_ACCOUNT) : dit, et la fiche est relue', async () => {
    await ouvrir(sansCompte());
    await remplir();
    fireEvent.change(champ('choix_note'), { target: { value: 'Par téléphone' } });
    etat.refus = () => {
      etat.donnees[LEAD] = demande();
      return new ApiError(409, 'CLIENT_HAS_ACCOUNT', 'Ce praticien a un compte : c’est à lui de retenir une proposition, depuis son espace.');
    };
    await valider();
    expect(await trouver(/c’est à lui de retenir une proposition/)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Enregistrer son choix')).toBeNull(), T);
  });
  it('client avec compte : bouton absent', async () => {
    await ouvrir();
    await screen.findByTestId('pro-f1', {}, T);
    expect(screen.queryByText('Enregistrer son choix')).toBeNull();
  });
  it('fiche rouverte par la relance : la demande du client reste close jusqu’au geste de l’équipe', async () => {
    await ouvrir(demande({ clientRequestClosed: true, projectRequest: { id: 'j1', status: 'cancelled' } }), projet({ status: 'cancelled' }));
    expect(prochaine()).toContain('Reprendre contact avec Lina K');
    fireEvent.click(await trouver('Rouvrir la demande'));
    expect(envois()).toEqual([]);
    fireEvent.click(await trouver('Rouvrir'));
    await waitFor(() => expect(envois()).toEqual([['POST', `${LEAD}/project-reopen`, undefined]]), T);
  });
  it('projet déjà clos, demande encore ouverte : la clôture vise le CRM, pas le projet', async () => {
    await ouvrir(demande({ projectRequest: { id: 'j1', status: 'cancelled' } }), projet({ status: 'cancelled' }));
    fireEvent.click(await trouver('Clore dans le CRM'));
    fireEvent.click(await trouver('Sans suite'));
    await waitFor(() => champ('lostReason'), T);
    await choisir('lostReason', 'Trop cher');
    fireEvent.click(await trouver('Clore sans suite'));
    await waitFor(() => expect(envois()).toEqual([['POST', `${LEAD}/stage`, { stage: 'lost', seenStage: 'new', lostReason: 'price' }]]), T);
  });
});

describe('demande sans projet', { timeout: 120_000 }, () => {
  const simple = (over: Doc = {}) => demande({ rubric: 'finance', type: 'demande_financement', subjectType: null, subjectId: null, projectRequest: null, data: {}, ...over });
  it('clôture par l’étape, avec le motif et l’étape vue', async () => {
    await ouvrir(simple());
    await cliquer('Clore la demande');
    fireEvent.click(await trouver('Sans suite'));
    await waitFor(() => champ('lostReason'), T);
    await choisir('lostReason', 'Trop cher');
    fireEvent.click(await trouver('Clore sans suite'));
    await waitFor(() => expect(envois()).toEqual([['POST', `${LEAD}/stage`, { stage: 'lost', seenStage: 'new', lostReason: 'price' }]]), T);
  });
  it('accord donné sans envoi noté : « à envoyer » ; une carte déplacée n’est pas un envoi', async () => {
    const accord = { partnerId: 'b', partnerName: 'Banque B', grantedAt: '2026-12-10T10:00:00Z', withdrawnAt: null };
    const ev = (type: string, meta: Doc) => ({ id: type, leadId: 'l1', type, actorId: 'u', body: null, meta, createdAt: '2026-12-11T10:00:00Z' });
    await ouvrir(simple({ consents: [accord], events: [ev('stage_changed', { stage: 'transferred', partnerId: 'b', partnerName: 'Banque B' })] }));
    expect(prochaine()).toContain('Envoyer le dossier à Banque B');
    expect((await screen.findByTestId('accords', {}, T)).textContent).toContain('À envoyer, puis à noter');
    cleanup();
    await ouvrir(simple({ consents: [accord], events: [ev('transferred_to_partner', { partnerId: 'b', partnerName: 'Banque B' })] }));
    expect(prochaine()).not.toContain('Envoyer le dossier');
    expect((await screen.findByTestId('accords', {}, T)).textContent).toContain('Noté par l’équipe le 11/12/2026');
  });
  it('« Transmis au partenaire » : dit que rien ne part d’ici', async () => {
    await ouvrir(simple());
    await choisir('type', 'Transmis au partenaire');
    expect(await trouver('Rien ne part d’ici')).toBeTruthy();
  });
});

describe('échange, rappel, priorité', { timeout: 120_000 }, () => {
  const enRetard = () => demande({ followUpAt: hier, followUpNote: 'Demander les clés' });
  it('type jamais choisi d’office : sans lui, rien ne part', async () => {
    await ouvrir();
    fireEvent.change(champ('body'), { target: { value: 'Message laissé' } });
    fireEvent.click(screen.getByText('Ajouter'));
    expect(await trouver('Dites ce que vous avez fait.')).toBeTruthy();
    expect(envois()).toEqual([]);
  });
  it('rappel échu : prochaine action avec sa note ; noter l’appel le retire', async () => {
    await ouvrir(enRetard());
    expect(prochaine()).toMatch(/Rappeler Lina K.*Demander les clés.*en retard/);
    await choisir('type', 'Appel');
    fireEvent.change(champ('body'), { target: { value: 'Vu avec elle' } });
    await trouver(/est fait : le retirer/);
    fireEvent.click(screen.getByText('Ajouter'));
    await waitFor(() => expect(envois()).toEqual([['POST', `${LEAD}/activities`, { type: 'call', body: 'Vu avec elle' }], ['PATCH', `${LEAD}/follow-up`, { at: null, note: null, seenAt: hier }]]), T);
  });
  it('une note ne retire pas le rappel', async () => {
    await ouvrir(enRetard());
    await choisir('type', 'Note');
    fireEvent.change(champ('body'), { target: { value: 'Interne' } });
    fireEvent.click(screen.getByText('Ajouter'));
    await waitFor(() => expect(envois()).toEqual([['POST', `${LEAD}/activities`, { type: 'note', body: 'Interne' }]]), T);
  });
  it('poser un rappel avec une note', async () => {
    await ouvrir();
    fireEvent.click(await trouver('Poser un rappel'));
    fireEvent.click(await trouver('Dans 3 jours'));
    fireEvent.change(champ('rappel_note'), { target: { value: 'Relancer' } });
    fireEvent.click(await trouver('Enregistrer le rappel'));
    await waitFor(() => expect(envois()).toEqual([['PATCH', `${LEAD}/follow-up`, { at: morningIn(3), note: 'Relancer', seenAt: null }]]), T);
  });
  it('priorité : bascule', async () => {
    await ouvrir(demande({ priority: 1 }));
    fireEvent.click(await trouver('Prioritaire'));
    await waitFor(() => expect(envois()).toEqual([['PATCH', `${LEAD}/priority`, { priority: 0 }]]), T);
  });
});

describe('comprendre un dossier en quelques secondes', { timeout: 120_000 }, () => {
  const etape = (key: string, state: string, label: string, names: string[] = []) => ({ key, state, label, names, at: state === 'next' ? null : '2026-12-11T10:00:00Z', description: '' });
  const journey = (over: Doc = {}) => ({ step: 'consent_requested', stepLabel: 'Accord demandé', callbackBy: null, steps: [etape('received', 'done', 'Reçue'), etape('consent_requested', 'waiting', 'Accord demandé', ['Atelier 1']), etape('answered', 'next', 'Réponse reçue')], ...over });
  it('fait, attendu et restant avec les mots du client ; type de projet, responsable et intervenants', async () => {
    await ouvrir(demande({ journey: journey(), cabinetProject: { id: 'c', name: 'X', kind: 'creation', city: 'Fès', steps: [] }, consents: [{ partnerId: 'b', partnerName: 'Banque B', grantedAt: hier, withdrawnAt: null }] }), projet({ forwards: [pro('1', { chosen: true }), pro('2', { forwardStatus: 'viewed', quoteId: null })] }));
    const suite = (await screen.findByTestId('suite-demande', {}, T)).querySelectorAll('li');
    expect([...suite].map((x) => x.textContent)).toEqual(['ReçueLe 11/12/2026', 'Accord demandéAttend le client · Atelier 1', 'Réponse reçueÀ venir']);
    expect(suite[1]!.getAttribute('aria-current')).toBe('step');
    await waitFor(() => expect(screen.getByTestId('qui-quoi').textContent).toMatch(/Aménagement · Création de cabinet.*Atelier 1 \(retenu par le client\).*Atelier 2 \(vue, sans réponse\).*Banque B \(accepté par le client\)/), T);
  });
  it('rappel promis au client : la date qu’il a lue, à la place du délai interne ; API d’avant : rien de plus', async () => {
    await ouvrir(demande({ firstContactAt: null, slaDueAt: '2099-01-01T14:00:00Z', journey: journey({ callbackBy: '2099-01-01T12:00:00Z' }) }));
    expect((await screen.findByTestId('rappel-promis', {}, T)).textContent).toMatch(/^Rappel promis au client avant le 01\/01\/2099/);
    expect(prochaine()).not.toContain('Première réponse avant');
    cleanup();
    await ouvrir(demande({ firstContactAt: null, slaDueAt: '2099-01-01T14:00:00Z' }));
    expect(screen.queryByTestId('rappel-promis')).toBeNull();
    expect(screen.queryByTestId('suite-demande')).toBeNull();
    expect(prochaine()).toContain('Première réponse avant');
  });
  it('local pas encore trouvé : dit dans le besoin, sans mesure inventée', async () => {
    await ouvrir(demande({ data: { details: { premises: 'searching', timeline: 'later' } } }));
    expect(await trouver('Projet d’aménagement à Fès : local pas encore trouvé, plus tard')).toBeTruthy();
  });
  it('attribuer : le responsable affiché part avec le geste ; pris entre-temps, la fiche est relue', async () => {
    etat.refus = (path) => (path.endsWith('/assign') ? new ApiError(409, 'ASSIGNEE_CHANGED', 'Le responsable a changé.') : null);
    await ouvrir(demande({ assigneeId: null }), projet(), { '/api/admin/crm/assignees': { items: [{ id: 'k', name: 'Karim', email: 'k@a.test', relations: ['sales'] }] } });
    const lectures = etat.lectures(LEAD);
    const liste = screen.getByRole('combobox', { name: 'Responsable' }).closest('.ant-select')!;
    fireEvent.mouseDown(liste.querySelector('.ant-select-selector, .ant-select-content') ?? liste);
    fireEvent.click(await waitFor(() => [...document.querySelectorAll('.ant-select-item-option')].find((x) => /Karim/.test(x.textContent!)) ?? Promise.reject(new Error('pas ouvert')), T));
    await waitFor(() => expect(envois()).toEqual([['POST', `${LEAD}/assign`, { assigneeId: 'k', seenAssigneeId: null }]]), T);
    await waitFor(() => expect(etat.lectures(LEAD)).toBeGreaterThan(lectures), T);
  });
});

describe('prochaine action et effets d’une clôture', () => {
  it('accord demandé sans réponse : relancer le client ; un rappel posé passe avant', () => {
    const l = demande({ rubric: 'finance', subjectType: null, subjectId: null, projectRequest: null, consents: [], consentRequests: [{ partnerId: 'b', partnerName: 'Banque B' }] }) as never as LeadDetail;
    expect(nextAction(l)).toMatchObject({ key: 'accord_attendu', title: 'Relancer Lina K pour son accord' });
    expect(nextAction({ ...l, followUpAt: '2099-01-01T10:00:00Z' }).key).toBe('prevu');
  });
  it('clôture d’une demande d’aménagement : ses suites sont dites ; pas pour les autres', () => {
    const [ouverte, gagnee] = [etapes[0], etapes[1]] as never as Stage[];
    expect(closingNotice({ rubric: 'design', closedAt: null }, gagnee)).toMatch(/clos aussi/);
    expect(closingNotice({ rubric: 'design', closedAt: null }, ouverte)).toBeUndefined();
    expect(closingNotice({ rubric: 'immo', closedAt: null }, gagnee)).toBeUndefined();
  });
});

describe('repères', { timeout: 120_000 }, () => {
  it('projet de cabinet : étapes et état en mots', async () => {
    await ouvrir(demande({ cabinetProject: { id: 'c', name: 'Mon cabinet à Fès', kind: 'creation', city: 'Fès', steps: [{ key: 'local', state: 'done' }, { key: 'finance', state: 'waiting' }, { key: 'team', state: 'skipped' }] } }));
    const bloc = (await screen.findByTestId('projet-cabinet', {}, T)).textContent!;
    expect(bloc).toContain('Mon cabinet à Fès');
    expect(bloc).toMatch(/1 étape terminée sur 2/);
    expect(bloc).toMatch(/LocalTerminé.*FinancementEn cours · réponse attendue.*ÉquipePas concerné/);
  });
  it('projet de cabinet : étape bloquée avec sa raison, commande en route, étape encore inconnue', async () => {
    await ouvrir(demande({ cabinetProject: { id: 'c', name: 'Mon cabinet', kind: 'creation', city: null, steps: [{ key: 'build', state: 'blocked', reply: true, blockMotive: 'budget', blockReason: 'Devis trop élevés' }, { key: 'equip', state: 'waiting', inProgress: true }, { key: 'formalities', state: 'todo' }, { key: 'future', state: 'nouvel_etat' }] } }));
    const bloc = (await screen.findByTestId('projet-cabinet', {}, T)).textContent!;
    expect(bloc).toContain('TravauxBloqué · une réponse l’attendBudget insuffisant : Devis trop élevés');
    expect(bloc).toContain('ÉquipementEn cours · proposition retenue ou commande en route');
    expect(bloc).toContain('Démarches et autorisationsÀ faire');
    expect(bloc).toContain('futurenouvel_etat');
  });
  it('historique lisible : devis et refus attribués au professionnel, étape par son nom', async () => {
    const ev = (id: string, type: string, meta: Doc, actorId: string | null) => ({ id, leadId: 'l1', type, actorId, body: null, meta, createdAt: hier });
    await ouvrir(demande({ events: [ev('1', 'created', {}, 'c1'), ev('2', 'note', { kind: 'pro_quote', amountMad: 700000 }, 'x'), ev('3', 'note', { kind: 'pro_declined', reason: 'Trop loin' }, 'y'), ev('4', 'stage_changed', { to: 's2', stage: 'lost', lostReason: 'price' }, null)] }));
    await waitFor(() => expect(document.querySelector('.ant-timeline')!.textContent).toContain('Trop cher'), T);
    const lignes = [...document.querySelectorAll('.ant-timeline-item')].map((x) => x.textContent!);
    expect(lignes[0]).toMatch(/Nouvelle étape : Perdu · Motif : Trop cher.*Automatique/);
    expect(lignes[1]).toMatch(/déclinée.*Trop loin.*Professionnel/);
    expect(lignes[2]).toMatch(/Devis reçu.*700.000 MAD.*Professionnel/);
    expect(lignes[3]).toMatch(/Demande créée.*Client/);
  });
});

describe('Aménagement et travaux', { timeout: 120_000 }, () => {
  it('la liste ouvre la fiche du CRM, sans second tiroir', async () => {
    etat.donnees = { '/api/admin/designbuild/projects': { items: [projet()], total: 1 } };
    afficher(await page(import('@/app/(admin)/design-build/page')));
    const lien = (await trouver('D-1')).closest('a')!;
    expect(lien.getAttribute('href')).toBe('/crm/l1');
    expect(within(document.body).queryByText('Professionnels sollicités')).toBeNull();
  });
});
