/**
 * Droits effectifs de l'équipe (relations OpenFGA `can_*` sur la plateforme), renvoyés par GET /api/auth/me dans
 * `staffPermissions` (comptes de l'équipe seulement). Ils ne servent qu'à l'affichage (menu, écran « Accès refusé ») :
 * l'API refuse de toute façon ce qui n'est pas permis. Absents (API plus ancienne) : rien n'est masqué.
 */
export function permissionsOf(me: { staffPermissions?: string[] } | null | undefined): Set<string> | undefined {
  return me?.staffPermissions ? new Set(me.staffPermissions) : undefined;
}

/**
 * Droit nécessaire pour chaque section (préfixe d'URL → relations, l'une suffit). Établi à partir des contrôles de
 * l'API sur les écrans (vérification VERIF-ADMIN du 19/12, matrice des 6 rôles). Sans entrée : toute l'équipe.
 */
export const SECTION_PERMISSIONS: [prefix: string, any: string[]][] = [
  ['/crm', ['can_manage_leads']],
  ['/statistiques', ['can_view_stats']],
  ['/moderation/a-la-une', ['can_manage_promotions']],
  ['/moderation/a-attribuer', ['can_manage_content']],
  ['/moderation', ['can_moderate']],
  ['/verifications', ['can_moderate']],
  // tech-01 (CORRECTIFS-A) : annonces, cessions, emploi et fiches pros = modération ; formations Wisal = rédaction aussi
  ['/immo', ['can_manage_content']],
  // A10-4 : sections à plusieurs droits (l'un suffit pour entrer) ; chaque onglet demande ensuite le sien (allowedTabs)
  ['/transfer', ['can_manage_content', 'can_manage_leads']],
  ['/career', ['can_manage_content', 'can_edit_content', 'can_supervise_career']],
  ['/academy', ['can_manage_content', 'can_manage_wisal_content']],
  // Vérification des reventes : la modération lit les produits des praticiens seulement (lot B5, A10-4)
  ['/equip/produits', ['can_manage_catalog', 'can_moderate']],
  ['/equip', ['can_manage_catalog']],
  ['/media', ['can_edit_content']],
  ['/lab', ['can_moderate', 'can_supervise_lab']],
  ['/design-build', ['can_manage_leads', 'can_moderate', 'can_edit_content']],
  // Audit du 22/12 : mêmes contrôles que l'API (credits.routes.ts : can_manage_leads ; geo.routes.ts : can_edit_content)
  ['/credits', ['can_manage_leads']],
  ['/quartiers', ['can_edit_content']],
  ['/supply/commandes', ['can_manage_orders']],
  ['/supply/devis', ['can_manage_orders']],
  ['/supply/reglages', ['can_manage_settings']],
  ['/supply', ['can_manage_catalog']],
  ['/paiements', ['can_manage_orders', 'can_manage_payments']],
  ['/cms/categories', ['can_manage_taxonomy']],
  ['/cms/tags', ['can_manage_tags']],
  ['/cms', ['can_edit_content']],
  ['/publicites', ['can_edit_content']],
  ['/utilisateurs', ['can_manage_accounts', 'can_manage_users']],
  ['/equipe', ['can_manage_users']],
  ['/emails', ['can_manage_notifications', 'can_manage_settings']],
  ['/corbeille', ['can_manage_content', 'can_manage_wisal_content', 'can_purge_content']],
  ['/audit', ['can_view_audit', 'can_manage_users']],
  ['/parametres', ['can_manage_settings']],
  ['/donnees-exemple', ['can_manage_users']],
];

/** Fiche d'une demande (et son lien dans les notifications) : ouverte aussi au membre à qui elle est confiée ; l'API refuse les autres. */
const LEAD_PAGE = /^\/crm\/(leads\/)?[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Relations exigées par une URL (préfixe le plus long), ou null si la section est ouverte à toute l'équipe. */
export function requiredFor(pathname: string): string[] | null {
  if (LEAD_PAGE.test(pathname)) return null;
  let best: [string, string[]] | null = null;
  for (const [prefix, rels] of SECTION_PERMISSIONS) {
    if ((pathname === prefix || pathname.startsWith(prefix + '/')) && (!best || prefix.length > best[0].length)) best = [prefix, rels];
  }
  return best?.[1] ?? null;
}

/** Vrai si l'URL est permise (droits inconnus : tout est affiché, l'API tranche). */
export function canOpen(pathname: string, perms: Set<string> | undefined): boolean {
  if (!perms) return true;
  const need = requiredFor(pathname);
  return !need || canAny(perms, need);
}

/** Vrai si l'un des droits est accordé (droits inconnus : tout est affiché, l'API tranche). */
export function canAny(perms: Set<string> | undefined, any: string[]): boolean {
  return !perms || any.some((r) => perms.has(r));
}

/** Onglets d'un écran que la personne peut vraiment utiliser : `droits` = relations exigées par l'API, l'une suffit ; sans `droits` : tous. */
export function allowedTabs<T extends { key: string; droits?: string[] }>(tabs: T[], can: (...any: string[]) => boolean): Omit<T, 'droits'>[] {
  return tabs
    .filter((t) => !t.droits || can(...t.droits))
    .map((t) => {
      const tab = { ...t };
      delete tab.droits;
      return tab;
    });
}

type MenuRoute = { path?: string; key?: string; name?: string; routes?: MenuRoute[]; [k: string]: unknown };

/** Menu réduit aux sections permises ; un groupe sans entrée permise disparaît. */
export function filterMenu<T extends MenuRoute>(routes: T[], perms: Set<string> | undefined): T[] {
  if (!perms) return routes;
  return routes.flatMap((r) => {
    if (r.routes?.length) {
      const children = filterMenu(r.routes, perms);
      return children.length ? [{ ...r, routes: children }] : [];
    }
    return !r.path || canOpen(r.path, perms) ? [r] : [];
  });
}
