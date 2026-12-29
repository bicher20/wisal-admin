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
  /** Réglage « double authentification obligatoire pour l'équipe ». Absent d'une API antérieure : exigée. */
  mfaRequired?: boolean;
  /** Droits effectifs (`can_*`) d'un compte de l'équipe : menu et écrans de l'admin (admin-02). */
  staffPermissions?: string[];
};

/** Double authentification à activer avant d'entrer : absente, et exigée par le réglage (que l'écran ignorait jusqu'au 29/12/2026). */
export const mfaMissing = (me: Pick<Me, 'mfaEnabled' | 'mfaRequired'>) => !me.mfaEnabled && me.mfaRequired !== false;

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

/** Connexion affichée après une déconnexion que le serveur n'a pas pu finir : session d'ici, ou autres appareils, encore ouverts. */
export const LEFT_HERE = 'deconnexion=poste';
export const OTHERS_OPEN = 'deconnexion=autres';

/** Base coupée : l'API l'a dit elle-même (503), ce n'est ni une coupure ni un serveur intermédiaire. */
const databaseDown = (e: unknown) => e instanceof ApiError && e.status === 503 && e.code === 'SERVICE_UNAVAILABLE';

function goToLogin(why?: string) {
  resetCsrf();
  forgetAccount(false);
  leavePage(why ? `/connexion?${why}` : '/connexion');
}

/** Ferme la session de ce poste ; `why` : à dire sur la page de connexion. Faux si elle est toujours ouverte. */
async function signOutHere(why?: string): Promise<boolean> {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch (e) {
    // Base coupée : l'API efface les cookies puis répond 503. Plus personne n'est connecté ici, mais la session vit encore sur le
    // serveur. L'API d'avant répondait 503 sans les effacer : elle se reconnaît à la clé d'envoi, arrivée dans la même version
    if (databaseDown(e) && acceptsKeys()) {
      goToLogin(LEFT_HERE);
      return true;
    }
    // 401 : la session était déjà finie. Sinon elle reste ouverte sur ce poste : ne pas afficher la connexion
    if (!(e instanceof ApiError) || e.status !== 401) return false;
  }
  goToLogin(why);
  return true;
}

const STILL_HERE = 'Déconnexion impossible : votre session est toujours ouverte sur ce poste. Réessayez.';

export function useLogout() {
  const { message } = App.useApp();
  return async () => {
    if (!(await signOutHere())) void message.error(STILL_HERE, 8);
  };
}

/** Ferme toutes les sessions du compte, celle-ci comprise. Rien n'est dit fermé sans la réponse de l'API. */
export function useLogoutAll() {
  const { message } = App.useApp();
  return async () => {
    try {
      await api('/api/auth/logout-all', { method: 'POST' });
    } catch (e) {
      // Base coupée : rien n'est fermé et les cookies restent. Ce poste au moins se ferme, comme par « Se déconnecter »
      if (databaseDown(e)) {
        if (!(await signOutHere(OTHERS_OPEN))) void message.error(STILL_HERE, 8);
        return;
      }
      // Session d'ici déjà finie : rien ne dit que les autres le sont
      if (e instanceof ApiError && e.status === 401) return goToLogin(OTHERS_OPEN);
      void message.error('Pas de réponse sûre du serveur : vos appareils sont peut-être toujours connectés, celui-ci compris. Recommencez dans un instant.', 8);
      return;
    }
    goToLogin();
  };
}
