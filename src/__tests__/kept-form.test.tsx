// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Form, Input } from 'antd';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';

/** Formulaire gardé au rechargement : envois et relectures qui se croisent (troisième contrôle, E8 à E10, E13). */
type Rubriques = Record<string, { title?: string; description?: string }>;
let enBase: Rubriques = {};
const envois: Rubriques[] = [];
/** Envoi retenu : le test décide quand l'API répond, et si elle refuse. */
let retenu: { repondre: (erreur?: Error) => void } | null = null;
let retenir = false;
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}), usePathname: () => '/' }));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn(async (path: string, init?: { body?: { value: Rubriques } }) => {
    if (path === '/api/admin/seo/rubrics' && init?.body) {
      envois.push(structuredClone(init.body.value));
      if (retenir)
        await new Promise<void>((ok, ko) => {
          retenu = { repondre: (e) => (e ? ko(e) : ok()) };
        });
      enBase = structuredClone(init.body.value);
      return {};
    }
    if (path === '/api/admin/seo/rubrics') return structuredClone(enBase);
    if (path === '/api/admin/seo/missing') return { rubricsWithoutDescription: [], pages: [] };
    return { items: [], total: 0 };
  }),
}));
const { useKeptForm } = await import('@/components/kept-form');
beforeAll(installerNavigateur);
beforeEach(() => {
  envois.length = 0;
  retenu = null;
  retenir = false;
});
afterEach(cleanup);
const pause = (ms = 50) => act(() => new Promise((r) => setTimeout(r, ms)));
const differe = () => {
  let ok!: () => void;
  let ko!: (e: Error) => void;
  const p = new Promise<void>((a, b) => ((ok = a), (ko = b)));
  return { p, ok, ko };
};

describe('Référencement : une rubrique ne reçoit jamais le texte d’une autre (E8)', { timeout: 120_000 }, () => {
  const titre = () => document.querySelector<HTMLInputElement>('input#title')!;
  const taper = (v: string) => fireEvent.change(titre(), { target: { value: v } });
  const rubrique = (nom: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${nom}`) }));
  const enregistrer = () => fireEvent.click([...document.querySelectorAll('form button')].find((b) => /Enregistrer/.test(b.textContent ?? ''))!);
  const ouvrir = async () => {
    enBase = { immo: { title: 'SEO immo' }, transfer: { title: 'SEO cession' } };
    const { default: Page } = await import('@/app/(admin)/cms/referencement/page');
    afficher(<Page />);
    fireEvent.click(await screen.findByText('Pages des rubriques', {}, { timeout: 40_000 }));
    await waitFor(() => expect(titre()?.value).toBe('SEO immo'), { timeout: 40_000 });
    retenir = true;
    taper('SEO immo corrigé');
    enregistrer();
    await waitFor(() => expect(retenu).toBeTruthy(), { timeout: 20_000 });
    rubrique('Cession');
    await waitFor(() => expect(titre().value).toBe('SEO cession'));
  };

  it('enregistrer Immobilier, passer sur Cession pendant l’envoi, revenir : Immobilier garde son texte', async () => {
    await ouvrir();
    await act(async () => retenu!.repondre());
    await pause(200);
    expect(titre().value).toBe('SEO cession');
    rubrique('Immobilier');
    await waitFor(() => expect(titre().value).toBe('SEO immo corrigé'));
    retenir = false;
    taper('SEO immo corrigé deux fois');
    enregistrer();
    await waitFor(() => expect(envois).toHaveLength(2), { timeout: 20_000 });
    expect(envois[1]).toEqual({ immo: { title: 'SEO immo corrigé deux fois' }, transfer: { title: 'SEO cession' } });
  });

  it('revenir avant la réponse : même résultat', async () => {
    await ouvrir();
    rubrique('Immobilier');
    await waitFor(() => expect(titre().value).toBe('SEO immo corrigé'));
    await act(async () => retenu!.repondre());
    await pause(200);
    expect(titre().value).toBe('SEO immo corrigé');
    expect(screen.queryByTestId('saisie-gardee')).toBeNull();
  });

  it('envoi refusé pendant que Cession est affichée : Cession intacte, saisie d’Immobilier signalée et retrouvée', async () => {
    await ouvrir();
    taper('Cession en cours');
    await act(async () => retenu!.repondre(new Error('panne')));
    await pause(200);
    expect(titre().value).toBe('Cession en cours');
    expect(screen.getByText('non enregistré')).toBeTruthy();
    rubrique('Immobilier');
    await waitFor(() => expect(titre().value).toBe('SEO immo corrigé'));
    rubrique('Cession');
    await waitFor(() => expect(titre().value).toBe('Cession en cours'));
    expect(enBase.immo).toEqual({ title: 'SEO immo' });
  });
});

describe('Référencement : le travail d’un collègue n’est jamais remis à son ancien état (E15)', { timeout: 120_000 }, () => {
  const champ = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`)!;
  const enregistrer = () => fireEvent.click([...document.querySelectorAll('form button')].find((b) => /Enregistrer/.test(b.textContent ?? ''))!);
  const ouvrir = async () => {
    enBase = { immo: { title: 'SEO immo', description: 'Description immo' }, transfer: { title: 'SEO cession' } };
    const { default: Page } = await import('@/app/(admin)/cms/referencement/page');
    afficher(<Page />);
    fireEvent.click(await screen.findByText('Pages des rubriques', {}, { timeout: 40_000 }));
    await waitFor(() => expect(champ('title')?.value).toBe('SEO immo'), { timeout: 40_000 });
    fireEvent.change(champ('title'), { target: { value: 'Mon titre' } });
  };

  it('autre rubrique et autre champ changés par un collègue : gardés, et affichés ensuite', async () => {
    await ouvrir();
    enBase = { immo: { title: 'SEO immo', description: 'Description du collègue' }, transfer: { title: 'Cession du collègue' } };
    enregistrer();
    await waitFor(() => expect(envois).toHaveLength(1), { timeout: 20_000 });
    expect(envois[0]).toEqual({ immo: { title: 'Mon titre', description: 'Description du collègue' }, transfer: { title: 'Cession du collègue' } });
    await waitFor(() => expect(champ('description').value).toBe('Description du collègue'), { timeout: 20_000 });
    expect(champ('title').value).toBe('Mon titre');
  });

  it('même champ changé : rien ne part, le champ est nommé et sa version montrée ; un second enregistrement garde la mienne', async () => {
    await ouvrir();
    enBase = { immo: { title: 'Titre du collègue', description: 'Description immo' }, transfer: { title: 'SEO cession' } };
    enregistrer();
    expect(await screen.findByText(/a modifié « Titre SEO »/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(envois).toEqual([]);
    expect((await screen.findByTestId('saisie-gardee', {}, { timeout: 20_000 })).textContent).toContain('Titre du collègue');
    expect(champ('title').value).toBe('Mon titre');
    enregistrer();
    await waitFor(() => expect(envois).toHaveLength(1), { timeout: 20_000 });
    expect(envois[0]!.immo!.title).toBe('Mon titre');
  });
});

/** Banc d'essai du composant : fiche `id`, version enregistrée `v`. */
let kept: ReturnType<typeof useKeptForm>;
function Banc({ id = 'a', v, names }: { id?: string; v: object; names?: Record<string, Record<string, string>> }) {
  const [form] = Form.useForm();
  const k = useKeptForm(form, id, v);
  // eslint-disable-next-line react-hooks/globals -- poignée du test
  kept = k;
  return (
    <Form form={form}>
      {k.notice(names)}
      <Form.Item name="titre" label="Titre"><Input /></Form.Item>
      <Form.Item name="ville" label="Ville"><Input /></Form.Item>
      <Form.Item name="debut" label="Début"><Input /></Form.Item>
    </Form>
  );
}
const val = (id: string) => document.querySelector<HTMLInputElement>(`input#${id}`)!.value;
const saisir = (id: string, v: string) => fireEvent.change(document.querySelector(`input#${id}`)!, { target: { value: v } });
const avis = () => screen.queryByTestId('saisie-gardee')?.textContent ?? null;

describe('réponse tardive d’une action qui remplace la saisie (E8)', () => {
  it.each(['aboutie', 'refusée'])('action de la fiche A %s alors que B est affichée : la saisie de B reste', async (issue) => {
    const { rerender } = render(<Banc id="a" v={{ titre: 'A' }} />);
    const d = differe();
    const fini = kept.replacing(() => d.p).catch(() => undefined);
    rerender(<Banc id="b" v={{ titre: 'B' }} />);
    saisir('titre', 'saisie de B');
    await act(async () => {
      if (issue === 'aboutie') d.ok();
      else d.ko(new Error('panne'));
      await fini;
    });
    expect(val('titre')).toBe('saisie de B');
  });
});

describe('texte d’origine rétabli sur une partie de la fiche (E13)', () => {
  it('seule cette partie est reprise, le reste de la saisie est gardé', async () => {
    render(<Banc v={{ titre: 'A', ville: 'Fès' }} />);
    saisir('titre', 'MOI');
    saisir('ville', 'Rabat');
    await act(() => kept.replacing(async () => undefined, ['ville']));
    expect([val('titre'), val('ville')]).toEqual(['MOI', 'Fès']);
  });
});

describe('avis toujours vrai (E9)', () => {
  it('la valeur enregistrée devient celle que j’ai tapée : l’avis disparaît', async () => {
    const { rerender } = render(<Banc v={{ titre: 'A' }} />);
    saisir('titre', 'MOI');
    rerender(<Banc v={{ titre: 'COL' }} />);
    expect(avis()).toContain('COL');
    rerender(<Banc v={{ titre: 'MOI' }} />);
    expect(avis()).toBeNull();
    expect(val('titre')).toBe('MOI');
  });
  it('la valeur enregistrée change encore : l’avis et le bouton suivent', async () => {
    const { rerender } = render(<Banc v={{ titre: 'A' }} />);
    saisir('titre', 'MOI');
    rerender(<Banc v={{ titre: 'COL' }} />);
    rerender(<Banc v={{ titre: 'COL2' }} />);
    expect(avis()).toContain('COL2');
    fireEvent.click(screen.getByText('Prendre la version enregistrée'));
    expect(val('titre')).toBe('COL2');
  });
  it('valeur du collègue recopiée à la main, puis changée : plus d’avis périmé', async () => {
    const { rerender } = render(<Banc v={{ titre: 'A' }} />);
    saisir('titre', 'MOI');
    rerender(<Banc v={{ titre: 'COL' }} />);
    saisir('titre', 'COL');
    rerender(<Banc v={{ titre: 'COL2' }} />);
    expect(avis()).toBeNull();
    expect(val('titre')).toBe('COL2');
  });
});

describe('relecture pendant l’envoi (E10)', () => {
  it.each([
    ['l’envoi a réécrit l’ancienne ville', 'Fès'],
    ['l’envoi ne portait que le titre', 'Rabat'],
  ])('ville non touchée, changée par un collègue pendant l’envoi ; %s', async (_n, finale) => {
    const { rerender } = render(<Banc v={{ titre: 'A', ville: 'Fès' }} />);
    saisir('titre', 'MOI');
    const d = differe();
    const envoi = kept.save(d.p);
    rerender(<Banc v={{ titre: 'A', ville: 'Rabat' }} />);
    expect(val('ville')).toBe('Rabat');
    await act(async () => {
      d.ok();
      await envoi;
    });
    rerender(<Banc v={{ titre: 'MOI', ville: finale }} />);
    expect([val('titre'), val('ville'), avis()]).toEqual(['MOI', finale, null]);
  });
  it('texte tapé pendant l’envoi : gardé', async () => {
    const { rerender } = render(<Banc v={{ titre: 'A', ville: 'Fès' }} />);
    saisir('titre', 'MOI');
    const d = differe();
    const envoi = kept.save(d.p);
    saisir('titre', 'MOI et la suite');
    await act(async () => {
      d.ok();
      await envoi;
    });
    rerender(<Banc v={{ titre: 'MOI', ville: 'Fès' }} />);
    expect([val('titre'), avis()]).toEqual(['MOI et la suite', null]);
  });
});

describe('avis de conflit d’une saisie mise de côté (E14)', () => {
  const conflit = () => {
    const vue = render(<Banc id="a" v={{ titre: 'A' }} />);
    saisir('titre', 'MOI');
    vue.rerender(<Banc id="a" v={{ titre: 'COL' }} />);
    expect(avis()).toContain('COL');
    vue.rerender(<Banc id="b" v={{ titre: 'B' }} />);
    expect(avis()).toBeNull();
    return vue;
  };
  it('retour sur la fiche : la saisie et l’avis reviennent', () => {
    conflit().rerender(<Banc id="a" v={{ titre: 'COL' }} />);
    expect(val('titre')).toBe('MOI');
    expect(avis()).toContain('COL');
  });
  it('plusieurs allers-retours : l’avis revient à chaque fois', () => {
    const { rerender } = conflit();
    for (let i = 0; i < 2; i++) {
      rerender(<Banc id="a" v={{ titre: 'COL' }} />);
      expect(avis()).toContain('COL');
      rerender(<Banc id="b" v={{ titre: 'B' }} />);
      expect(avis()).toBeNull();
    }
  });
  it('la version enregistrée a encore changé : l’avis dit la dernière', () => {
    conflit().rerender(<Banc id="a" v={{ titre: 'COL2' }} />);
    expect(avis()).toContain('COL2');
  });
  it('la version enregistrée est devenue la mienne : plus d’avis', () => {
    conflit().rerender(<Banc id="a" v={{ titre: 'MOI' }} />);
    expect(avis()).toBeNull();
  });
});

describe('valeurs lisibles dans l’avis (E13)', () => {
  it('libellé d’un code, date au format français', async () => {
    const names = { ville: { fes: 'Fès', rabat: 'Rabat-Salé' } };
    const { rerender } = render(<Banc names={names} v={{ ville: 'fes', debut: '2027-01-02' }} />);
    saisir('ville', 'x');
    saisir('debut', 'y');
    rerender(<Banc names={names} v={{ ville: 'rabat', debut: '2027-12-05' }} />);
    expect(avis()).toContain('version enregistrée : Rabat-Salé');
    expect(avis()).toContain('version enregistrée : 05/12/2027');
  });
});
