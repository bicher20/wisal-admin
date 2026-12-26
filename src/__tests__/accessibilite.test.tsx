// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Form, Tabs } from 'antd';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';
import { etat } from './aide/collegue';

/** E10 : titre d'écran, nom des filtres, tableaux et menu au clavier. */
vi.mock('next/navigation', async () => (await import('./aide/collegue')).fausseNavigation);
vi.mock('@/lib/api', async (orig) => (await import('./aide/collegue')).fausseApi(await orig()));
beforeAll(installerNavigateur);
beforeEach(() => Object.assign(etat, { donnees: {}, adresse: '', droits: null }));
afterEach(cleanup);

const SRC = path.resolve(__dirname, '..');
const sources = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__')).map((f) => [f, readFileSync(path.join(SRC, f), 'utf8')] as const);

describe('titre de l’écran', () => {
  it('le titre d’une page est son seul h1', async () => {
    const { PageContainer } = await import('@/components/page-container');
    render(<PageContainer title="Tableau de bord">contenu</PageContainer>);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Tableau de bord']);
  });
  it('dans le cadre de l’admin aussi : le logo n’en ajoute pas un second, vide', async () => {
    const [{ AdminShell }, { PageContainer }] = await Promise.all([import('@/components/admin-shell'), import('@/components/page-container')]);
    afficher(<AdminShell><PageContainer title="Pipeline">contenu</PageContainer></AdminShell>);
    await screen.findByText('contenu', {}, { timeout: 40_000 });
    expect([...document.querySelectorAll('h1')].map((h) => h.textContent)).toEqual(['Pipeline']);
    expect(document.querySelector('.ant-pro-sider-logo img, [class*="sider-logo"] img')).toBeTruthy();
  }, 120_000);
  it('aucun écran ne reprend les composants d’origine : titre sans h1, date à l’heure du poste', () => {
    const fautifs = sources.filter(([f, s]) => !['components/page-container.tsx', 'components/date-time.tsx'].includes(f) && [...s.matchAll(/import \{([^}]*)\} from '@ant-design\/pro-components'/g)].some((m) => /\b(PageContainer|ProFormDateTime\w*)\b/.test(m[1]!)));
    expect(fautifs.map(([f]) => f)).toEqual([]);
  });
});

describe('filtres', () => {
  it('liste sans libellé : nommée par son texte d’exemple ou son nom propre ; dans un formulaire, par le libellé du champ', async () => {
    const { Select } = await import('@/components/select');
    render(<><Select placeholder="Statut" /><Select aria-label="Type" placeholder="Tous les types" /><Form><Form.Item name="ville" label="Ville"><Select placeholder="Choisir" /></Form.Item></Form></>);
    expect(screen.getAllByRole('combobox').map((c) => c.getAttribute('aria-label'))).toEqual(['Statut', 'Type', null]);
    expect(screen.getByLabelText('Ville')).toBeTruthy();
  });
  it('aucun écran ne reprend la liste d’origine', () => {
    const importe = sources.filter(([f, s]) => f !== 'components/select.tsx' && [...s.matchAll(/import \{([^}]*)\} from 'antd'/g)].some((m) => /(^|[ ,])Select([ ,]|$)/.test(m[1]!)));
    expect(importe.map(([f]) => f)).toEqual([]);
  });
});

describe('clavier', { timeout: 120_000 }, () => {
  it('tableau plus large que sa place : sa zone prend le focus ; un tableau qui tient n’ajoute pas d’arrêt', async () => {
    const { AccessibleDom } = await import('@/components/accessible-dom');
    const largeur = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) { return this.id === 'large' ? 900 : 0; });
    try {
      const { rerender } = render(<AccessibleDom />);
      rerender(<><AccessibleDom /><div id="large" className="ant-table-content"><table /></div><div id="petit" className="ant-table-content"><table /></div></>);
      await waitFor(() => expect(document.getElementById('large')!.tabIndex).toBe(0));
      expect(screen.getByRole('group', { name: 'Contenu à faire défiler' }).id).toBe('large');
      expect(document.getElementById('petit')!.hasAttribute('tabindex')).toBe(false);
    } finally {
      largeur.mockRestore();
    }
  });
  it('onglets : la liste d’onglets ne contient que des onglets, pas le bouton des onglets cachés', async () => {
    const { AccessibleDom } = await import('@/components/accessible-dom');
    render(<><AccessibleDom /><Tabs items={[{ key: 'a', label: 'Un' }, { key: 'b', label: 'Deux' }]} /></>);
    await waitFor(() => expect(screen.getByRole('tablist').querySelector('.ant-tabs-nav-more')).toBeNull());
    expect(screen.getByRole('tablist').querySelectorAll('[role=tab]')).toHaveLength(2);
  });
  it('cadre de l’admin : tableaux suivis, menu replié et déplié au clavier par un bouton nommé en français', async () => {
    const { AdminShell } = await import('@/components/admin-shell');
    const largeur = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(900);
    try {
      afficher(<AdminShell><div className="ant-table-content"><table /></div></AdminShell>);
      const bouton = await screen.findByRole('button', { name: 'Replier le menu' }, { timeout: 40_000 });
      expect(await screen.findByRole('group', { name: 'Contenu à faire défiler' })).toBeTruthy();
      expect(bouton.tabIndex).toBe(0);
      fireEvent.keyDown(bouton, { key: 'Enter' });
      fireEvent.keyDown(await screen.findByRole('button', { name: 'Déplier le menu' }, { timeout: 20_000 }), { key: ' ' });
      expect(await screen.findByRole('button', { name: 'Replier le menu' }, { timeout: 20_000 })).toBeTruthy();
    } finally {
      largeur.mockRestore();
    }
  });
});
