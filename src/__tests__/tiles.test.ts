import { describe, expect, it } from 'vitest';
import { OFFLINE_CONFIG, tilesBase } from '@/lib/maps/provider';
import { styleUrl } from '@/lib/maps/style';

describe('carte hébergée : adresse des tuiles (A05-2)', () => {
  it.each(['https://tiles.wisal.ma', 'https://tiles.wisal.ma/', 'https://tiles.wisal.ma/current.pmtiles'])('%s → style du même dossier', (tilesUrl) => {
    const base = tilesBase({ ...OFFLINE_CONFIG, selfhosted: { ...OFFLINE_CONFIG.selfhosted, tilesUrl } });
    expect(styleUrl(base!)).toBe('https://tiles.wisal.ma/style.json');
  });
  it('sans adresse : aucune carte', () => {
    expect(tilesBase(OFFLINE_CONFIG)).toBeNull();
  });
});
