'use client';

import { StatisticCard } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { useQuery } from '@tanstack/react-query';
import { Alert, Card, Col, List, Row, Tag, Typography } from 'antd';
import Link from 'next/link';
import { FirstResponseCard, fmtBusinessMinutes, PartnerResponsesCard } from '@/components/crm/first-response';
import { NotificationWarnings, useWarningsPending } from '@/components/notification-warnings';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { fmtNumber } from '@/lib/format';
import { LEAD_RUBRICS } from '@/lib/labels';
import { canOpen, permissionsOf } from '@/lib/permissions';
import { useMe } from '@/lib/session';
import type { LeadStats, Overview } from '@/lib/types';

export default function Dashboard() {
  const { data: me } = useMe();
  const perms = permissionsOf(me);
  const overview = useQuery({ queryKey: ['overview'], refetchInterval: 60_000, queryFn: () => api<Overview>('/api/admin/overview') });
  const stats = useQuery({ queryKey: ['crm-stats'], retry: false, queryFn: () => api<LeadStats>('/api/admin/crm/stats') });
  const warningsPending = useWarningsPending();
  const loading = overview.isPending || warningsPending;
  const o = overview.data;
  const review = o
    ? [
        { label: 'Annonces à modérer', n: o.toReview.listings, href: '/moderation/annonces' },
        { label: 'Signalements ouverts', n: o.toReview.reports, href: '/moderation/signalements' },
        { label: 'Praticiens à vérifier', n: o.toReview.practitioners, href: '/verifications' },
        { label: 'Structures à valider', n: o.toReview.organizations, href: '/verifications?onglet=organisations' },
        { label: 'Reventes d’équipement à vérifier', n: o.toReview.resales, href: '/equip/produits?statut=pending_review' },
        { label: 'Demandes de dossier (cessions)', n: o.toReview.accessRequests, href: '/transfer' },
      ]
    : [];
  return (
    <PageContainer title="Tableau de bord">
      {!loading && <NotificationWarnings />}
      <QueryState isPending={loading} error={overview.error}>
        {o && (
          <>
            {o.leads.overdue > 0 && (
              <Alert
                type="error"
                showIcon
                style={{ marginBottom: 16 }}
                title={`${o.leads.overdue} demande${o.leads.overdue > 1 ? 's' : ''} sans rappel dans le délai`}
                action={<Link href="/crm/liste?overdue=1">Voir</Link>}
              />
            )}
            {/* Grille (et non un groupe en ligne) : cartes de même hauteur, 2 par ligne sur mobile sans débordement */}
            <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
              <Col xs={12} md={8} xl={4}>
                <StatisticCard style={{ height: '100%' }} statistic={{ title: 'Demandes aujourd’hui', value: o.leads.today }} />
              </Col>
              <Col xs={12} md={8} xl={4}>
                <StatisticCard style={{ height: '100%' }} statistic={{ title: 'Demandes sur 7 jours', value: o.leads.last7Days }} />
              </Col>
              <Col xs={12} md={8} xl={4}>
                <StatisticCard style={{ height: '100%' }} statistic={{ title: 'Demandes ouvertes', value: o.leads.open, description: <Link href="/crm">Pipeline</Link> }} />
              </Col>
              <Col xs={12} md={8} xl={4}>
                <StatisticCard style={{ height: '100%' }} statistic={{ title: 'Non attribuées', value: o.leads.unassigned, status: o.leads.unassigned ? 'warning' : 'default', description: o.leads.unassigned ? <Link href="/crm/liste?assignee=none">Attribuer</Link> : undefined }} />
              </Col>
              <Col xs={12} md={8} xl={4}>
                <StatisticCard style={{ height: '100%' }} statistic={{ title: 'Annonces en ligne', value: o.listingsLive }} />
              </Col>
              <Col xs={12} md={8} xl={4}>
                <StatisticCard style={{ height: '100%' }} statistic={{ title: 'Inscrits (7 j)', value: o.users.new7Days, description: `${fmtNumber(o.users.total)} au total` }} />
              </Col>
            </Row>
            <Row gutter={[16, 16]}>
              <Col xs={24} lg={10}>
                <Card title="À traiter">
                  <List
                    dataSource={review}
                    renderItem={(r) => (
                      <List.Item extra={<Tag color={r.n ? 'blue' : 'default'}>{r.n}</Tag>}>
                        {canOpen(r.href.split('?')[0]!, perms) ? <Link href={r.href}>{r.label}</Link> : r.label}
                      </List.Item>
                    )}
                  />
                </Card>
              </Col>
              <Col xs={24} lg={14}>
                <Card title="CRM — 30 derniers jours">
                  {stats.data ? (
                    <>
                      <Row gutter={16}>
                        <Col span={8}>
                          <Typography.Text type="secondary">Première réponse dans le délai</Typography.Text>
                          <div style={{ fontSize: 26, fontWeight: 700 }}>{stats.data.slaRate === null ? '—' : `${stats.data.slaRate} %`}</div>
                        </Col>
                        <Col span={8}>
                          <Typography.Text type="secondary">Première réponse en moyenne</Typography.Text>
                          <div style={{ fontSize: 26, fontWeight: 700 }}>{stats.data.avgFirstContactMinutes === null ? '—' : fmtBusinessMinutes(stats.data.avgFirstContactMinutes)}</div>
                        </Col>
                        <Col span={8}>
                          <Typography.Text type="secondary">Conversion</Typography.Text>
                          <div style={{ fontSize: 26, fontWeight: 700 }}>{stats.data.conversionRate === null ? '—' : `${stats.data.conversionRate} %`}</div>
                        </Col>
                      </Row>
                      <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '12px 0 0' }}>
                        Demandes créées sur 30 jours, hors exemples. Première réponse : premier appel, e-mail ou WhatsApp noté par l’équipe, en heures ouvrées. Conversion : demandes gagnées parmi celles qui sont closes, hors motifs exclus dans Configuration.
                      </Typography.Paragraph>
                      <Row gutter={16} style={{ marginTop: 16 }}>
                        <Col xs={24} md={12}>
                          <Typography.Title level={5}>Par rubrique</Typography.Title>
                          <List size="small" dataSource={stats.data.byRubric} renderItem={(r) => <List.Item extra={<Tag>{fmtNumber(r.n)}</Tag>}>{LEAD_RUBRICS[r.rubric] ?? r.rubric}</List.Item>} locale={{ emptyText: 'Aucune demande' }} />
                        </Col>
                        <Col xs={24} md={12}>
                          <Typography.Title level={5}>Par source (lien de campagne)</Typography.Title>
                          <List size="small" dataSource={stats.data.bySource} renderItem={(r) => <List.Item extra={<Tag>{fmtNumber(r.n)}</Tag>}>{r.source === 'direct' ? 'Accès direct' : `Campagne « ${r.source} »`}</List.Item>} locale={{ emptyText: 'Aucune demande' }} />
                        </Col>
                      </Row>
                    </>
                  ) : (
                    <Typography.Text type="secondary">{stats.error ? 'Statistiques réservées aux responsables CRM.' : 'Chargement…'}</Typography.Text>
                  )}
                </Card>
              </Col>
              {/* Promesse « Réponse sous 2 h ouvrées » : affichée aux responsables CRM (même droit que les statistiques) */}
              {stats.data && (
                <Col xs={24}>
                  <FirstResponseCard />
                </Col>
              )}
              {stats.data?.partnerResponses && (
                <Col xs={24}>
                  <PartnerResponsesCard data={stats.data.partnerResponses} />
                </Col>
              )}
            </Row>
          </>
        )}
      </QueryState>
    </PageContainer>
  );
}
