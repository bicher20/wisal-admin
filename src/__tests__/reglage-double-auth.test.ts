import { describe, expect, it } from 'vitest';
import { mfaMissing } from '@/lib/session';

describe('réglage « double authentification obligatoire »', () => {
  it('exigée par défaut et par une API antérieure ; l’écran ne la réclame plus quand le réglage est coupé', () => {
    expect(mfaMissing({ mfaEnabled: false, mfaRequired: true })).toBe(true);
    expect(mfaMissing({ mfaEnabled: false })).toBe(true);
    expect(mfaMissing({ mfaEnabled: false, mfaRequired: false })).toBe(false);
    expect(mfaMissing({ mfaEnabled: true, mfaRequired: true })).toBe(false);
  });
});
