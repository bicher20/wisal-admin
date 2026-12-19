import type { LatLng } from '../geo/types';

export type MapKind = 'google' | 'selfhosted';

/** Configuration publique renvoyée par GET /api/geo/provider (aucun secret). */
export type ProviderConfig = {
  map: MapKind;
  geocoder: 'google' | 'photon' | 'none';
  google: { browserKey: string | null; mapId: string | null } | null;
  selfhosted: { tilesUrl: string | null; attribution: string };
  month: string;
};

export type Bounds = { west: number; south: number; east: number; north: number };
export type MapView = { center: LatLng; zoom: number; bounds: Bounds };

export interface MarkerHandle {
  setPosition(p: LatLng): void;
  setZIndex(z: number): void;
  remove(): void;
}

export type MarkerOptions = {
  anchor?: 'center' | 'bottom';
  zIndex?: number;
  draggable?: boolean;
  onDragEnd?: (p: LatLng) => void;
};

/**
 * Contrat commun aux deux cartes (Google Maps et carte hébergée MapLibre/PMTiles).
 * Les composants de carte du site ne connaissent que ce contrat : la bascule est invisible pour eux.
 */
export interface MapAdapter {
  readonly kind: MapKind;
  setView(center: LatLng, zoom: number): void;
  fitBounds(b: Bounds, opts?: { padding?: number; maxZoom?: number }): void;
  getView(): MapView;
  /** Fin d'un déplacement ou d'un zoom. */
  onViewChange(cb: (v: MapView) => void): () => void;
  onClick(cb: (p: LatLng) => void): () => void;
  /** Marqueur HTML (pastille de prix, groupe, repère). */
  addMarker(p: LatLng, el: HTMLElement, opts?: MarkerOptions): MarkerHandle;
  /** Zone approximative (cercle) ; null pour l'effacer. */
  setCircle(center: LatLng | null, radiusM: number): void;
  destroy(): void;
}

export const MOROCCO_VIEW = { center: { lat: 31.8, lng: -7.1 }, zoom: 5 } as const;
