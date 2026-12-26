// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';
import { etat } from './aide/collegue';

/** E10 : rien ne se déplace pendant le chargement. */
vi.mock('next/navigation', async () => (await import('./aide/collegue')).fausseNavigation);
const lent = { chemin: '' };
vi.mock('@/lib/api', async (orig) => {
  const faux = (await import('./aide/collegue')).fausseApi(await orig());
  return { ...faux, api: async (chemin: string, init?: object) => (chemin === lent.chemin && (await new Promise((ok) => setTimeout(ok, 300))), faux.api(chemin, init)) };
});
beforeAll(installerNavigateur);
beforeEach(() => Object.assign(etat, { donnees: {}, adresse: '', droits: null }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('stabilité au chargement', { timeout: 120_000 }, () => {
  it.each([[false, 'Replier le menu'], [true, 'Déplier le menu']])('écran étroit (%s) : le menu a sa largeur dès le premier affichage', async (etroit, nom) => {
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q.includes('max-width: 991') ? etroit : false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }) as never);
    // Classes successives du menu, y compris celle remplacée avant même la première image
    const vus: string[] = [];
    const noter = (classe: string) => vus.push(classe.includes('ant-layout-sider-collapsed') ? 'Déplier le menu' : 'Replier le menu');
    const suivi = new MutationObserver((changements) => {
      for (const c of changements) if (c.type === 'attributes' && (c.target as Element).matches('aside.ant-layout-sider')) noter(c.oldValue ?? '');
      for (const m of document.querySelectorAll('aside.ant-layout-sider')) noter(m.className);
    });
    suivi.observe(document.body, { childList: true, subtree: true, attributeFilter: ['class'], attributeOldValue: true });
    const { AdminShell } = await import('@/components/admin-shell');
    afficher(<AdminShell>contenu</AdminShell>);
    await screen.findByText('contenu', {}, { timeout: 40_000 });
    suivi.disconnect();
    expect(new Set(vus)).toEqual(new Set([nom]));
  });
  it('tableau de bord : l’alerte des e-mails arrive avec le contenu, jamais au-dessus d’un écran encore en chargement', async () => {
    const { default: Page } = await import('@/app/(admin)/page');
    lent.chemin = '/api/admin/overview';
    etat.donnees = { '/api/admin/overview': new Error('Panne momentanée.'), '/api/admin/team-notifications/settings': { warnings: [{ category: 'new_lead', label: 'Nouveaux leads', reason: 'no_recipients' }] } };
    const ensemble: boolean[] = [];
    const suivi = new MutationObserver(() => ensemble.push(!!document.querySelector('.ant-skeleton') && document.body.textContent!.includes('Emails de l’équipe non configurés')));
    suivi.observe(document.body, { childList: true, subtree: true });
    afficher(<Page />);
    expect(await screen.findByText('Emails de l’équipe non configurés', {}, { timeout: 20_000 })).toBeTruthy();
    suivi.disconnect();
    expect(ensemble).not.toContain(true);
  });
  it('catégories d’équipement : avis et ligne du coefficient déjà en place pendant la lecture des réglages', async () => {
    const { default: Page } = await import('@/app/(admin)/equip/categories/page');
    etat.donnees = { '/api/admin/settings': new Error('réglages non lus') };
    afficher(<Page />);
    expect(document.querySelector('.ant-pro-page-container-content')).toBeTruthy();
    expect(screen.getByText('Ces catégories font partie des listes communes du site.')).toBeTruthy();
  });
});
