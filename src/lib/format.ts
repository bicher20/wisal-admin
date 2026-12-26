import dayjs from 'dayjs';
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
 */
const UTC_DEPUIS = Date.UTC(2026, 8, 20, 1);
export const auMaroc = (d?: string | Date) => (dayjs(d).valueOf() >= UTC_DEPUIS ? dayjs(d).utc() : dayjs(d).tz(TZ));

export const fmtDate = (d?: string | Date | null) => (d ? auMaroc(d).format('DD/MM/YYYY') : '—');
export const fmtDateTime = (d?: string | Date | null) => (d ? auMaroc(d).format('DD/MM/YYYY HH:mm') : '—');
export const fromNow = (d?: string | Date | null) => (d ? dayjs(d).fromNow() : '—');
const nf = new Intl.NumberFormat('fr-FR');
export const fmtNumber = (n?: number | null) => (n === null || n === undefined ? '—' : nf.format(n));
export const fmtMad = (n?: number | null) => (n === null || n === undefined ? '—' : `${nf.format(n)} MAD`);
export const fullName = (p?: { firstName?: string | null; lastName?: string | null } | null) => (p ? [p.firstName, p.lastName].filter(Boolean).join(' ') || '—' : '—');
