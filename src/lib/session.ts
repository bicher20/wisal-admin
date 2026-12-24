'use client';

import { App } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { ApiError, api, resetCsrf } from './api';
import { hardRedirect } from './navigation';
import { canAny, permissionsOf } from './permissions';
import { clearDrafts, setDraftAccount } from './form-drafts';
import { acceptsKeys } from './session-refresh';
import { safeNext } from './session-url';

export { safeNext };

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

/** Valeur partagée quand la session a expiré : les autres onglets gardent alors leur saisie, contrairement à une déconnexion voulue. */
export const SESSION_EXPIRED = 'finie';

function clearLocalDrafts() {
  for (const k of Object.keys(localStorage)) if (k.startsWith(LOCAL_DRAFT_PREFIX)) localStorage.removeItem(k);
}
export function rememberAccount(id: string) {
  setDraftAccount(id);
  try {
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
/** Plus personne de connecté : session `expirée` (les saisies restent pour la même personne) ou déconnexion voulue (tout est effacé). */
export function forgetAccount(expired: boolean) {
  if (!expired) clearDrafts();
  try {
    if (expired) return localStorage.setItem(SESSION_ACCOUNT_KEY, SESSION_EXPIRED);
    localStorage.removeItem(SESSION_ACCOUNT_KEY);
    clearLocalDrafts();
  } catch {
    // stockage indisponible : rien n'y était gardé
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

/** Connexion affichée après une déconnexion que le serveur n'a pas pu finir. */
export const LEFT_HERE = 'deconnexion=poste';

export function useLogout() {
  const { message } = App.useApp();
  return async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch (e) {
      const refused = e instanceof ApiError ? e : null;
      // Base coupée : l'API efface les cookies puis répond 503. Plus personne n'est connecté ici, mais la session vit encore sur le
      // serveur. L'API d'avant répondait 503 sans les effacer : elle se reconnaît à la clé d'envoi, arrivée dans la même version
      const left = refused?.status === 503 && refused.code === 'SERVICE_UNAVAILABLE' && acceptsKeys();
      if (left) {
        resetCsrf();
        forgetAccount(false);
        leavePage(`/connexion?${LEFT_HERE}`);
        return;
      }
      // 401 : la session était déjà finie. Sinon elle reste ouverte sur ce poste : le dire, ne pas afficher la connexion
      if (refused?.status !== 401) {
        void message.error('Déconnexion impossible : votre session est toujours ouverte sur ce poste. Réessayez.', 8);
        return;
      }
    }
    resetCsrf();
    forgetAccount(false);
    leavePage('/connexion');
  };
}
