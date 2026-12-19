/** Résultat de géocodage tel que renvoyé par l'API Wisal (format indépendant du fournisseur). */
export type GeoPrecision = 'address' | 'street' | 'poi' | 'district' | 'city' | 'region' | 'country';

export type GeocodingResult = {
  label: string;
  name: string;
  components: {
    country: string | null;
    countryCode: string | null;
    region: string | null;
    city: string | null;
    district: string | null;
    street: string | null;
    housenumber: string | null;
    postcode: string | null;
  };
  lat: number;
  lng: number;
  precision: GeoPrecision;
  bbox: [number, number, number, number] | null;
  source: 'photon' | 'maptiler' | 'google';
  sourceId: string | null;
};

export type LatLng = { lat: number; lng: number };

/**
 * Suggestion d'adresse (GET /api/geo/autocomplete), Google ou Photon selon le quota.
 * Google : pas de position (il faut demander le détail du lieu) ; Photon : position proposée directement.
 */
export type AddressSuggestion = {
  id: string;
  provider: 'google' | 'photon';
  label: string;
  mainText: string;
  secondaryText: string | null;
  placeId: string | null;
  proposedLocation: LatLng | null;
  precision: GeoPrecision | null;
};

/** Détail d'un lieu Google : la position est seulement PROPOSÉE (centrage de la carte), jamais enregistrée. */
export type PlaceDetails = {
  provider: 'google';
  placeId: string;
  label: string;
  components: GeocodingResult['components'];
  proposedLocation: LatLng;
  storable: false;
  viewport: [number, number, number, number] | null;
};

/** Position validée par l'utilisateur : seule valeur que le formulaire a le droit d'enregistrer. */
export type ConfirmedLocation = LatLng & {
  city: string;
  district: string | null;
  address: string | null;
  /** Comment la position a été obtenue (traçabilité, qualité des données). */
  method: 'autocomplete' | 'manual';
  /** Identifiant Google du lieu (seule donnée Google conservable), si l'adresse vient de Google. */
  placeId: string | null;
  confirmedAt: string;
};

export type GeoLang = 'fr' | 'ar' | 'en';
