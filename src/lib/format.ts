import dayjs, { type Dayjs } from 'dayjs';
import 'dayjs/locale/fr';
import relativeTime from 'dayjs/plugin/relativeTime';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(relativeTime);
dayjs.locale('fr');

const TZ = 'Africa/Casablanca';
export { dayjs };
/**
 * Date à l'heure du Maroc : UTC+0 toute l'année depuis le 20/09/2026 à 1 h UTC. Un navigateur dont les données de fuseaux datent d'avant
 * (Chromium 149 par exemple) y ajoute encore une heure : passé ce jour, la date est lue en UTC.
 * Un texte sans fuseau (« 2027-01-20 », point d'une courbe) est déjà la date du Maroc : gardé tel quel, quel que soit le fuseau du poste.
 */
const UTC_DEPUIS = Date.UTC(2026, 8, 20, 1);
const SANS_FUSEAU = /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/;
export const auMaroc = (d?: string | Date) => {
  if (typeof d === 'string' && SANS_FUSEAU.test(d)) return dayjs.utc(d);
  return dayjs(d).valueOf() >= UTC_DEPUIS ? dayjs(d).utc() : dayjs(d).tz(TZ);
};
const CHAMPS = 'YYYY-MM-DDTHH:mm:ss.SSS';
/**
 * Ce qu'affiche une horloge au Maroc, pour un champ de date : jour et heure portés par une date UTC, donc sans changement d'heure
 * (une date locale sauterait l'heure qui n'existe pas sur un poste en Europe le jour du passage à l'heure d'été).
 */
export const horlogeMaroc = (d?: string | Date) => dayjs.utc(auMaroc(d).format(CHAMPS));
/** Inverse de `horlogeMaroc` : l'instant où il est ce jour et cette heure au Maroc, quel que soit le fuseau du poste. */
export function instantMaroc(horloge: string | Dayjs): string {
  const champs = typeof horloge === 'string' ? horloge : horloge.format(CHAMPS);
  const utc = dayjs.utc(champs);
  return (utc.valueOf() >= UTC_DEPUIS ? utc : dayjs.tz(champs, TZ)).toISOString();
}
/** Filtre par dates : du premier jour à 0 h au dernier jour compris, heure du Maroc. */
export const joursMaroc = (jours?: [string, string] | null) => {
  const jour = (d: string) => dayjs(d).format('YYYY-MM-DD');
  return jours ? { from: instantMaroc(`${jour(jours[0])}T00:00:00.000`), to: instantMaroc(`${jour(jours[1])}T23:59:59.999`) } : { from: undefined, to: undefined };
};

export const fmtDate = (d?: string | Date | null) => (d ? auMaroc(d).format('DD/MM/YYYY') : '—');
export const fmtDateTime = (d?: string | Date | null) => (d ? auMaroc(d).format('DD/MM/YYYY HH:mm') : '—');
export const isPast = (d?: string | Date | null) => !!d && dayjs(d).valueOf() <= Date.now();
export const fromNow = (d?: string | Date | null) => (d ? dayjs(d).fromNow() : '—');
const nf = new Intl.NumberFormat('fr-FR');
export const fmtNumber = (n?: number | null) => (n === null || n === undefined ? '—' : nf.format(n));
export const fmtMad = (n?: number | null) => (n === null || n === undefined ? '—' : `${nf.format(n)} MAD`);
export const fullName = (p?: { firstName?: string | null; lastName?: string | null } | null) => (p ? [p.firstName, p.lastName].filter(Boolean).join(' ') || '—' : '—');
