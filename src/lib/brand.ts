/**
 * Couleurs de la charte Wisal pour l'admin (refonte visuelle du 20/12/2026, mêmes valeurs que les jetons du site
 * `wisal-front/src/app/globals.css`) : définies une seule fois, utilisées par le thème antd et les rares styles en ligne.
 */
export const BRAND = {
  navy: '#02315f', // titres
  teal: '#06a8a2', // accents décoratifs (jamais pour du texte)
  accent: '#067c77', // boutons, liens, sélection (blanc dessus 5,05:1)
  accentHover: '#05635f',
  accentSoft: '#e6f6f5',
  ink: '#1f2a37',
  muted: '#4b5563',
  cream: '#fbf8f4', // fond de page
  field: '#f7f5f2', // fond des champs
  border: '#ede7df',
  fieldBorder: '#e8e1d7',
  danger: '#b42318',
  white: '#ffffff',
} as const;
