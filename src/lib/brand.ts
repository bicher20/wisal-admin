/**
 * Couleurs de la charte Wisal pour l'admin (refonte visuelle du 20/12/2026, mêmes valeurs que les jetons du site
 * `wisal-front/src/app/globals.css`) : définies une seule fois, utilisées par le thème antd et les rares styles en ligne.
 * Fond blanc (choix de Marouane du 20/12/2026, au lieu du crème de la maquette).
 */
export const BRAND = {
  navy: '#02315f', // titres
  teal: '#06a8a2', // accents décoratifs (jamais pour du texte)
  accent: '#067c77', // boutons, liens, sélection (blanc dessus 5,05:1)
  accentHover: '#05635f',
  accentSoft: '#e6f6f5',
  ink: '#1f2a37',
  muted: '#4b5563',
  hint: '#667085', // exemples dans les champs, fil d'Ariane (4,6:1 sur le fond des champs)
  page: '#ffffff', // fond de page
  alt: '#f6f8fb', // zones alternées, en-têtes de tableau
  field: '#f5f7fa', // fond des champs
  border: '#eef1f5',
  fieldBorder: '#e3e8ef',
  danger: '#b42318',
  // Statistiques (graphiques) : période comparée en gris de contexte (jamais une série catégorielle), états des
  // Core Web Vitals (toujours accompagnés d'une icône et d'un libellé)
  chartPrevious: '#94a3b8',
  chartGrid: '#eef1f5',
  good: '#067647',
  warning: '#b54708',
  white: '#ffffff',
} as const;
