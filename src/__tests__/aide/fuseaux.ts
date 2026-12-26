import { vi } from 'vitest';

/** Navigateur aux données de fuseaux d'avant septembre 2026 : une heure de plus au Maroc toute l'année. */
export function anciennesDonnees() {
  const Vrai = Intl.DateTimeFormat;
  const Ancien = function (l?: string | string[], o?: Intl.DateTimeFormatOptions) {
    return new Vrai(l, o?.timeZone === 'Africa/Casablanca' ? { ...o, timeZone: 'Etc/GMT-1' } : o);
  };
  vi.stubGlobal('Intl', Object.assign(Object.create(Intl), { DateTimeFormat: Object.assign(Ancien, { supportedLocalesOf: Vrai.supportedLocalesOf }) }));
  vi.spyOn(Date.prototype, 'toLocaleString').mockImplementation(function (this: Date, l, o) {
    return Ancien(l as string, { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', ...o }).format(this);
  });
}
