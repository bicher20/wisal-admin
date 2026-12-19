import dayjs from 'dayjs';
import 'dayjs/locale/fr';
import relativeTime from 'dayjs/plugin/relativeTime';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(relativeTime);
dayjs.locale('fr');

export const TZ = 'Africa/Casablanca';
export { dayjs };

export const fmtDate = (d?: string | Date | null) => (d ? dayjs(d).tz(TZ).format('DD/MM/YYYY') : '—');
export const fmtDateTime = (d?: string | Date | null) => (d ? dayjs(d).tz(TZ).format('DD/MM/YYYY HH:mm') : '—');
export const fromNow = (d?: string | Date | null) => (d ? dayjs(d).fromNow() : '—');
const nf = new Intl.NumberFormat('fr-FR');
export const fmtNumber = (n?: number | null) => (n === null || n === undefined ? '—' : nf.format(n));
export const fmtMad = (n?: number | null) => (n === null || n === undefined ? '—' : `${nf.format(n)} MAD`);
export const fullName = (p?: { firstName?: string | null; lastName?: string | null } | null) => (p ? [p.firstName, p.lastName].filter(Boolean).join(' ') || '—' : '—');
