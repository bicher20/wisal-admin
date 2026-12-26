import { afterEach, describe, expect, it, vi } from 'vitest';
import { auMaroc, fmtDate, fmtDateTime } from '@/lib/format';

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
  // Échéance d'un bon de laboratoire, disponibilité d'un candidat, courbes des statistiques : l'API les donne sans fuseau
  it.each(['Etc/GMT-1', 'UTC', 'America/New_York'])('date sans heure ni fuseau : gardée telle quelle, poste réglé sur %s', (poste) => {
    const avant = process.env.TZ;
    process.env.TZ = poste;
    try {
      anciennesDonnees();
      expect(new Date('2027-01-20T00:00').getTimezoneOffset()).toBe({ 'Etc/GMT-1': -60, UTC: 0, 'America/New_York': 300 }[poste]);
      expect(fmtDate('2027-01-20')).toBe('20/01/2027');
      expect(fmtDate('2026-06-10')).toBe('10/06/2026');
      expect(auMaroc('2027-01-20 14:00:00').format('DD/MM HH:mm')).toBe('20/01 14:00');
    } finally {
      if (avant === undefined) delete process.env.TZ;
      else process.env.TZ = avant;
    }
  });
});
