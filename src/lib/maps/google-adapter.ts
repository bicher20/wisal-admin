'use client';

import { importLibrary, setOptions } from '@googlemaps/js-api-loader';
import type { LatLng } from '../geo/types';
import type { Bounds, MapAdapter, MapView, MarkerHandle, MarkerOptions } from './types';
import { BRAND } from '@/lib/brand';

let optionsSet = false;

/**
 * Google Maps JavaScript API (clé navigateur restreinte par référent, fournie par l'API Wisal).
 * Le logo et les mentions Google restent affichés (conditions d'utilisation) : aucun masquage.
 * Les marqueurs sont des éléments HTML posés par une surcouche (OverlayView) : pas besoin de Map ID.
 */
export async function createGoogleAdapter(container: HTMLElement, opts: { apiKey: string; mapId: string | null; center: LatLng; zoom: number; label: string; lang?: string }): Promise<MapAdapter> {
  if (!optionsSet) {
    setOptions({ key: opts.apiKey, v: 'weekly', language: opts.lang ?? 'fr', region: 'MA' });
    optionsSet = true;
  }
  const { Map, OverlayView, Circle } = (await importLibrary('maps')) as google.maps.MapsLibrary;
  const map = new Map(container, {
    center: opts.center,
    zoom: opts.zoom,
    ...(opts.mapId ? { mapId: opts.mapId } : {}),
    clickableIcons: false,
    streetViewControl: false,
    mapTypeControl: false,
    fullscreenControl: false,
    rotateControl: false,
    gestureHandling: 'greedy',
    restriction: { latLngBounds: { west: -20, south: 19, east: 2, north: 37.5 }, strictBounds: false },
  });
  container.setAttribute('aria-label', opts.label);
  await new Promise<void>((resolve) => google.maps.event.addListenerOnce(map, 'idle', () => resolve()));

  /** Surcouche HTML : un élément positionné sur un point géographique. */
  class HtmlMarker extends OverlayView {
    pos: google.maps.LatLng;
    constructor(
      p: LatLng,
      readonly el: HTMLElement,
      readonly o: MarkerOptions,
    ) {
      super();
      this.pos = new google.maps.LatLng(p.lat, p.lng);
      el.style.position = 'absolute';
      if (o.zIndex !== undefined) el.style.zIndex = String(o.zIndex);
      if (o.draggable) this.enableDrag();
    }
    onAdd() {
      this.getPanes()?.overlayMouseTarget.appendChild(this.el);
    }
    draw() {
      const pt = this.getProjection()?.fromLatLngToDivPixel(this.pos);
      if (!pt) return;
      const w = this.el.offsetWidth;
      const h = this.el.offsetHeight;
      this.el.style.left = `${pt.x - w / 2}px`;
      this.el.style.top = `${this.o.anchor === 'bottom' ? pt.y - h : pt.y - h / 2}px`;
    }
    onRemove() {
      this.el.remove();
    }
    setPos(p: LatLng) {
      this.pos = new google.maps.LatLng(p.lat, p.lng);
      this.draw();
    }
    private enableDrag() {
      this.el.style.touchAction = 'none';
      this.el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.el.setPointerCapture(e.pointerId);
        map.setOptions({ gestureHandling: 'none', draggable: false });
        const rect = container.getBoundingClientRect();
        const move = (ev: PointerEvent) => {
          const ll = this.getProjection()?.fromContainerPixelToLatLng(new google.maps.Point(ev.clientX - rect.left, ev.clientY - rect.top + (this.o.anchor === 'bottom' ? this.el.offsetHeight / 2 : 0)));
          if (ll) {
            this.pos = ll;
            this.draw();
          }
        };
        const up = () => {
          this.el.removeEventListener('pointermove', move);
          this.el.removeEventListener('pointerup', up);
          this.el.removeEventListener('pointercancel', up);
          map.setOptions({ gestureHandling: 'greedy', draggable: true });
          this.o.onDragEnd?.({ lat: this.pos.lat(), lng: this.pos.lng() });
        };
        this.el.addEventListener('pointermove', move);
        this.el.addEventListener('pointerup', up);
        this.el.addEventListener('pointercancel', up);
      });
    }
  }

  let circle: google.maps.Circle | null = null;
  const view = (): MapView => {
    const b = map.getBounds();
    const c = map.getCenter();
    const ne = b?.getNorthEast();
    const sw = b?.getSouthWest();
    return {
      center: { lat: c?.lat() ?? opts.center.lat, lng: c?.lng() ?? opts.center.lng },
      zoom: map.getZoom() ?? opts.zoom,
      bounds: { west: sw?.lng() ?? -17.3, south: sw?.lat() ?? 20.7, east: ne?.lng() ?? -0.9, north: ne?.lat() ?? 36 },
    };
  };

  return {
    kind: 'google',
    setView: (c, zoom) => {
      map.setZoom(zoom);
      map.panTo(c);
    },
    fitBounds: (b: Bounds, o = {}) => {
      if (b.west === b.east && b.south === b.north) {
        map.setCenter({ lat: b.south, lng: b.west });
        map.setZoom(Math.min(o.maxZoom ?? 14, 14));
        return;
      }
      map.fitBounds({ west: b.west, south: b.south, east: b.east, north: b.north }, o.padding ?? 40);
      if (o.maxZoom !== undefined) {
        const max = o.maxZoom;
        google.maps.event.addListenerOnce(map, 'idle', () => {
          if ((map.getZoom() ?? 0) > max) map.setZoom(max);
        });
      }
    },
    getView: view,
    onViewChange(cb) {
      const l = map.addListener('idle', () => cb(view()));
      return () => l.remove();
    },
    onClick(cb) {
      const l = map.addListener('click', (e: google.maps.MapMouseEvent) => {
        if (e.latLng) cb({ lat: e.latLng.lat(), lng: e.latLng.lng() });
      });
      return () => l.remove();
    },
    addMarker(p: LatLng, el: HTMLElement, o: MarkerOptions = {}): MarkerHandle {
      const m = new HtmlMarker(p, el, o);
      m.setMap(map);
      return {
        setPosition: (q) => m.setPos(q),
        setZIndex: (z) => {
          el.style.zIndex = String(z);
        },
        remove: () => m.setMap(null),
      };
    },
    setCircle(center, radiusM) {
      if (!center) {
        circle?.setMap(null);
        circle = null;
        return;
      }
      const o = { center, radius: radiusM, strokeColor: BRAND.accent, strokeOpacity: 0.7, strokeWeight: 2, fillColor: BRAND.accent, fillOpacity: 0.14, clickable: false };
      if (circle) circle.setOptions(o);
      else circle = new Circle({ ...o, map });
    },
    destroy: () => {
      circle?.setMap(null);
      google.maps.event.clearInstanceListeners(map);
      container.replaceChildren();
    },
  };
}
