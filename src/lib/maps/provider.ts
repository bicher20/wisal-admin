'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { env } from '../env';
import type { ProviderConfig } from './types';

/**
 * Couche fournisseur (reprise du site) : l'API décide entre Google et la carte hébergée Wisal (quota gratuit Google,
 * bascule à 80 %). API injoignable → carte hébergée, jamais Google sans l'accord de l'API.
 */
export const OFFLINE_CONFIG: ProviderConfig = {
  map: 'selfhosted',
  geocoder: 'none',
  google: null,
  selfhosted: { tilesUrl: null, attribution: '© OpenStreetMap contributors · Protomaps' },
  month: '',
};

export function useProviderConfig() {
  return useQuery({ queryKey: ['geo', 'provider'], staleTime: 5 * 60_000, retry: false, queryFn: () => api<ProviderConfig>('/api/geo/provider').catch(() => OFFLINE_CONFIG) });
}

export function resolveMapKind(c: ProviderConfig): 'google' | 'selfhosted' {
  return c.map === 'google' && c.google?.browserKey ? 'google' : 'selfhosted';
}

/** Dossier des tuiles : l'adresse configurée peut désigner le fichier `….pmtiles` lui-même, les adresses des styles en partent. */
export function tilesBase(c: ProviderConfig): string | null {
  const url = env.NEXT_PUBLIC_TILES_URL ?? c.selfhosted.tilesUrl ?? null;
  return url?.replace(/\/[^/]*\.pmtiles$/, '') ?? null;
}

/** Compteur du quota gratuit Google « Dynamic Maps » (sans effet sur l'affichage). */
export function reportGoogleMapLoad() {
  api('/api/geo/usage', { body: { sku: 'dynamic_maps' } }).catch(() => undefined);
}
