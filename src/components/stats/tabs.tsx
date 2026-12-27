'use client';

import { InfoCircleOutlined } from '@ant-design/icons';
import { StatisticCard } from '@ant-design/pro-components';
import { Alert, Card, Col, Descriptions, Empty, Row as GridRow, Skeleton, Steps, Table, Tooltip, Typography } from 'antd';
import { NOT_YET } from '@/components/crm/consents';
import { QueryState } from '@/components/query-state';
import { BRAND } from '@/lib/brand';
import { env } from '@/lib/env';
import { fmtDateTime, fmtNumber } from '@/lib/format';
import { CABINET_KINDS, CABINET_STEPS, RUBRICS } from '@/lib/labels';
import type { ContentRes, EventsRes, FunnelsRes, NotConnected, Overview, Range, SearchConsoleRes, SearchRes, VitalKey, VitalsRes } from './api';
import { useStats, useStatus } from './api';
import { BarList, Delta, duration, FunnelBars, LineChart, NoteTag, pct, Pill, useSeries } from './charts';

/** Texte secondaire lisible (contraste ≥ 4,5:1 sur blanc, contrôle axe-core) : le gris par défaut d'antd est trop clair. */
const Muted = ({ children }: { children: React.ReactNode }) => <span style={{ color: BRAND.muted }}>{children}</span>;

// ------------------------------------------------------------------ Libellés

const regionNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['fr'], { type: 'region' }) : null;
export const countryName = (code: string) => {
  if (!code) return 'Inconnu';
  try {
    return regionNames?.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
};
const DEVICES: Record<string, string> = { mobile: 'Téléphone', desktop: 'Ordinateur', laptop: 'Ordinateur portable', tablet: 'Tablette' };
const CHANNELS: Record<string, string> = {
  direct: 'Accès direct',
  organicSearch: 'Recherche (Google, Bing…)',
  paidSearch: 'Recherche payante',
  organicSocial: 'Réseaux sociaux',
  paidSocial: 'Réseaux sociaux payants',
  referral: 'Sites référents',
  email: 'E-mail',
  sms: 'SMS',
  organicShopping: 'Comparateurs',
  paidShopping: 'Comparateurs payants',
  organicVideo: 'Vidéo',
  paidVideo: 'Vidéo payante',
  display: 'Display',
  paid: 'Payant (autre)',
  other: 'Autre',
};
const rubric = (r: string) => RUBRICS[r] ?? r;
const siteLink = (path: string) =>
  path ? (
    <Typography.Link href={`${env.NEXT_PUBLIC_SITE_URL}${path}`} target="_blank" rel="noopener noreferrer">
      {path}
    </Typography.Link>
  ) : (
    '(inconnu)'
  );

// ------------------------------------------------------------------ État « non connecté »

const UMAMI_REASONS: Record<string, { title: string; text: string }> = {
  not_configured: { title: 'Mesure d’audience pas encore branchée', text: 'Le service Umami n’est pas configuré sur ce serveur (variable UMAMI_URL). Les leads et conversions restent visibles dans l’onglet Entonnoirs (base Wisal). Mise en service : wisal-deploy, guide « Statistiques ».' },
  no_read_access: { title: 'Lecture des statistiques non autorisée', text: 'La collecte fonctionne, mais l’API n’a pas de clé de lecture Umami (UMAMI_API_KEY, ou UMAMI_USERNAME et UMAMI_PASSWORD) dans Dokploy.' },
  auth_failed: { title: 'Clé Umami refusée', text: 'La clé ou le mot de passe de lecture Umami ne sont plus valides : créez une nouvelle clé d’API dans Umami (Réglages → Clés d’API) et remplacez UMAMI_API_KEY dans Dokploy.' },
  unreachable: { title: 'Umami injoignable', text: 'Le service Umami ne répond pas (arrêté ou en redémarrage). Vérifiez-le dans Dokploy ou avec wisal-doctor.' },
  website_missing: { title: 'Site introuvable dans Umami', text: 'L’identifiant UMAMI_WEBSITE_ID ne correspond à aucun site : videz-le (le site est alors retrouvé ou créé automatiquement) ou corrigez-le.' },
  bad_response: { title: 'Réponse inattendue d’Umami', text: 'Umami a renvoyé une réponse illisible. Réessayez dans un instant ; si cela persiste, vérifiez la version d’Umami (3.x attendue).' },
};

export function NotConnectedState({ state }: { state: NotConnected }) {
  const r = UMAMI_REASONS[state.reason] ?? UMAMI_REASONS.bad_response!;
  return <Alert type={state.reason === 'not_configured' ? 'info' : 'warning'} showIcon title={r.title} description={r.text} />;
}

// ------------------------------------------------------------------ Vue d'ensemble

export function OverviewTab({ range }: { range: Range }) {
  const q = useStats<Overview>('overview', range);
  const d = q.data;
  const series = useSeries(d?.connected ? d.series : [], 'pageviews');
  const prevSeries = useSeries(d?.connected ? d.previousSeries : [], 'pageviews');
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {d && !d.connected && <NotConnectedState state={d} />}
      {d?.connected && (
        <>
          <GridRow gutter={[12, 12]} style={{ marginBottom: 16 }}>
            {[
              { title: 'Visiteurs', value: d.totals.visitors, prev: d.previousTotals?.visitors, tip: 'Visiteurs distincts (sans cookie : estimation par navigateur, renouvelée chaque mois).' },
              { title: 'Visites', value: d.totals.visits, prev: d.previousTotals?.visits },
              { title: 'Pages vues', value: d.totals.pageviews, prev: d.previousTotals?.pageviews },
              { title: 'Taux de rebond', value: d.totals.bounceRate, prev: d.previousTotals?.bounceRate, fmt: (n: number) => `${n.toLocaleString('fr-FR')} %`, invert: true, tip: 'Visites d’une seule page.' },
              { title: 'Durée moyenne', value: d.totals.avgDurationS, prev: d.previousTotals?.avgDurationS, fmt: duration },
              { title: 'En ce moment', value: d.realtime, tip: 'Visiteurs actifs ces 5 dernières minutes.' },
            ].map((k) => (
              <Col key={k.title} xs={12} md={8} xl={4}>
                <StatisticCard
                  style={{ height: '100%' }}
                  statistic={{
                    title: <Muted>{k.tip ? <Tooltip title={k.tip}>{k.title} <InfoCircleOutlined /></Tooltip> : k.title}</Muted>,
                    value: k.fmt ? k.fmt(k.value) : fmtNumber(k.value),
                    description: <Delta value={k.value} previous={k.prev ?? null} invert={k.invert} />,
                  }}
                />
              </Col>
            ))}
          </GridRow>
          <Card title="Pages vues" style={{ marginBottom: 16 }}>
            <LineChart points={series} previous={d.previous ? prevSeries : undefined} unit={d.period.unit} label="Pages vues" />
          </Card>
          <GridRow gutter={[16, 16]}>
            <Col xs={24} lg={12}>
              <Card title="Canaux d’acquisition">
                <BarList rows={d.breakdowns.channels} label="Canal" render={(n) => CHANNELS[n] ?? n} />
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card title="Sites référents">
                <BarList rows={d.breakdowns.sources} label="Source" />
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card title="Pages les plus vues">
                <BarList rows={d.breakdowns.pages} label="Page" valueLabel="Vues" render={siteLink} />
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card title="Pages d’entrée">
                <BarList rows={d.breakdowns.entries} label="Page" valueLabel="Entrées" render={siteLink} />
              </Card>
            </Col>
            <Col xs={24} md={12} lg={8}>
              <Card title="Appareils">
                <BarList rows={d.breakdowns.devices} label="Appareil" render={(n) => DEVICES[n] ?? n} />
              </Card>
            </Col>
            <Col xs={24} md={12} lg={8}>
              <Card title="Pays">
                <BarList rows={d.breakdowns.countries} label="Pays" render={countryName} />
              </Card>
            </Col>
            <Col xs={24} md={12} lg={8}>
              <Card title="Villes">
                <BarList rows={d.breakdowns.cities} label="Ville" />
              </Card>
            </Col>
            <Col xs={24} md={12} lg={8}>
              <Card title="Navigateurs">
                <BarList rows={d.breakdowns.browsers} label="Navigateur" />
              </Card>
            </Col>
            <Col xs={24} md={12} lg={8}>
              <Card title="Systèmes">
                <BarList rows={d.breakdowns.os} label="Système" />
              </Card>
            </Col>
            <Col xs={24} md={12} lg={8}>
              <Card title="Campagnes (utm_campaign)">
                <BarList rows={d.breakdowns.campaigns} label="Campagne" empty="Aucune campagne : ajoutez ?utm_campaign=… à vos liens (réseaux sociaux, e-mails, partenaires)." />
              </Card>
            </Col>
          </GridRow>
        </>
      )}
    </QueryState>
  );
}

// ------------------------------------------------------------------ Entonnoirs

export function FunnelsTab({ range }: { range: Range }) {
  const q = useStats<FunnelsRes>('funnels', range);
  const d = q.data;
  const active = d?.items.filter((i) => i.vues || i.contacts || i.leads || i.conversions) ?? [];
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {d && (
        <>
          {!d.audience.connected && <Alert style={{ marginBottom: 16 }} type="info" showIcon title="Vues et contacts indisponibles" description="La mesure d’audience n’est pas connectée : seuls les leads et conversions (base Wisal) sont affichés." />}
          <Typography.Paragraph style={{ color: BRAND.muted }}>
            Fiches vues et contacts : mesure d’audience. Un visiteur qui refuse la mesure n’y figure pas, mais sa demande est comptée : les taux par rapport aux vues sont donc surestimés. Même visiteur, même page, même moyen de contact : compté une fois par demi-heure. Leads : demandes créées dans la période, hors exemples. Conversions : parmi ces demandes, celles gagnées à ce jour ; pour une commande de fournitures, commande non annulée. Dans Emploi et Laboratoires, une candidature ou un bon de travail compte comme contact sans créer de lead.
          </Typography.Paragraph>
          {active.length === 0 ? (
            <Empty description="Aucune activité sur la période" />
          ) : (
            <GridRow gutter={[16, 16]}>
              {active.map((i) => (
                <Col key={i.rubrique} xs={24} md={12} xl={8}>
                  <Card title={rubric(i.rubrique)} extra={<Tooltip title="Leads / fiches vues">{pct(i.tauxLead)}</Tooltip>}>
                    <FunnelBars steps={[{ label: 'Fiches vues', value: i.vues }, { label: 'Contacts', value: i.contacts }, { label: 'Leads', value: i.leads }, { label: 'Conversions', value: i.conversions }]} />
                  </Card>
                </Col>
              ))}
            </GridRow>
          )}
          <Table
            style={{ marginTop: 16 }}
            size="small"
            rowKey="rubrique"
            pagination={false}
            scroll={{ x: 640 }}
            dataSource={d.items}
            columns={[
              { title: 'Rubrique', dataIndex: 'rubrique', render: rubric },
              { title: 'Fiches vues', dataIndex: 'vues', align: 'right', render: fmtNumber, sorter: (a, b) => a.vues - b.vues },
              { title: 'Contacts', dataIndex: 'contacts', align: 'right', render: fmtNumber, sorter: (a, b) => a.contacts - b.contacts },
              { title: 'Taux de contact', dataIndex: 'tauxContact', align: 'right', render: (v: number | null) => pct(v) },
              { title: 'Leads', dataIndex: 'leads', align: 'right', render: fmtNumber, sorter: (a, b) => a.leads - b.leads, defaultSortOrder: 'descend' },
              { title: 'Conversions', dataIndex: 'conversions', align: 'right', render: fmtNumber, sorter: (a, b) => a.conversions - b.conversions },
              { title: 'Leads → conversions', dataIndex: 'tauxConversion', align: 'right', render: (v: number | null) => pct(v) },
            ]}
          />
        </>
      )}
    </QueryState>
  );
}

// ------------------------------------------------------------------ Projet de cabinet

/** Projets créés par les praticiens et étapes où ils avancent : base Wisal, aucun montant, aucun nom. */
export function ProjectsTab({ range }: { range: Range }) {
  const q = useStats<FunnelsRes>('funnels', range);
  const p = q.data?.projets;
  const steps = (rows: { etape: string; nombre: number }[]) => rows.map((r) => ({ name: r.etape, value: r.nombre }));
  const stepName = (k: string) => CABINET_STEPS[k] ?? k;
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {q.data && !p && <Alert type="info" showIcon title="Projets de cabinet" description={NOT_YET} />}
      {p && (
        <>
          <GridRow gutter={[12, 12]} style={{ marginBottom: 16 }}>
            <Col xs={24} md={12}>
              <StatisticCard style={{ height: '100%' }} statistic={{ title: <Muted>Projets créés sur la période</Muted>, value: fmtNumber(p.crees), description: <Muted>{p.parType.map((t) => `${CABINET_KINDS[t.type] ?? t.type} : ${fmtNumber(t.nombre)}`).join(' · ') || 'Aucun'}</Muted> }} />
            </Col>
            <Col xs={24} md={12}>
              <StatisticCard style={{ height: '100%' }} statistic={{ title: <Muted>Projets sans activité aujourd’hui</Muted>, value: fmtNumber(p.abandon.projets), description: <Muted>Projets actifs, rien depuis plus de {p.abandon.jours} jours. Ne dépend pas de la période.</Muted> }} />
            </Col>
          </GridRow>
          <GridRow gutter={[16, 16]}>
            <Col xs={24} lg={12}>
              <Card title="Étapes commencées sur la période">
                <Typography.Paragraph style={{ color: BRAND.muted, fontSize: 13 }}>
                  Une étape commence une seule fois par projet : première demande rattachée, premier élément gardé, ou étape marquée en cours, bloquée ou terminée. Une démarche antérieure au projet compte au jour de sa création.
                </Typography.Paragraph>
                <BarList rows={steps(p.etapesCommencees)} label="Étape" valueLabel="Projets" render={stepName} />
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card title="Où les projets s’arrêtent">
                <Typography.Paragraph style={{ color: BRAND.muted, fontSize: 13 }}>
                  Étapes commencées mais ni terminées ni écartées, dans les projets sans activité aujourd’hui. Un projet arrêté sur deux étapes compte dans les deux.
                </Typography.Paragraph>
                <BarList rows={steps(p.abandon.etapes)} label="Étape" valueLabel="Projets" render={stepName} />
              </Card>
            </Col>
          </GridRow>
        </>
      )}
    </QueryState>
  );
}

// ------------------------------------------------------------------ Contenus

export function ContentTab({ range }: { range: Range }) {
  const q = useStats<ContentRes>('content', range);
  const d = q.data;
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {d && !d.connected && <NotConnectedState state={d} />}
      {d?.connected && (
        <GridRow gutter={[16, 16]}>
          <Col xs={24} lg={12}>
            <Card title="Fiches les plus consultées">
              <BarList rows={d.fiches} label="Fiche" valueLabel="Vues" max={15} render={siteLink} />
            </Card>
          </Col>
          <Col xs={24} lg={12}>
            <Card title="Fiches consultées par rubrique">
              <BarList rows={d.fichesRubrique} label="Rubrique" valueLabel="Vues" render={rubric} />
            </Card>
          </Col>
          <Col xs={24} lg={12}>
            <Card title="Toutes les pages">
              <BarList rows={d.pages} label="Page" valueLabel="Vues" max={15} render={siteLink} />
            </Card>
          </Col>
          <Col xs={24} lg={12}>
            <Card title="Pages de sortie" extra={<Tooltip title="Dernière page vue avant de quitter le site : une page de fiche ou de formulaire très présente ici mérite d’être revue.">?</Tooltip>}>
              <BarList rows={d.exits} label="Page" valueLabel="Sorties" render={siteLink} />
            </Card>
          </Col>
        </GridRow>
      )}
    </QueryState>
  );
}

// ------------------------------------------------------------------ Événements

export function EventsTab({ range }: { range: Range }) {
  const q = useStats<EventsRes>('events', range);
  const d = q.data;
  // Définition de chaque évènement : celle du plan de marquage de l'API, seule source
  const catalog = useStatus().data?.catalog;
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {d && !d.connected && <NotConnectedState state={d} />}
      {d?.connected && (
        <>
          <Typography.Paragraph style={{ color: BRAND.muted }}>
            Chaque ligne compte des gestes, pas des personnes. Une même demande peut produire plusieurs évènements (contact, devis demandé, demande envoyée) : ne les additionnez pas.
          </Typography.Paragraph>
          <Table
            size="small"
            rowKey="key"
            pagination={false}
            scroll={{ x: 560 }}
            dataSource={d.items}
            columns={[
              {
                title: 'Événement',
                dataIndex: 'label',
                render: (l: string, r) => (
                  <span>
                    {l} <Typography.Text style={{ color: BRAND.muted, fontSize: 12 }}>({r.key})</Typography.Text> {r.disabled && <Pill>coupé</Pill>}
                    <span style={{ display: 'block', color: BRAND.muted, fontSize: 12 }}>{catalog?.find((c) => c.key === r.key)?.description}</span>
                  </span>
                ),
              },
              { title: 'Source', dataIndex: 'source', render: (s: string) => (s === 'server' ? <Pill tone="info">API (fiable)</Pill> : s === 'client' ? <Pill>Site</Pill> : <Pill tone="alerte">hors plan</Pill>), filters: [{ text: 'Site', value: 'client' }, { text: 'API', value: 'server' }], onFilter: (v, r) => r.source === v },
              { title: 'Nombre', dataIndex: 'count', align: 'right', render: fmtNumber, sorter: (a, b) => a.count - b.count, defaultSortOrder: 'descend' },
              { title: 'Évolution', key: 'delta', align: 'right', render: (_: unknown, r) => <Delta value={r.count} previous={r.previous} /> },
            ]}
          />
        </>
      )}
    </QueryState>
  );
}

// ------------------------------------------------------------------ Recherche interne

export function SearchTab({ range }: { range: Range }) {
  const q = useStats<SearchRes>('search', range);
  const d = q.data;
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {d && !d.connected && <NotConnectedState state={d} />}
      {d?.connected && (
        <>
          <GridRow gutter={[12, 12]} style={{ marginBottom: 16 }}>
            <Col xs={12} md={8}>
              <StatisticCard statistic={{ title: <Muted>{'Recherches'}</Muted>, value: fmtNumber(d.total) }} />
            </Col>
            <Col xs={12} md={8}>
              <StatisticCard statistic={{ title: <Muted>{'Sans résultat'}</Muted>, value: fmtNumber(d.sansResultat) }} />
            </Col>
            <Col xs={24} md={8}>
              <StatisticCard statistic={{ title: <Muted>{'Part sans résultat'}</Muted>, value: pct(d.tauxSansResultat) }} />
            </Col>
          </GridRow>
          <Typography.Paragraph style={{ color: BRAND.muted }}>
            Une recherche est comptée à chaque changement de filtre : ce sont des essais, pas des visiteurs.{d.seuilTermes ? ` Un terme cherché moins de ${d.seuilTermes} fois compte dans les totaux mais n’est pas affiché : il peut contenir un nom.` : ''}
          </Typography.Paragraph>
          <GridRow gutter={[16, 16]}>
            <Col xs={24} lg={12}>
              <Card title="Recherches sans résultat" extra={<Pill tone="alerte">opportunités</Pill>}>
                <Typography.Paragraph style={{ color: BRAND.muted, fontSize: 13 }}>
                  Ce que cherchent les visiteurs sans le trouver : annonces à solliciter auprès des partenaires, guide ou page ville à rédiger, mot à ajouter aux tags.
                </Typography.Paragraph>
                <BarList rows={d.termesSansResultat} label="Terme" valueLabel="Recherches" max={20} empty="Aucune recherche sans résultat sur la période." />
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card title="Termes les plus recherchés">
                <BarList rows={d.termes} label="Terme" valueLabel="Recherches" max={20} />
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card title="Recherches par rubrique">
                <BarList rows={d.parRubrique} label="Rubrique" valueLabel="Recherches" render={rubric} />
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card title="Filtres utilisés">
                <BarList rows={d.filtres} label="Combinaison de filtres" valueLabel="Recherches" />
              </Card>
            </Col>
          </GridRow>
        </>
      )}
    </QueryState>
  );
}

// ------------------------------------------------------------------ Performances (Core Web Vitals)

const VITALS: Record<VitalKey, { label: string; help: string; fmt: (v: number) => string }> = {
  lcp: { label: 'LCP — affichage du contenu principal', help: 'Temps d’affichage du plus grand élément (photo, titre). Bon : ≤ 2,5 s.', fmt: (v) => `${(v / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} s` },
  inp: { label: 'INP — réactivité', help: 'Délai de réaction aux clics et saisies. Bon : ≤ 200 ms.', fmt: (v) => `${Math.round(v)} ms` },
  cls: { label: 'CLS — stabilité visuelle', help: 'Décalages de mise en page pendant le chargement. Bon : ≤ 0,1.', fmt: (v) => v.toLocaleString('fr-FR', { maximumFractionDigits: 3 }) },
  fcp: { label: 'FCP — premier affichage', help: 'Premier texte ou image affiché. Bon : ≤ 1,8 s.', fmt: (v) => `${(v / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} s` },
  ttfb: { label: 'TTFB — réponse du serveur', help: 'Délai avant le premier octet. Bon : ≤ 0,8 s.', fmt: (v) => `${Math.round(v)} ms` },
};

export function VitalsTab({ range }: { range: Range }) {
  const q = useStats<VitalsRes>('vitals', range);
  const d = q.data;
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {d && !d.connected && <NotConnectedState state={d} />}
      {d?.connected && (
        <>
          <Typography.Paragraph style={{ color: BRAND.muted }}>
            Mesures réelles des visiteurs (75ᵉ centile, comme Google pour le classement) sur {fmtNumber(d.samples)} pages mesurées. Seuils officiels web.dev.
          </Typography.Paragraph>
          {d.samples === 0 ? (
            <Empty description="Aucune mesure sur la période" />
          ) : (
            <GridRow gutter={[12, 12]} style={{ marginBottom: 16 }}>
              {d.metrics.map((m) => (
                <Col key={m.key} xs={24} sm={12} xl={8}>
                  <Card size="small">
                    <Tooltip title={VITALS[m.key].help}>
                      <Typography.Text style={{ color: BRAND.muted }}>{VITALS[m.key].label} <InfoCircleOutlined /></Typography.Text>
                    </Tooltip>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 6 }}>
                      <span style={{ fontSize: 26, fontWeight: 600, color: BRAND.navy }}>{VITALS[m.key].fmt(m.p75)}</span>
                      <NoteTag note={m.note} />
                    </div>
                    <Typography.Text style={{ color: BRAND.muted, fontSize: 12 }}>
                      médiane {VITALS[m.key].fmt(m.p50)} · 95ᵉ centile {VITALS[m.key].fmt(m.p95)}
                    </Typography.Text>
                  </Card>
                </Col>
              ))}
            </GridRow>
          )}
          <GridRow gutter={[16, 16]}>
            <Col xs={24} lg={16}>
              <Card title="Pages les plus lentes (LCP)">
                <Table
                  size="small"
                  rowKey="name"
                  pagination={false}
                  scroll={{ x: 480 }}
                  dataSource={d.pagesLcp}
                  locale={{ emptyText: 'Aucune mesure' }}
                  columns={[
                    { title: 'Page', dataIndex: 'name', render: siteLink, ellipsis: true },
                    { title: 'LCP (p75)', dataIndex: 'p75', align: 'right', render: (v: number) => VITALS.lcp.fmt(v) },
                    { title: 'Note', dataIndex: 'note', render: (n) => <NoteTag note={n} /> },
                    { title: 'Mesures', dataIndex: 'count', align: 'right', render: fmtNumber },
                  ]}
                />
              </Card>
            </Col>
            <Col xs={24} lg={8}>
              <Card title="LCP par appareil">
                {d.devicesLcp.length ? (
                  <Descriptions column={1} size="small" items={d.devicesLcp.map((r) => ({ key: r.name, label: <span style={{ color: BRAND.ink }}>{DEVICES[r.name] ?? r.name}</span>, children: <span>{VITALS.lcp.fmt(r.p75)} <NoteTag note={r.note} /></span> }))} />
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
                )}
              </Card>
            </Col>
          </GridRow>
        </>
      )}
    </QueryState>
  );
}

// ------------------------------------------------------------------ Référencement (Search Console)

const SC_REASONS: Record<string, string> = {
  invalid_credentials: 'La clé JSON collée dans Dokploy (GOOGLE_SEARCH_CONSOLE_CREDENTIALS) est illisible ou incomplète : recopiez le fichier JSON entier du compte de service.',
  auth_failed: 'Google refuse la clé du compte de service (clé supprimée ou désactivée) : créez une nouvelle clé JSON et remplacez-la dans Dokploy.',
  no_access: 'Le compte de service n’a pas accès à la propriété Search Console : ajoutez son adresse comme utilisateur (étape 4 ci-dessous), puis actualisez.',
  unreachable: 'Google Search Console ne répond pas pour l’instant. Réessayez plus tard.',
  bad_response: 'Réponse inattendue de Google. Réessayez plus tard.',
};

export function SearchConsoleGuide({ serviceAccount, current = 0 }: { serviceAccount?: string | null; current?: number }) {
  return (
    <Steps
      direction="vertical"
      size="small"
      current={current}
      items={[
        { title: 'Créer la propriété wisal.ma', description: 'search.google.com/search-console → Ajouter une propriété → « Domaine » : wisal.ma. Copier l’enregistrement TXT proposé dans Cloudflare (DNS de wisal.ma), puis « Valider ».' },
        { title: 'Envoyer le plan du site', description: 'Dans la propriété : Sitemaps → ajouter https://wisal.ma/sitemap.xml.' },
        { title: 'Créer un compte de service Google', description: 'console.cloud.google.com (projet Wisal) → API et services → activer « Google Search Console API » ; puis IAM → Comptes de service → Créer (nom : wisal-statistiques, aucun rôle) → Clés → Ajouter une clé → JSON (le fichier se télécharge).' },
        { title: 'Donner l’accès au compte de service', description: `Search Console → Paramètres → Utilisateurs et autorisations → Ajouter un utilisateur : ${serviceAccount ?? 'l’adresse « client_email » du fichier JSON (…@….iam.gserviceaccount.com)'} ; autorisation « Restreint » (lecture).` },
        { title: 'Coller la clé dans Dokploy', description: 'Dokploy → application Wisal → Environment : GOOGLE_SEARCH_CONSOLE_CREDENTIALS = contenu complet du fichier JSON (sur une ligne, ou encodé en base64), puis « Deploy ». Ne jamais l’envoyer par e-mail ou dans une discussion ; supprimer le fichier téléchargé ensuite.' },
      ]}
    />
  );
}

export function SearchConsoleTab({ range }: { range: Range }) {
  const q = useStats<SearchConsoleRes>('search-console', range);
  const d = q.data;
  const clicks = useSeries(d?.connected ? d.series : [], 'clicks');
  if (q.isPending) return <Skeleton active />;
  return (
    <QueryState isPending={false} error={q.error}>
      {d && !d.connected && (
        <GridRow gutter={[16, 16]}>
          <Col xs={24} lg={10}>
            <Alert
              type={d.reason === 'not_configured' ? 'info' : 'warning'}
              showIcon
              title={d.reason === 'not_configured' ? 'Google Search Console non connectée' : 'Connexion à Search Console impossible'}
              description={d.reason === 'not_configured' ? 'Connectez Search Console pour suivre les clics, impressions, positions et l’indexation de wisal.ma dans Google. Cinq étapes, une seule fois.' : (SC_REASONS[d.reason] ?? SC_REASONS.bad_response)}
            />
          </Col>
          <Col xs={24} lg={14}>
            <Card title="Connecter Search Console">
              <SearchConsoleGuide serviceAccount={d.serviceAccount} current={d.reason === 'no_access' ? 3 : 0} />
            </Card>
          </Col>
        </GridRow>
      )}
      {d?.connected && (
        <>
          <Typography.Paragraph style={{ color: BRAND.muted }}>
            Propriété <strong>{d.siteUrl}</strong> · données consolidées de Google (2 à 3 jours de décalage) · compte {d.serviceAccount}
          </Typography.Paragraph>
          <GridRow gutter={[12, 12]} style={{ marginBottom: 16 }}>
            {[
              { title: 'Clics', v: d.totals.clicks, p: d.previousTotals?.clicks, f: fmtNumber },
              { title: 'Impressions', v: d.totals.impressions, p: d.previousTotals?.impressions, f: fmtNumber },
              { title: 'CTR moyen', v: d.totals.ctr, p: d.previousTotals?.ctr, f: (n: number) => pct(n) },
              { title: 'Position moyenne', v: d.totals.position, p: d.previousTotals?.position, f: (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 }), invert: true },
            ].map((k) => (
              <Col key={k.title} xs={12} xl={6}>
                <StatisticCard style={{ height: '100%' }} statistic={{ title: <Muted>{k.title}</Muted>, value: k.f(k.v), description: <Delta value={k.v} previous={k.p ?? null} invert={k.invert} /> }} />
              </Col>
            ))}
          </GridRow>
          <Card title="Clics depuis Google" style={{ marginBottom: 16 }}>
            <LineChart points={clicks} unit="day" label="Clics" />
          </Card>
          <GridRow gutter={[16, 16]}>
            {(['queries', 'pages'] as const).map((k) => (
              <Col key={k} xs={24} xl={12}>
                <Card title={k === 'queries' ? 'Requêtes Google' : 'Pages dans Google'}>
                  <Table
                    size="small"
                    rowKey="key"
                    pagination={{ pageSize: 10, showSizeChanger: false }}
                    scroll={{ x: 520 }}
                    dataSource={d[k]}
                    locale={{ emptyText: 'Aucune donnée' }}
                    columns={[
                      { title: k === 'queries' ? 'Requête' : 'Page', dataIndex: 'key', ellipsis: true, render: (v: string) => (k === 'pages' ? <Typography.Link href={v} target="_blank" rel="noopener noreferrer">{v.replace(/^https?:\/\/[^/]+/, '') || '/'}</Typography.Link> : v) },
                      { title: 'Clics', dataIndex: 'clicks', align: 'right', render: fmtNumber, sorter: (a, b) => a.clicks - b.clicks, defaultSortOrder: 'descend' },
                      { title: 'Impressions', dataIndex: 'impressions', align: 'right', render: fmtNumber, sorter: (a, b) => a.impressions - b.impressions },
                      { title: 'CTR', dataIndex: 'ctr', align: 'right', render: (v: number) => pct(v), sorter: (a, b) => a.ctr - b.ctr },
                      { title: 'Position', dataIndex: 'position', align: 'right', render: (v: number) => v.toLocaleString('fr-FR'), sorter: (a, b) => a.position - b.position },
                    ]}
                  />
                </Card>
              </Col>
            ))}
            <Col xs={24} xl={12}>
              <Card title="Plans du site" extra={<Pill tone={d.sitemaps.some((s) => s.errors) ? 'erreur' : 'bon'}>{d.sitemaps.reduce((n, s) => n + s.errors, 0)} erreur(s)</Pill>}>
                <Table
                  size="small"
                  rowKey="path"
                  pagination={false}
                  scroll={{ x: 480 }}
                  dataSource={d.sitemaps}
                  locale={{ emptyText: 'Aucun plan du site envoyé : ajoutez https://wisal.ma/sitemap.xml dans Search Console.' }}
                  columns={[
                    { title: 'Plan', dataIndex: 'path', ellipsis: true },
                    { title: 'URL envoyées', dataIndex: 'submitted', align: 'right', render: fmtNumber },
                    { title: 'Erreurs', dataIndex: 'errors', align: 'right' },
                    { title: 'Avertissements', dataIndex: 'warnings', align: 'right' },
                    { title: 'Dernière lecture', dataIndex: 'lastDownloaded', render: fmtDateTime },
                  ]}
                />
              </Card>
            </Col>
            <Col xs={24} xl={12}>
              <Card title="Indexation des pages principales" extra={<span><Pill tone="bon">{d.indexed} indexée(s)</Pill><Pill tone={d.notIndexed ? 'alerte' : 'neutre'}>{d.notIndexed} à vérifier</Pill></span>}>
                <Table
                  size="small"
                  rowKey="url"
                  pagination={{ pageSize: 10, showSizeChanger: false }}
                  scroll={{ x: 480 }}
                  dataSource={d.inspections}
                  locale={{ emptyText: 'Aucune page inspectée' }}
                  columns={[
                    { title: 'Page', dataIndex: 'url', ellipsis: true, render: (v: string) => v.replace(/^https?:\/\/[^/]+/, '') || '/' },
                    { title: 'État', dataIndex: 'verdict', render: (v: string) => (v === 'PASS' ? <Pill tone="bon">Indexée</Pill> : v === 'NEUTRAL' ? <Pill>Exclue</Pill> : <Pill tone="alerte">{v === 'FAIL' ? 'Erreur' : 'À vérifier'}</Pill>) },
                    { title: 'Détail Google', dataIndex: 'coverageState', ellipsis: true },
                    { title: 'Exploration', dataIndex: 'lastCrawlTime', render: fmtDateTime },
                  ]}
                />
              </Card>
            </Col>
          </GridRow>
        </>
      )}
    </QueryState>
  );
}
