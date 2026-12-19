// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// #61 : la carte elle-même n'est pas chargée (pas de configuration de fournisseur) ; on teste le brouillon local
vi.mock('@/lib/maps/provider', () => ({ useProviderConfig: () => ({ data: undefined }), resolveMapKind: () => 'selfhosted', tilesBase: () => null, reportGoogleMapLoad: () => undefined }));

const { LocationPicker, hasUnconfirmedPin, readPinDraft } = await import('@/components/geo/location-picker');

const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const KEY = 'listing:abc';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('#61 épingle non confirmée : brouillon local', () => {
  it('retrouve une épingle non confirmée à la réouverture, à reconfirmer ; confirmer puis retirer efface le brouillon', () => {
    localStorage.setItem(`wisal-admin:epingle:${KEY}`, JSON.stringify({ lat: 33.589886, lng: -7.603869, placeId: null, at: Date.now() - 60_000 }));
    const onChange = vi.fn();
    wrap(<LocationPicker draftKey={KEY} value={{}} onChange={onChange} />);
    expect(screen.getByTestId('pin-draft-restored')).toBeTruthy();
    expect(screen.getByTestId('pin-pending').textContent).toContain('33.58989');
    expect(hasUnconfirmedPin()).toBe(true);

    fireEvent.click(screen.getByTestId('pin-confirm'));
    expect(onChange).toHaveBeenLastCalledWith({ lat: 33.589886, lng: -7.603869, placeId: null, locationConfirmed: true });
    expect(hasUnconfirmedPin()).toBe(false);
    // Confirmée mais pas encore enregistrée : gardée jusqu'à ce que la fiche rouverte la montre enregistrée
    expect(readPinDraft(KEY)).toMatchObject({ lat: 33.589886 });

    fireEvent.click(screen.getByTestId('pin-clear'));
    expect(readPinDraft(KEY)).toBeNull();
  });

  it('efface le brouillon s’il correspond à la position enregistrée ; ignore un brouillon de plus de 7 jours', () => {
    localStorage.setItem(`wisal-admin:epingle:${KEY}`, JSON.stringify({ lat: 34.02, lng: -6.83, placeId: null, at: Date.now() }));
    wrap(<LocationPicker draftKey={KEY} value={{ lat: 34.02, lng: -6.83, locationConfirmed: true }} />);
    expect(screen.queryByTestId('pin-draft-restored')).toBeNull();
    expect(screen.getByTestId('pin-confirmed')).toBeTruthy();
    expect(readPinDraft(KEY)).toBeNull();
    cleanup();

    localStorage.setItem(`wisal-admin:epingle:${KEY}`, JSON.stringify({ lat: 34.02, lng: -6.83, placeId: null, at: Date.now() - 8 * 24 * 3600_000 }));
    wrap(<LocationPicker draftKey={KEY} value={{}} />);
    expect(screen.queryByTestId('pin-draft-restored')).toBeNull();
    expect(localStorage.getItem(`wisal-admin:epingle:${KEY}`)).toBeNull();
  });
});
