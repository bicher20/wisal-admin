'use client';

import { useEffect } from 'react';

const ZONES = '.ant-table-content, .ant-table-body, .kanban';
const NAV = '.ant-tabs-nav[role="tablist"]';

/**
 * Corrige pour le clavier et les lecteurs d'écran ce qu'Ant Design rend sans permettre de le régler. Un seul composant, dans le cadre
 * de l'admin, couvre tous les écrans, fenêtres et tiroirs compris.
 * - Contenu plus large que sa place (tableau, pipeline) : la zone de défilement prend le focus et se parcourt aux flèches. Si tout tient,
 *   aucun arrêt n'est ajouté.
 * - Onglets : la liste d'onglets ne contient que des onglets, pas le bouton « … » des onglets cachés.
 */
export function AccessibleDom() {
  useEffect(() => {
    const seen = new Set<Element>();
    const update = (zone: Element) => {
      if (zone.scrollWidth > zone.clientWidth + 1 || zone.scrollHeight > zone.clientHeight + 1) {
        zone.setAttribute('tabindex', '0');
        zone.setAttribute('role', 'group');
        zone.setAttribute('aria-label', 'Contenu à faire défiler');
      } else for (const a of ['tabindex', 'role', 'aria-label']) zone.removeAttribute(a);
    };
    const sizes = new ResizeObserver((entries) => {
      for (const { target } of entries) {
        const zone = target.closest(ZONES);
        if (zone) update(zone);
      }
    });
    const scan = () => {
      for (const zone of seen) if (!zone.isConnected) seen.delete(zone);
      for (const zone of document.querySelectorAll(ZONES)) {
        update(zone);
        if (seen.has(zone)) continue;
        seen.add(zone);
        // La zone (largeur de l'écran) et son contenu (lignes arrivées, colonnes plus larges)
        sizes.observe(zone);
        if (zone.firstElementChild) sizes.observe(zone.firstElementChild);
      }
      for (const nav of document.querySelectorAll(NAV)) {
        const list = nav.querySelector('.ant-tabs-nav-list');
        if (!list) continue;
        for (const a of ['role', 'aria-orientation']) {
          list.setAttribute(a, nav.getAttribute(a) ?? '');
          nav.removeAttribute(a);
        }
      }
    };
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(scan);
    };
    const nodes = new MutationObserver(later);
    nodes.observe(document.body, { childList: true, subtree: true });
    later();
    return () => {
      cancelAnimationFrame(frame);
      nodes.disconnect();
      sizes.disconnect();
    };
  }, []);
  return null;
}
