'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import maplibregl, { type StyleSpecification } from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import type { LatLng } from '../geo/types';
import { circlePolygon } from './clusters';
import { resolveStyle, styleUrl } from './style';
import type { Bounds, MapAdapter, MapView, MarkerHandle, MarkerOptions } from './types';
import { BRAND } from '@/lib/brand';

let protocolAdded = false;
const styleCache = new Map<string, Promise<StyleSpecification>>();

function loadStyle(base: string, style?: string): Promise<StyleSpecification> {
  const url = styleUrl(base, style);
  let p = styleCache.get(url);
  if (!p) {
    p = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`style ${r.status}`);
      return resolveStyle((await r.json()) as StyleSpecification & Record<string, unknown>, base);
    });
    p.catch(() => styleCache.delete(url));
    styleCache.set(url, p);
  }
  return p;
}

const CIRCLE_SOURCE = 'wisal-zone';

/**
 * Carte hébergée par Wisal : MapLibre GL + fichier PMTiles lu par requêtes Range sur le serveur de tuiles.
 * Données © OpenStreetMap (attribution affichée par le contrôle d'attribution).
 */
export async function createMapLibreAdapter(container: HTMLElement, opts: { tilesBase: string; style?: string | undefined; center: LatLng; zoom: number; attribution: string; label: string }): Promise<MapAdapter> {
  if (!protocolAdded) {
    maplibregl.addProtocol('pmtiles', new Protocol().tile);
    protocolAdded = true;
  }
  const style = await loadStyle(opts.tilesBase, opts.style);
  const map = new maplibregl.Map({
    container,
    style,
    center: [opts.center.lng, opts.center.lat],
    zoom: opts.zoom,
    attributionControl: false,
    cooperativeGestures: false,
    dragRotate: false,
    pitchWithRotate: false,
    maxBounds: [[-20, 19], [2, 37.5]],
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: opts.attribution }), 'bottom-right');
  map.getCanvas().setAttribute('aria-label', opts.label);
  map.getCanvas().setAttribute('role', 'application');
  await new Promise<void>((resolve) => (map.loaded() ? resolve() : map.once('load', () => resolve())));

  let circle: { center: LatLng; radius: number } | null = null;
  const drawCircle = () => {
    const data: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: circle ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circlePolygon(circle.center, circle.radius)] } }] : [],
    };
    const src = map.getSource(CIRCLE_SOURCE) as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(data);
      return;
    }
    map.addSource(CIRCLE_SOURCE, { type: 'geojson', data });
    map.addLayer({ id: `${CIRCLE_SOURCE}-fill`, type: 'fill', source: CIRCLE_SOURCE, paint: { 'fill-color': BRAND.accent, 'fill-opacity': 0.14 } });
    map.addLayer({ id: `${CIRCLE_SOURCE}-line`, type: 'line', source: CIRCLE_SOURCE, paint: { 'line-color': BRAND.accent, 'line-width': 2, 'line-opacity': 0.7 } });
  };

  const view = (): MapView => {
    const b = map.getBounds();
    const c = map.getCenter();
    return { center: { lat: c.lat, lng: c.lng }, zoom: map.getZoom(), bounds: { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() } };
  };

  return {
    kind: 'selfhosted',
    setView: (c, zoom) => map.easeTo({ center: [c.lng, c.lat], zoom, duration: 400 }),
    fitBounds: (b: Bounds, o = {}) => {
      if (b.west === b.east && b.south === b.north) map.jumpTo({ center: [b.west, b.south], zoom: Math.min(o.maxZoom ?? 14, 14) });
      else map.fitBounds([[b.west, b.south], [b.east, b.north]], { padding: o.padding ?? 40, maxZoom: o.maxZoom ?? 15, duration: 0 });
    },
    getView: view,
    onViewChange(cb) {
      const h = () => cb(view());
      map.on('moveend', h);
      return () => map.off('moveend', h);
    },
    onClick(cb) {
      const h = (e: maplibregl.MapMouseEvent) => cb({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      map.on('click', h);
      return () => map.off('click', h);
    },
    addMarker(p: LatLng, el: HTMLElement, o: MarkerOptions = {}): MarkerHandle {
      const m = new maplibregl.Marker({ element: el, anchor: o.anchor ?? 'center', draggable: !!o.draggable }).setLngLat([p.lng, p.lat]).addTo(map);
      if (o.zIndex !== undefined) el.style.zIndex = String(o.zIndex);
      if (o.onDragEnd) {
        const cb = o.onDragEnd;
        m.on('dragend', () => {
          const ll = m.getLngLat();
          cb({ lat: ll.lat, lng: ll.lng });
        });
      }
      return {
        setPosition: (q) => m.setLngLat([q.lng, q.lat]),
        setZIndex: (z) => {
          el.style.zIndex = String(z);
        },
        remove: () => m.remove(),
      };
    },
    setCircle(center, radiusM) {
      circle = center ? { center, radius: radiusM } : null;
      drawCircle();
    },
    destroy: () => map.remove(),
  };
}
