'use client';

import { DownloadOutlined, ExportOutlined, ReloadOutlined } from '@ant-design/icons';
import { PageContainer } from '@/components/page-container';
import { Button, DatePicker, Dropdown, Grid, Segmented, Space, Tabs } from 'antd';
import { Select } from '@/components/select';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo } from 'react';
import { useCsvDownload } from '@/components/content/shared';
import type { Range } from '@/components/stats/api';
import { useStatus } from '@/components/stats/api';
import { SettingsTab } from '@/components/stats/settings-tab';
import { ContentTab, EventsTab, FunnelsTab, OverviewTab, ProjectsTab, SearchConsoleTab, SearchTab, VitalsTab } from '@/components/stats/tabs';
import { api } from '@/lib/api';
import { auMaroc, dayjs } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { permissionsOf } from '@/lib/permissions';
import { useMe } from '@/lib/session';

/**
 * Écran Statistiques (droit can_view_stats) : audience Umami sans cookie, entonnoirs par rubrique, contenus, événements,
 * recherche interne, Core Web Vitals et référencement Google (Search Console). Inspiré de Plausible (une page lisible,
 * listes à barres), d'Umami (événements, entonnoirs) et de GA4 (comparaison de périodes). Période, comparaison et onglet
 * dans l'adresse (lien partageable entre membres de l'équipe).
 */

const PRESETS = [
  { value: 'jour', label: 'Aujourd’hui', days: 1 },
  { value: '7j', label: '7 jours', days: 7 },
  { value: '30j', label: '30 jours', days: 30 },
  { value: '90j', label: '90 jours', days: 90 },
  { value: '12m', label: '12 mois', days: 365 },
] as const;

const EXPORTS: Record<string, { key: string; label: string }[]> = {
  ensemble: [
    { key: 'pages', label: 'Pages' },
    { key: 'sources', label: 'Sites référents' },
    { key: 'pays', label: 'Pays' },
    { key: 'villes', label: 'Villes' },
    { key: 'appareils', label: 'Appareils' },
  ],
  entonnoirs: [{ key: 'entonnoirs', label: 'Entonnoirs par rubrique' }],
  contenus: [{ key: 'fiches', label: 'Fiches consultées' }, { key: 'pages', label: 'Pages' }],
  evenements: [{ key: 'evenements', label: 'Événements' }],
  recherche: [{ key: 'recherches', label: 'Termes recherchés' }, { key: 'recherches-sans-resultat', label: 'Recherches sans résultat' }],
  performances: [{ key: 'vitals-pages', label: 'LCP par page' }],
  referencement: [{ key: 'google-requetes', label: 'Requêtes Google' }, { key: 'google-pages', label: 'Pages Google' }],
};

const today = () => auMaroc().format('YYYY-MM-DD');
function presetRange(p: string): { from: string; to: string } {
  const preset = PRESETS.find((x) => x.value === p) ?? PRESETS[2];
  const to = today();
  return { from: dayjs(to).subtract(preset.days - 1, 'day').format('YYYY-MM-DD'), to };
}

function Statistics() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const csv = useCsvDownload();
  const { data: me } = useMe();
  const perms = permissionsOf(me);
  const canEdit = !perms || perms.has('can_manage_settings');
  const status = useStatus();

  const tab = params.get('onglet') ?? 'ensemble';
  const preset = params.get('periode') ?? (params.get('du') ? 'perso' : '30j');
  const compare = (params.get('comparer') as Range['compare'] | null) ?? 'prev';
  const range: Range = useMemo(() => {
    const custom = params.get('du') && params.get('au') ? { from: params.get('du')!, to: params.get('au')! } : null;
    return { ...(custom ?? presetRange(preset)), compare };
  }, [params, preset, compare]);

  const setParams = (next: Record<string, string | null>) => {
    const u = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) if (v === null) u.delete(k); else u.set(k, v);
    router.replace(`${pathname}?${u.toString()}`, { scroll: false });
  };

  const refresh = useAction(() => api('/api/admin/stats/refresh', { method: 'POST' }), { success: 'Chiffres actualisés', invalidate: [['stats']] });

  // Téléphone : les 9 onglets ne tiennent pas en largeur → liste déroulante (accessible) au lieu de la barre d'onglets
  const screens = Grid.useBreakpoint();
  const compact = screens.md === false;
  const exports = EXPORTS[tab] ?? [];
  const dashboardUrl = status.data?.dashboardUrl;
  const sections = [
    { value: 'ensemble', label: 'Vue d’ensemble' },
    { value: 'entonnoirs', label: 'Entonnoirs' },
    { value: 'projets', label: 'Projet de cabinet' },
    { value: 'contenus', label: 'Contenus' },
    { value: 'evenements', label: 'Événements' },
    { value: 'recherche', label: 'Recherche interne' },
    { value: 'performances', label: 'Performances' },
    { value: 'referencement', label: 'Référencement' },
    { value: 'reglages', label: 'Réglages' },
  ];
  const toolbar = tab !== 'reglages' && (
    <>
      {/* Périodes : bloc à part, défilement horizontal sur téléphone au lieu de déborder de l'écran */}
      <div style={{ maxWidth: '100%', overflowX: 'auto', marginBottom: 8 }}>
        <Segmented
          value={preset}
          onChange={(v) => setParams({ periode: String(v), du: null, au: null })}
          options={[...PRESETS.map((p) => ({ value: p.value, label: p.label })), { value: 'perso', label: 'Personnalisée', disabled: preset !== 'perso' }]}
        />
      </div>
    <Space wrap style={{ marginBottom: 16, maxWidth: '100%' }} aria-label="Période">
      <DatePicker.RangePicker
        aria-label="Période personnalisée"
        allowClear={false}
        format="DD/MM/YYYY"
        value={[dayjs(range.from), dayjs(range.to)]}
        disabledDate={(d) => d.format('YYYY-MM-DD') > today()}
        onChange={(v) => v?.[0] && v[1] && setParams({ periode: 'perso', du: v[0].format('YYYY-MM-DD'), au: v[1].format('YYYY-MM-DD') })}
      />
      <Select
        aria-label="Comparer à"
        value={compare}
        style={{ width: 210 }}
        onChange={(v) => setParams({ comparer: v })}
        options={[
          { value: 'prev', label: 'Comparer : période précédente' },
          { value: 'yoy', label: 'Comparer : année précédente' },
          { value: 'none', label: 'Sans comparaison' },
        ]}
      />
      <Button icon={<ReloadOutlined />} loading={refresh.isPending} onClick={() => refresh.mutate(undefined)}>
        Actualiser
      </Button>
      {exports.length > 0 && (
        <Dropdown menu={{ items: exports.map((e) => ({ key: e.key, label: e.label })), onClick: ({ key }) => void csv.download('/api/admin/stats/export', { section: key, from: range.from, to: range.to }, `statistiques-${key}.csv`) }}>
          <Button icon={<DownloadOutlined />} loading={csv.loading}>
            Export CSV
          </Button>
        </Dropdown>
      )}
      {dashboardUrl && (
        <Button icon={<ExportOutlined />} href={dashboardUrl} target="_blank" rel="noopener noreferrer">
          Tableau Umami
        </Button>
      )}
    </Space>
    </>
  );

  return (
    <PageContainer title="Statistiques" content="Fréquentation du site (sans cookie), parcours jusqu’à la demande, recherches des visiteurs, rapidité des pages et référencement Google.">
      {compact && <Select aria-label="Section" value={tab} onChange={(k) => setParams({ onglet: k })} options={sections} style={{ width: '100%', marginBottom: 12 }} />}
      {toolbar}
      <Tabs
        activeKey={tab}
        onChange={(k) => setParams({ onglet: k })}
        destroyOnHidden
        renderTabBar={compact ? () => <></> : undefined}
        items={[
          { key: 'ensemble', label: 'Vue d’ensemble', children: <OverviewTab range={range} /> },
          { key: 'entonnoirs', label: 'Entonnoirs', children: <FunnelsTab range={range} /> },
          { key: 'projets', label: 'Projet de cabinet', children: <ProjectsTab range={range} /> },
          { key: 'contenus', label: 'Contenus', children: <ContentTab range={range} /> },
          { key: 'evenements', label: 'Événements', children: <EventsTab range={range} /> },
          { key: 'recherche', label: 'Recherche interne', children: <SearchTab range={range} /> },
          { key: 'performances', label: 'Performances', children: <VitalsTab range={range} /> },
          { key: 'referencement', label: 'Référencement', children: <SearchConsoleTab range={range} /> },
          { key: 'reglages', label: 'Réglages', children: <SettingsTab canEdit={canEdit} /> },
        ]}
      />
    </PageContainer>
  );
}

export default function StatisticsPage() {
  return (
    <Suspense>
      <Statistics />
    </Suspense>
  );
}
