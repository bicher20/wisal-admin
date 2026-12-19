import { describe, expect, it } from 'vitest';
import { buildAdminCsp } from '@/lib/csp';

describe('CSP du back-office', () => {
  const csp = buildAdminCsp('abc123', { apiUrl: 'https://api.wisal.ma', mediaUrl: 'https://media.wisal.ma' });
  const dir = (n: string) => csp.split('; ').find((d) => d.startsWith(`${n} `)) ?? '';
  it('scripts : nonce de la requête uniquement, jamais unsafe-inline ni unsafe-eval en production', () => {
    expect(dir('script-src')).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
  });
  it('réseau limité à l’API, aux tuiles Wisal et à Google Maps ; cadres et plugins interdits', () => {
    expect(dir('connect-src')).toBe("connect-src 'self' https://api.wisal.ma https://tiles.wisal.ma https://*.googleapis.com https://*.gstatic.com");
    expect(dir('script-src')).not.toContain('googleapis');
    expect(dir('frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(dir('object-src')).toBe("object-src 'none'");
    expect(csp).toContain('upgrade-insecure-requests');
  });
  it('vidéos de la médiathèque lisibles depuis le domaine des médias (aperçu)', () => {
    expect(dir('media-src')).toBe("media-src 'self' blob: https://media.wisal.ma https://api.wisal.ma");
  });
});
