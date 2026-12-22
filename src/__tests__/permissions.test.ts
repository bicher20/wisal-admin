import { describe, expect, it } from 'vitest';
import { canOpen, filterMenu, permissionsOf, requiredFor } from '@/lib/permissions';

// admin-02 : menu filtré par droits effectifs et écran « Accès refusé »
const MENU = [
  { path: '/', name: 'Tableau de bord' },
  { key: 'crm-groupe', path: '/crm', name: 'CRM', routes: [{ path: '/crm', name: 'Pipeline' }, { path: '/crm/liste', name: 'Toutes' }] },
  { path: '/moderation', name: 'Modération', routes: [{ path: '/moderation/annonces', name: 'Annonces' }, { path: '/moderation/a-la-une', name: 'À la une' }] },
  { path: '/immo', name: 'Immobilier' },
  { path: '/parametres', name: 'Paramètres' },
  { path: '/chat', name: 'Messages' },
];

describe('droits de l’admin', () => {
  it('commercial : CRM, À la une et Messages ; ni Immobilier, ni Paramètres, ni modération des annonces', () => {
    const perms = new Set(['can_access_admin', 'can_manage_leads', 'can_manage_promotions', 'can_manage_orders', 'can_manage_catalog']);
    const menu = filterMenu(MENU, perms);
    expect(menu.map((r) => r.name)).toEqual(['Tableau de bord', 'CRM', 'Modération', 'Messages']);
    expect(menu.find((r) => r.name === 'Modération')?.routes?.map((r) => r.name)).toEqual(['À la une']);
    expect(canOpen('/immo', perms)).toBe(false);
    expect(canOpen('/crm/123', perms)).toBe(true);
    expect(canOpen('/supply/commandes', perms)).toBe(true);
    expect(canOpen('/supply/reglages', perms)).toBe(false);
  });

  it('préfixe le plus long et sections ouvertes à toute l’équipe', () => {
    expect(requiredFor('/moderation/a-la-une')).toEqual(['can_manage_promotions']);
    expect(requiredFor('/moderation/annonces')).toEqual(['can_moderate']);
    expect(requiredFor('/chat')).toBeNull();
    expect(requiredFor('/immobilier-faux')).toBeNull();
  });

  it('crédits et quartiers : mêmes droits que l’API (un rédacteur ne voit plus un écran qui lui serait refusé)', () => {
    const redacteur = new Set(['can_access_admin', 'can_edit_content']);
    const commercial = new Set(['can_access_admin', 'can_manage_leads']);
    expect(canOpen('/credits', redacteur)).toBe(false);
    expect(canOpen('/credits', commercial)).toBe(true);
    expect(canOpen('/quartiers', commercial)).toBe(false);
    expect(canOpen('/quartiers', redacteur)).toBe(true);
  });

  it('droits inconnus (API ancienne ou en panne) : rien n’est caché, l’API tranche', () => {
    expect(filterMenu(MENU, undefined)).toHaveLength(MENU.length);
    expect(canOpen('/parametres', undefined)).toBe(true);
  });

  it('droits lus dans /api/auth/me (staffPermissions)', () => {
    expect(permissionsOf({ staffPermissions: ['can_moderate'] })?.has('can_moderate')).toBe(true);
    expect(permissionsOf({})).toBeUndefined();
    expect(permissionsOf(null)).toBeUndefined();
  });
});
