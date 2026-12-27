type MenuLinkRaw = { rubric?: string; label?: string; href?: string; title?: string; description?: string; children?: MenuLinkRaw[] };
type MenuKey = 'header' | 'header_more' | 'header_actions' | 'footer';

const R = (rubric: string): MenuLinkRaw => ({ rubric });
const ALL = ['immo', 'transfer', 'finance', 'equip', 'career', 'academy', 'design', 'build', 'supply', 'campus', 'lab', 'media'];

/** Menus d'origine du site (wisal-front, src/lib/content/menus.ts) : point de départ d'un menu jamais publié. À garder identiques. */
export const DEFAULT_MENUS: Record<MenuKey, MenuLinkRaw[]> = {
  header: [
    { label: 'Mon projet de cabinet', href: '/mon-projet', description: 'Les étapes de votre installation, au même endroit' },
    { label: 'M’installer', children: [R('immo'), { label: 'Annonces par ville', href: '/villes', description: 'Locaux, cessions et emplois près de chez vous' }] },
    { label: 'Reprendre ou céder', children: [R('transfer'), { label: 'Estimer mon cabinet', href: '/transfer/estimation', description: 'Une fourchette de valeur, à titre indicatif' }] },
    { label: 'Financer', children: [R('finance'), { label: 'Déposer un dossier', href: '/finance/demande', description: 'Votre projet et vos pièces, en ligne' }] },
    { label: 'Aménager', children: [R('design'), R('build')] },
    { label: 'Équiper', children: [R('equip'), R('supply'), R('lab')] },
    { label: 'Recruter ou postuler', children: [R('career'), { label: 'Espace candidats', href: '/candidats', description: 'Votre profil, votre CV et vos candidatures' }] },
    { label: 'Me former', children: [R('academy'), R('campus'), R('media')] },
    { label: 'Tarifs', href: '/tarifs', description: 'Ce qui est gratuit, ce qui est payant' },
  ],
  header_more: ALL.map(R),
  header_actions: [
    { label: 'Espace candidats', href: '/candidats' },
    { label: 'Publier une annonce', href: '/publier' },
  ],
  footer: [
    { label: 'Rubriques', children: ALL.map(R) },
    {
      label: 'Ressources',
      children: [
        { label: 'Mon projet de cabinet', href: '/mon-projet' },
        { label: 'Guides', href: '/media/guides' },
        { label: 'Actualités Wisal', href: '/media' },
        { label: 'Annonces par ville', href: '/villes' },
        { label: 'Espace candidats', href: '/candidats' },
        { label: 'Nos badges', href: '/badges-de-confiance' },
      ],
    },
    {
      label: 'Wisal',
      children: [
        { label: 'Qui sommes-nous', href: '/qui-sommes-nous' },
        { label: 'Tarifs', href: '/tarifs' },
        { label: 'Mentions légales', href: '/mentions-legales' },
        { label: 'Confidentialité', href: '/confidentialite' },
        { label: 'Conditions d’utilisation', href: '/conditions' },
        { label: 'Cookies', href: '/cookies' },
        { label: 'Conditions de vente', href: '/cgv' },
      ],
    },
  ],
};
