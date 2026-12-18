import { describe, expect, it } from 'vitest';
import { publicPath } from '@/components/cms/types';
import { lengthStatus } from '@/components/seo/seo-preview';

describe('référencement (admin)', () => {
  it('adresse publique identique au site', () => {
    expect(publicPath({ type: 'article', slug: 'installer-son-cabinet' })).toBe('/media/installer-son-cabinet');
    expect(publicPath({ type: 'guide', slug: 'louer-un-local' })).toBe('/media/guides/louer-un-local');
    expect(publicPath({ type: 'city', slug: 'immo-fes' })).toBe('/immo/ville/fes');
    expect(publicPath({ type: 'legal', slug: 'mentions-legales', locale: 'ar' })).toBe('/ar/mentions-legales');
    expect(publicPath({ type: 'page', slug: 'accueil' })).toBe('/');
  });
  it('compteurs de longueur : titre ≤ 60, description 70 à 160', () => {
    expect(lengthStatus('title', 'x'.repeat(55)).color).toBe('success');
    expect(lengthStatus('title', 'x'.repeat(65)).color).toBe('warning');
    expect(lengthStatus('description', '').color).toBe('error');
    expect(lengthStatus('description', 'x'.repeat(40)).color).toBe('warning');
    expect(lengthStatus('description', 'x'.repeat(120)).color).toBe('success');
    expect(lengthStatus('description', 'x'.repeat(165)).color).toBe('warning');
  });
});
