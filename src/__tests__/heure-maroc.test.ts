import { afterEach, describe, expect, it, vi } from 'vitest';
import { auMaroc, fmtDate, fmtDateTime, horlogeMaroc, instantMaroc, joursMaroc } from '@/lib/format';
import { anciennesDonnees } from './aide/fuseaux';

afterEach(() => {
  vi.unstubAllEnvs();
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
  it.each(['Europe/Paris', 'America/New_York', 'UTC'])('horloge du Maroc : aller et retour exacts, poste réglé sur %s', (poste) => {
    vi.stubEnv('TZ', poste);
    anciennesDonnees();
    expect(instantMaroc('2027-01-20T09:00')).toBe('2027-01-20T09:00:00.000Z');
    expect(instantMaroc('2026-06-10T10:00')).toBe('2026-06-10T09:00:00.000Z'); // UTC+1 alors
    // Heures sautées par le poste au passage à l'heure d'été, et bascule du Maroc
    for (const t of ['2027-03-28T02:30:00.000Z', '2027-03-14T02:30:00.000Z', '2026-09-19T23:59:59.000Z', '2026-09-20T01:00:00.000Z', '2026-06-10T09:00:00.123Z']) expect(instantMaroc(horlogeMaroc(t))).toBe(t);
  });
  it('filtre par dates : jours entiers du Maroc, pas ceux du poste', () => {
    vi.stubEnv('TZ', 'America/New_York');
    expect(joursMaroc(['2027-01-20', '2027-01-21'])).toEqual({ from: '2027-01-20T00:00:00.000Z', to: '2027-01-21T23:59:59.999Z' });
    expect(joursMaroc(undefined)).toEqual({ from: undefined, to: undefined });
  });
});
