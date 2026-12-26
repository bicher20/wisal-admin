import { afterEach, describe, expect, it, vi } from 'vitest';
import { fmtDate, fmtDateTime } from '@/lib/format';

/** Navigateur aux données de fuseaux d'avant septembre 2026 : une heure de plus au Maroc toute l'année. */
function anciennesDonnees() {
  const Vrai = Intl.DateTimeFormat;
  const Ancien = function (l?: string | string[], o?: Intl.DateTimeFormatOptions) {
    return new Vrai(l, o?.timeZone === 'Africa/Casablanca' ? { ...o, timeZone: 'Etc/GMT-1' } : o);
  };
  vi.stubGlobal('Intl', Object.assign(Object.create(Intl), { DateTimeFormat: Object.assign(Ancien, { supportedLocalesOf: Vrai.supportedLocalesOf }) }));
  vi.spyOn(Date.prototype, 'toLocaleString').mockImplementation(function (this: Date, l, o) {
    return Ancien(l as string, { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', ...o }).format(this);
  });
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Heure du Maroc (UTC+0 toute l’année depuis le 20/09/2026)', () => {
  it('navigateur en retard : l’heure et le jour restent ceux du Maroc', () => {
    anciennesDonnees();
    expect(fmtDateTime('2027-01-20T09:00:00Z')).toBe('20/01/2027 09:00');
    expect(fmtDate('2027-01-20T23:30:00Z')).toBe('20/01/2027');
  });
  it('avant le changement : UTC+1, comme alors', () => {
    expect(fmtDateTime('2026-06-10T09:00:00Z')).toBe('10/06/2026 10:00');
  });
});
