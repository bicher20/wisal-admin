import { describe, expect, it } from 'vitest';
import { cleanBlocks } from '@/components/cms/block-editor';
import { publicPath } from '@/components/cms/types';
import { leadContact, slaState } from '@/components/crm/lead-contact';
import { safeNext } from '@/lib/session';
import { pageQuery, pageResult } from '@/lib/table';

describe('leadContact', () => {
  it('distingue compte inscrit et visiteur sans compte', () => {
    expect(leadContact({ requester: { id: 'u1', firstName: 'Sara', lastName: 'Idrissi', email: 's@x.ma', phone: '+212600000000' }, guest: { name: null, email: null, phone: null } })).toEqual({ name: 'Sara Idrissi', email: 's@x.ma', phone: '+212600000000', guest: false });
    expect(leadContact({ requester: { id: null, firstName: null, lastName: null, email: null, phone: null }, guest: { name: 'Nadia', email: 'n@x.ma', phone: '+212655' } })).toMatchObject({ name: 'Nadia', guest: true });
  });
  it('visiteur à l’adresse d’un compte : ses coordonnées saisies, et le compte à part (E1)', () => {
    expect(leadContact({ requester: { id: 'u1', firstName: 'Sara', lastName: 'Idrissi', email: 's@x.ma', phone: '+212600000000' }, guest: { name: 'Nadia', email: 's@x.ma', phone: '+212655' } })).toEqual({ name: 'Nadia', email: 's@x.ma', phone: '+212655', guest: true, account: { id: 'u1', name: 'Sara Idrissi' } });
  });
});

describe('slaState', () => {
  const past = new Date(Date.now() - 60_000).toISOString();
  const future = new Date(Date.now() + 60_000).toISOString();
  it('en retard seulement sans premier contact ni clôture', () => {
    expect(slaState({ slaDueAt: past, firstContactAt: null, closedAt: null })).toBe('late');
    expect(slaState({ slaDueAt: future, firstContactAt: null, closedAt: null })).toBe('ok');
    expect(slaState({ slaDueAt: past, firstContactAt: past, closedAt: null })).toBe('done');
  });
});

describe('pagination sans total', () => {
  it('annonce une page suivante tant que la page est pleine', () => {
    expect(pageQuery({ current: 3, pageSize: 20 })).toMatchObject({ limit: 20, offset: 40 });
    expect(pageResult(new Array(20).fill(0), 1, 20).total).toBe(21);
    expect(pageResult(new Array(5).fill(0), 2, 20).total).toBe(25);
  });
});

describe('cleanBlocks', () => {
  it('retire les champs facultatifs vides et rogne les textes', () => {
    expect(cleanBlocks([{ type: 'hero', title: '  Bienvenue ', ctaHref: '', image: null, withSearch: false }])).toEqual([{ type: 'hero', title: 'Bienvenue', withSearch: false }]);
    expect(cleanBlocks([{ type: 'stats', items: [{ value: '120', label: 'Cabinets', source: '' }] }])).toEqual([{ type: 'stats', items: [{ value: '120', label: 'Cabinets' }] }]);
  });
});

describe('safeNext / publicPath', () => {
  it('n’accepte que des chemins internes', () => {
    expect(safeNext('/crm')).toBe('/crm');
    expect(safeNext('//evil.com')).toBe('/');
    expect(safeNext('https://evil.com')).toBe('/');
    expect(safeNext('/\\evil')).toBe('/');
  });
  it('refuse les contournements par tabulation ou retour à la ligne (audit sécurité)', () => {
    for (const v of ['/\t/evil.com', '/\n/evil.com', '/\r/evil.com', '/a\\b']) expect(safeNext(v)).toBe('/');
    expect(safeNext('/crm/leads?etape=nouveau')).toBe('/crm/leads?etape=nouveau');
  });
  it('refuse ce qui sort de l’admin une fois résolu ou décodé, partout où cela se cache (G2)', () => {
    for (const v of ['/.//evil.test', '/x/..//evil.test', '/%2e//evil.test', '/%2F%2Fevil.test', '/%252F%252Fevil.test', '/%5Cevil.test', '/%5c%5cevil.test', '/%09/evil.test', '/%0d%0a/evil.test', '/a/%2e%2e//evil.test', '/%', 'javascript:alert(1)', 'crm', '///evil.test', '/\u0000/evil.test'])
      expect(safeNext(v), v).toBe('/');
  });
  it('garde une adresse interne ordinaire, paramètres compris (G2)', () => {
    for (const v of ['/', '/crm/12?onglet=notes', '/credits?user=1&nom=L%C3%A9a%20K&email=a%2Bb%40c.ma', '/cms/pages/12#blocs', '/recherche?q=a%5Cb%2F%2Fc', '/statistiques?suite=//x']) expect(safeNext(v), v).toBe(v);
  });
  it('construit l’adresse publique selon le type', () => {
    expect(publicPath({ type: 'article', slug: 'bien-choisir' })).toBe('/media/bien-choisir');
    expect(publicPath({ type: 'legal', slug: 'conditions' })).toBe('/conditions');
  });
});

describe('rubriques des leads', () => {
  it('ajoute « Compte » (demandes de crédits) sans l’ajouter aux rubriques publiques', async () => {
    const { LEAD_RUBRICS, RUBRICS } = await import('@/lib/labels');
    expect(LEAD_RUBRICS.account).toBe('Compte');
    expect(RUBRICS.account).toBeUndefined();
    expect(LEAD_RUBRICS.career).toBe(RUBRICS.career);
  });
});
