'use client';

import { App } from 'antd';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, resetCsrf } from './api';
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

/** Utilisateur connecté ; null si personne (les cookies httpOnly sont lus par l'API seulement). */
export function useMe() {
  return useQuery({
    queryKey: ['me'],
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      try {
        return await api<Me>('/api/auth/me');
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null;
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
  const qc = useQueryClient();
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
    qc.clear();
    window.location.assign('/connexion');
  };
}

/** Chemin interne uniquement pour la redirection après connexion. */
export function safeNext(v: string | null | undefined, fallback = '/'): string {
  if (!v || !v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\')) return fallback;
  // Tabulations et retours à la ligne sont ignorés par les navigateurs : « /\t/evil.test » deviendrait « //evil.test »
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(v)) return fallback;
  try {
    const base = 'https://wisal.invalid';
    if (new URL(v, base).origin !== base) return fallback;
  } catch {
    return fallback;
  }
  return v;
}
