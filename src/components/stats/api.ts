import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** Types des réponses de /api/admin/stats (module stats de l'API). */
export type Row = { name: string; value: number };
export type NotConnected = { connected: false; reason: string; serviceAccount?: string | null };
export type Period = { from: string; to: string; startAt: number; endAt: number; unit: 'hour' | 'day' | 'month' };
export type Totals = { visitors: number; pageviews: number; visits: number; bounceRate: number; avgDurationS: number };

export type Overview =
  | NotConnected
  | {
      connected: true;
      period: Period;
      previous: Period | null;
      totals: Totals;
      previousTotals: Totals | null;
      series: { x: string; pageviews: number; visits: number }[];
      previousSeries: { x: string; pageviews: number; visits: number }[];
      realtime: number;
      breakdowns: Record<'sources' | 'channels' | 'devices' | 'browsers' | 'os' | 'countries' | 'cities' | 'pages' | 'entries' | 'campaigns', Row[]>;
      dashboardUrl: string | null;
    };
export type EventsRes = NotConnected | { connected: true; period: Period; previous: Period | null; items: { key: string; label: string; source: string; count: number; previous: number | null; disabled: boolean }[] };
export type FunnelItem = { rubrique: string; vues: number; contacts: number; leads: number; conversions: number; tauxContact: number | null; tauxLead: number | null; tauxConversion: number | null };
export type FunnelsRes = { connected: true; audience: { connected: true } | NotConnected; period: Period; items: FunnelItem[]; /** Projets de cabinet ; absent des API antérieures au 27/12/2026. */ projets?: ProjectStats };
type PerStep = { etape: string; nombre: number }[];
export type ProjectStats = { crees: number; parType: { type: string; nombre: number }[]; etapesCommencees: PerStep; abandon: { jours: number; projets: number; etapes: PerStep } };
export type ContentRes = NotConnected | { connected: true; period: Period; pages: Row[]; entries: Row[]; exits: Row[]; fiches: Row[]; fichesRubrique: Row[] };
export type SearchRes =
  | NotConnected
  | { connected: true; period: Period; total: number; sansResultat: number; tauxSansResultat: number | null; termes: Row[]; termesSansResultat: Row[]; /** Un terme moins cherché n'est pas montré : il peut contenir un nom. */ seuilTermes?: number; parRubrique: Row[]; sansResultatParRubrique: Row[]; filtres: Row[] };
export type VitalKey = 'lcp' | 'inp' | 'cls' | 'fcp' | 'ttfb';
export type Note = 'bon' | 'a_ameliorer' | 'mauvais';
export type VitalsRes =
  | NotConnected
  | {
      connected: true;
      period: Period;
      samples: number;
      metrics: { key: VitalKey; p50: number; p75: number; p95: number; note: Note; seuils: [number, number] }[];
      pagesLcp: { name: string; p75: number; count: number; note: Note }[];
      devicesLcp: { name: string; p75: number; count: number; note: Note }[];
    };
export type ScRow = { key: string; clicks: number; impressions: number; ctr: number; position: number };
export type ScTotals = { clicks: number; impressions: number; ctr: number; position: number };
export type SearchConsoleRes =
  | NotConnected
  | {
      connected: true;
      serviceAccount: string;
      siteUrl: string;
      period: Period;
      previous: Period | null;
      totals: ScTotals;
      previousTotals: ScTotals | null;
      series: { x: string; clicks: number; impressions: number }[];
      queries: ScRow[];
      pages: ScRow[];
      sitemaps: { path: string; lastSubmitted: string | null; lastDownloaded: string | null; pending: boolean; errors: number; warnings: number; submitted: number }[];
      inspections: { url: string; verdict: string; coverageState: string | null; lastCrawlTime: string | null; indexingState: string | null; robotsTxtState: string | null; pageFetchState: string | null }[];
      indexed: number;
      notIndexed: number;
    };
export type TrackingSettings = {
  enabled: boolean;
  pageviews: boolean;
  webVitals: boolean;
  webVitalsSamplePct: number;
  respectDoNotTrack: boolean;
  excludeStaff: boolean;
  excludeExamples: boolean;
  disabledEvents: string[];
  hosts: string[];
  retentionMonths: number;
  cacheMinutes: number;
  searchConsole: { siteUrl: string; inspectPages: number; cacheMinutes: number };
  weeklyReport: boolean;
};
export type StatusRes = {
  tracking: TrackingSettings;
  collecte: { configured: boolean; health: { day: string; counts: Record<string, number> }[] };
  umami: { connected: boolean; reason?: string };
  dashboardUrl: string | null;
  purge: boolean;
  searchConsole: NotConnected | { connected: true; serviceAccount: string };
  catalog: { key: string; label: string; source: 'client' | 'server'; funnel: string | null; description: string; props: string[] }[];
};

export type Range = { from: string; to: string; compare: 'prev' | 'yoy' | 'none' };

/** Données d'un onglet pour la période choisie (cache 5 min côté API ; ici 1 min). */
export function useStats<T>(section: 'overview' | 'events' | 'funnels' | 'content' | 'search' | 'vitals' | 'search-console', range: Range, enabled = true) {
  return useQuery({
    queryKey: ['stats', section, range],
    enabled,
    staleTime: 60_000,
    queryFn: () => api<T>(`/api/admin/stats/${section}`, { query: range }),
  });
}

export function useStatus() {
  return useQuery({ queryKey: ['stats', 'status'], staleTime: 60_000, queryFn: () => api<StatusRes>('/api/admin/stats/status') });
}
