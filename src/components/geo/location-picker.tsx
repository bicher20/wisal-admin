'use client';

import { Alert, AutoComplete, Button, Space, Tag, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import type { AddressSuggestion, LatLng, PlaceDetails } from '@/lib/geo/types';
import { reportGoogleMapLoad, resolveMapKind, tilesBase, useProviderConfig } from '@/lib/maps/provider';
import { MOROCCO_VIEW, type MapAdapter, type MarkerHandle, type ProviderConfig } from '@/lib/maps/types';
import { env } from '@/lib/env';

/** Valeur gérée par le formulaire : position CONFIRMÉE par l'équipe (avec l'annonceur) et place_id Google éventuel. */
export type PinValue = { lat?: number | null; lng?: number | null; placeId?: string | null; locationConfirmed?: boolean };

type Status = 'loading' | 'ready' | 'unavailable';

async function createAdapter(kind: 'google' | 'selfhosted', el: HTMLElement, cfg: ProviderConfig, init: { center: LatLng; zoom: number }): Promise<MapAdapter> {
  const label = 'Position de l’annonce';
  if (kind === 'google') {
    const { createGoogleAdapter } = await import('@/lib/maps/google-adapter');
    const a = await createGoogleAdapter(el, { apiKey: cfg.google!.browserKey!, mapId: cfg.google!.mapId, label, ...init });
    reportGoogleMapLoad();
    return a;
  }
  const base = tilesBase(cfg);
  if (!base) throw new Error('Aucun serveur de tuiles configuré.');
  const { createMapLibreAdapter } = await import('@/lib/maps/maplibre-adapter');
  return createMapLibreAdapter(el, { tilesBase: base, style: env.NEXT_PUBLIC_TILES_STYLE, attribution: cfg.selfhosted.attribution, label, ...init });
}

function pinElement() {
  const el = document.createElement('div');
  el.dataset.pin = 'true';
  el.title = 'Position (déplaçable)';
  el.style.cursor = 'grab';
  el.innerHTML = '<span style="display:block;width:28px;height:28px;border-radius:50% 50% 50% 0;transform:rotate(-45deg) translate(-2px,2px);background:#054A87;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3)"></span>';
  return el;
}

function newSessionToken() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/**
 * Carte à épingle de l'admin : même logique que le dépôt d'annonce du site.
 * - carte Google ou carte hébergée Wisal selon le fournisseur actif (API), repli automatique sur la carte hébergée ;
 * - recherche d'adresse par /api/geo (Google ou Photon) : la position proposée sert seulement à centrer l'épingle ;
 * - l'épingle se place d'un clic et se déplace ; RIEN n'est enregistrable tant que « Confirmer la position » n'est pas cliqué ;
 * - seuls la position confirmée et le place_id Google sont transmis à l'API (aucune coordonnée Google stockée).
 */
export function LocationPicker({ value, onChange, city }: { value?: PinValue; onChange?: (v: PinValue) => void; city?: string }) {
  const { data: cfg } = useProviderConfig();
  const ref = useRef<HTMLDivElement>(null);
  const [adapter, setAdapter] = useState<MapAdapter | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [forceSelf, setForceSelf] = useState(false);
  const confirmed = value?.locationConfirmed && value.lat != null && value.lng != null ? { lat: value.lat, lng: value.lng } : null;
  const initialPin = value?.lat != null && value?.lng != null ? { lat: value.lat, lng: value.lng } : null;
  const [pin, setPin] = useState<LatLng | null>(initialPin);
  const [placeId, setPlaceId] = useState<string | null>(value?.placeId ?? null);
  const [pending, setPending] = useState(false);
  const [options, setOptions] = useState<AddressSuggestion[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [attribution, setAttribution] = useState<string | null>(null);
  const token = useRef(newSessionToken());
  const marker = useRef<MarkerHandle | null>(null);
  const initRef = useRef({ center: initialPin ?? MOROCCO_VIEW.center, zoom: initialPin ? 16 : MOROCCO_VIEW.zoom });

  // Création de la carte (fournisseur décidé par l'API)
  useEffect(() => {
    const el = ref.current;
    if (!cfg || !el) return;
    let cancelled = false;
    let made: MapAdapter | null = null;
    const kind = forceSelf ? 'selfhosted' : resolveMapKind(cfg);
    const w = window as unknown as { gm_authFailure?: () => void };
    if (kind === 'google') w.gm_authFailure = () => setForceSelf(true);
    createAdapter(kind, el, cfg, initRef.current)
      .then((a) => {
        if (cancelled) return a.destroy();
        made = a;
        setAdapter(a);
        setStatus('ready');
      })
      .catch(() => {
        if (cancelled) return;
        if (kind === 'google') setForceSelf(true);
        else setStatus('unavailable');
      });
    return () => {
      cancelled = true;
      marker.current?.remove();
      marker.current = null;
      made?.destroy();
      setAdapter(null);
      setStatus('loading');
    };
  }, [cfg, forceSelf]);

  const move = (p: LatLng) => {
    setPin(p);
    setPending(true);
    onChange?.({ lat: value?.lat ?? null, lng: value?.lng ?? null, placeId: value?.placeId ?? null, locationConfirmed: false });
  };
  const moveRef = useRef(move);
  useEffect(() => {
    moveRef.current = move;
  });

  useEffect(() => {
    if (!adapter) return;
    return adapter.onClick((p) => moveRef.current(p));
  }, [adapter]);

  useEffect(() => {
    if (!adapter) return;
    if (!pin) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (marker.current) marker.current.setPosition(pin);
    else marker.current = adapter.addMarker(pin, pinElement(), { anchor: 'bottom', draggable: true, zIndex: 5, onDragEnd: (p) => moveRef.current(p) });
  }, [adapter, pin]);

  const search = async (q: string) => {
    setSearchError(null);
    if (q.trim().length < 3) return setOptions([]);
    try {
      const r = await api<{ items: AddressSuggestion[]; attribution?: string }>('/api/geo/autocomplete', { query: { q, city: city || undefined, limit: 6, sessionToken: token.current } });
      setOptions(r.items ?? []);
      setAttribution(r.attribution ?? null);
    } catch (e) {
      setOptions([]);
      setSearchError(`${errorMessage(e)} Placez l’épingle directement sur la carte.`);
    }
  };

  const choose = async (id: string) => {
    const s = options.find((o) => o.id === id);
    if (!s) return;
    let p = s.proposedLocation;
    if (!p && s.placeId) {
      try {
        const d = await api<PlaceDetails>(`/api/geo/place/${encodeURIComponent(s.placeId)}`, { query: { sessionToken: token.current } });
        p = d.proposedLocation;
      } catch (e) {
        setSearchError(errorMessage(e));
        return;
      }
      token.current = newSessionToken();
    }
    if (!p) return;
    setPlaceId(s.provider === 'google' ? s.placeId : null);
    move(p);
    adapter?.setView(p, 17);
  };

  const confirm = () => {
    if (!pin) return;
    const lat = Math.round(pin.lat * 1e6) / 1e6;
    const lng = Math.round(pin.lng * 1e6) / 1e6;
    setPending(false);
    onChange?.({ lat, lng, placeId, locationConfirmed: true });
  };

  const clear = () => {
    setPin(null);
    setPlaceId(null);
    setPending(false);
    onChange?.({ lat: null, lng: null, placeId: null, locationConfirmed: false });
  };

  return (
    <Space orientation="vertical" style={{ width: '100%' }} data-testid="location-picker">
      <AutoComplete
        style={{ width: '100%' }}
        placeholder={`Chercher une adresse${city ? ` à ${city}` : ''} (3 lettres au moins)`}
        onSearch={(q) => void search(q)}
        onSelect={(id: string) => void choose(id)}
        options={options.map((o) => ({ value: o.id, label: <span>{o.mainText}{o.secondaryText ? <Typography.Text type="secondary"> · {o.secondaryText}</Typography.Text> : null}</span> }))}
        data-testid="address-search"
      />
      {attribution && <Typography.Text type="secondary" style={{ fontSize: 12 }}>Adresses : {attribution}</Typography.Text>}
      {searchError && <Alert type="warning" showIcon title={searchError} />}
      <div style={{ position: 'relative', height: 320, borderRadius: 10, overflow: 'hidden', background: '#f0f2f5' }}>
        <div ref={ref} style={{ width: '100%', height: '100%' }} data-map-status={status} role="region" aria-label="Carte : cliquez pour placer l’épingle" />
        {status === 'unavailable' && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }} role="status">
            Carte momentanément indisponible : utilisez la recherche d’adresse ou la saisie manuelle ci-dessous.
          </div>
        )}
      </div>
      <Space wrap>
        {confirmed && !pending ? (
          <Tag color="success" data-testid="pin-confirmed">
            Position confirmée : {confirmed.lat.toFixed(5)}, {confirmed.lng.toFixed(5)}
          </Tag>
        ) : pin ? (
          <Tag color="warning" data-testid="pin-pending">
            Épingle placée, non confirmée : {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
          </Tag>
        ) : (
          <Tag>Aucune position</Tag>
        )}
        <Button type="primary" disabled={!pin || !pending} onClick={confirm} data-testid="pin-confirm">
          Confirmer la position
        </Button>
        {(pin || confirmed) && (
          <Button onClick={clear} data-testid="pin-clear">
            Retirer l’épingle
          </Button>
        )}
      </Space>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        Cliquez sur la carte ou cherchez l’adresse, ajustez l’épingle puis confirmez (vérifiée avec l’annonceur). Le site n’affiche qu’une zone approximative (environ 500 m).
      </Typography.Text>
    </Space>
  );
}

