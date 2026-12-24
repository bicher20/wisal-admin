'use client';

import { App } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { ApiError, api, resetCsrf } from './api';
import { hardRedirect } from './navigation';
import { canAny, permissionsOf } from './permissions';

export type Me = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  kind: 'customer' | 'staff';
  accountType: string;
  mfaEnabled: boolean;
  /** Droits effectifs (`can_*`) d'un compte de l'équipe : menu et écrans de l'admin (admin-02). */
  staffPermissions?: string[];
};

/** Compte connecté, partagé par les onglets : chacun sait ainsi que la session a été fermée ou qu'un autre compte l'a prise. */
export const SESSION_ACCOUNT_KEY = 'wisal-admin.session.compte';
/** Dernier compte connecté sur ce poste, gardé après la fin de session : ses brouillons ne sont pas pour le suivant. */
const LAST_ACCOUNT_KEY = 'wisal-admin.dernier-compte';
/** Brouillons gardés sur ce poste (épingles non enregistrées, location-picker). */
export const LOCAL_DRAFT_PREFIX = 'wisal-admin:epingle:';

function clearLocalDrafts() {
  for (const k of Object.keys(localStorage)) if (k.startsWith(LOCAL_DRAFT_PREFIX)) localStorage.removeItem(k);
}
export function rememberAccount(id: string | null) {
  try {
    if (id === null) return localStorage.removeItem(SESSION_ACCOUNT_KEY);
    if (localStorage.getItem(LAST_ACCOUNT_KEY) !== id) {
      // Premier passage de cette version : le propriétaire des brouillons est inconnu, ils sont gardés
      if (localStorage.getItem(LAST_ACCOUNT_KEY)) clearLocalDrafts();
      localStorage.setItem(LAST_ACCOUNT_KEY, id);
    }
    if (localStorage.getItem(SESSION_ACCOUNT_KEY) !== id) localStorage.setItem(SESSION_ACCOUNT_KEY, id);
  } catch {
    // stockage indisponible (navigation privée stricte) : les autres onglets ne sont pas prévenus
  }
}

let onLeave: ((url: string) => void) | null = null;
/** Écran à vider avant de quitter la page (SessionGuard). */
export function setLeaveHandler(fn: ((url: string) => void) | null) {
  onLeave = fn;
}
/** Quitte la page en la vidant d'abord : rien du compte ne reste visible pendant le chargement de la suivante. */
export const leavePage = (url: string) => (onLeave ?? hardRedirect)(url);
/** Page affichée, à retrouver après rechargement ou connexion (« https://admin//hote » compris : ramené à l'accueil). */
export const currentUrl = () => safeNext(window.location.pathname + window.location.search);

/** Utilisateur connecté ; null si personne (les cookies httpOnly sont lus par l'API seulement). */
export function useMe() {
  return useQuery({
    queryKey: ['me'],
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      try {
        const me = await api<Me>('/api/auth/me');
        rememberAccount(me.id);
        return me;
      } catch (e) {
        // Seul un 401 veut dire « personne » : une panne ou un refus n'efface pas l'écran (G1, G4)
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
  });
}

/** `can('can_moderate')` : droit de la personne connectée, pour n'afficher que ce que l'API lui accordera. */
export function useCan() {
  const { data: me } = useMe();
  const perms = permissionsOf(me);
  return (...any: string[]) => canAny(perms, any);
}

export function useLogout() {
  const { message } = App.useApp();
  return async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch (e) {
      // 401 : la session était déjà finie. Sinon elle reste ouverte sur ce poste : le dire, ne pas afficher la connexion
      if (!(e instanceof ApiError && e.status === 401)) {
        void message.error('Déconnexion impossible : votre session est toujours ouverte sur ce poste. Réessayez.', 8);
        return;
      }
    }
    resetCsrf();
    rememberAccount(null);
    try {
      clearLocalDrafts();
    } catch {
      // stockage indisponible : rien n'y était gardé
    }
    leavePage('/connexion');
  };
}

/**
 * Adresse venue de l'URL (retour après connexion, page courante) : chemin de l'admin seulement. Elle est jugée une fois résolue
 * (« /.//hote » devient « //hote », une autre machine) et sous toutes ses formes décodées, comme le ferait un routeur.
 */
export function safeNext(v: string | null | undefined, fallback = '/'): string {
  if (!v || !v.startsWith('/')) return fallback;
  const base = 'https://wisal.invalid';
  const inside = (path: string) => {
    // Barre inverse, tabulation, retour à la ligne : lus comme « / » ou ignorés par les navigateurs
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u001f\u007f\\]/.test(path)) return false;
    const u = new URL(path, base);
    return u.origin === base && !u.pathname.startsWith('//');
  };
  try {
    if (!inside(v)) return fallback;
    let path = v.split(/[?#]/)[0]!;
    // Encodé une ou plusieurs fois (« %2F », « %252F ») ; un « % » isolé fait échouer le décodage, donc refuser
    for (let decoded = decodeURIComponent(path); decoded !== path; decoded = decodeURIComponent(path)) {
      if (!inside(decoded)) return fallback;
      path = decoded;
    }
  } catch {
    return fallback;
  }
  return v;
}
