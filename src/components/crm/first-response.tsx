'use client';

import { useQuery } from '@tanstack/react-query';
import { Card, Col, Row, Segmented, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { api } from '@/lib/api';
import { fmtNumber } from '@/lib/format';
import { LEAD_RUBRICS } from '@/lib/labels';
import type { FirstResponseGroup, Lead, LeadStats } from '@/lib/types';

/**
 * Délai de première réponse (API du 22/12/2026) : minutes ouvrées entre la création d'une demande et le premier appel,
 * e-mail ou WhatsApp enregistré par l'équipe. Heures ouvrées et objectif réglés dans Paramètres → CRM.
 */

/** Durée en minutes ouvrées, lisible : « 45 min », « 1 h 30 », « 3 h ». */
export function fmtBusinessMinutes(min: number | null | undefined): string {
  if (min === null || min === undefined) return '—';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Pastille du délai d'une demande (liste et fiche). Rien si l'API ne fournit pas encore le champ. */
export function FirstResponseTag({ lead }: { lead: Pick<Lead, 'firstResponseMinutes' | 'firstResponseOnTime'> }) {
  if (lead.firstResponseMinutes === undefined) return <>—</>;
  if (lead.firstResponseMinutes === null) return <Tag>Sans réponse</Tag>;
  return (
    <Tag color={lead.firstResponseOnTime ? 'success' : 'warning'} data-testid="first-response">
      {fmtBusinessMinutes(lead.firstResponseMinutes)}
    </Tag>
  );
}

/** Message affiché à la place des chiffres quand l'échantillon est trop petit. */
export function sampleMessage(g: Pick<FirstResponseGroup, 'responded' | 'rateBase'>, minSample: number): string {
  return `Pas assez de demandes pour un chiffre fiable : ${g.responded} réponse${g.responded > 1 ? 's' : ''} sur la période, ${minSample} au minimum.`;
}

const PERIODS = [
  { value: 7, label: '7 jours' },
  { value: 30, label: '30 jours' },
  { value: 90, label: '90 jours' },
];

type Row = FirstResponseGroup & { key: string; label: string };

/** Carte « Délai de première réponse » des statistiques CRM : médiane, 90e centile, part dans l'objectif. */
export function FirstResponseCard() {
  const [days, setDays] = useState(30);
  const q = useQuery({
    queryKey: ['crm-stats', 'first-response', days],
    retry: false,
    queryFn: () => {
      const to = new Date();
      const from = new Date(to.getTime() - days * 24 * 3600_000);
      return api<LeadStats>('/api/admin/crm/stats', { query: { from: from.toISOString(), to: to.toISOString() } });
    },
  });
  const fr = q.data?.firstResponse;
  const target = fr ? fmtBusinessMinutes(fr.targetMinutes) : '2 h';
  const cell = (g: FirstResponseGroup, v: number | null, fmt: (n: number) => string) => (g.sufficient && v !== null ? fmt(v) : <Typography.Text type="secondary">—</Typography.Text>);
  const rows: Row[] = fr
    ? [
        ...fr.byRubric.map((g) => ({ ...g, key: `r-${g.rubric}`, label: LEAD_RUBRICS[g.rubric] ?? g.rubric })),
        ...fr.bySource.map((g) => ({ ...g, key: `s-${g.source}`, label: g.source === 'direct' ? 'Source : accès direct' : `Source : campagne « ${g.source} »` })),
      ]
    : [];
  return (
    <Card
      title="Délai de première réponse"
      extra={<Segmented size="small" value={days} onChange={(v) => setDays(Number(v))} options={PERIODS} />}
      data-testid="first-response-card"
    >
      {!fr ? (
        <Typography.Text type="secondary">{q.error ? 'Statistiques réservées aux responsables CRM.' : q.data ? 'Indicateur indisponible sur cette version de l’API.' : 'Chargement…'}</Typography.Text>
      ) : (
        <>
          <Typography.Paragraph type="secondary">
            En heures ouvrées, de la création de la demande au premier appel, e-mail ou WhatsApp enregistré par l’équipe. Objectif : {target}.
          </Typography.Paragraph>
          {fr.sufficient ? (
            <Row gutter={16}>
              <Col span={8}>
                <Typography.Text type="secondary">Médiane</Typography.Text>
                <div style={{ fontSize: 26, fontWeight: 700 }}>{fmtBusinessMinutes(fr.medianMinutes)}</div>
              </Col>
              <Col span={8}>
                <Typography.Text type="secondary">9 demandes sur 10 en moins de</Typography.Text>
                <div style={{ fontSize: 26, fontWeight: 700 }}>{fmtBusinessMinutes(fr.p90Minutes)}</div>
              </Col>
              <Col span={8}>
                <Typography.Text type="secondary">Réponse en {target} au plus</Typography.Text>
                <div style={{ fontSize: 26, fontWeight: 700 }} data-testid="first-response-rate">
                  {fr.withinTargetRate === null ? '—' : `${fr.withinTargetRate} %`}
                </div>
              </Col>
            </Row>
          ) : (
            <Typography.Paragraph data-testid="first-response-insufficient">{sampleMessage(fr, fr.minSample)}</Typography.Paragraph>
          )}
          <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginTop: 12 }}>
            {fmtNumber(fr.leads)} demande{fr.leads > 1 ? 's' : ''} · {fmtNumber(fr.responded)} avec réponse · {fmtNumber(fr.missed)} sans réponse hors délai · {fmtNumber(fr.pending)} en attente dans le délai ·{' '}
            {fmtNumber(fr.closedWithoutResponse)} clôturée{fr.closedWithoutResponse > 1 ? 's' : ''} sans réponse (non comptée{fr.closedWithoutResponse > 1 ? 's' : ''})
          </Typography.Paragraph>
          {rows.length > 0 && (
            <Table<Row>
              size="small"
              pagination={false}
              rowKey="key"
              dataSource={rows}
              scroll={{ x: 520 }}
              columns={[
                { title: 'Rubrique ou source', dataIndex: 'label' },
                { title: 'Demandes', dataIndex: 'leads', align: 'right', render: (n: number) => fmtNumber(n) },
                { title: 'Médiane', align: 'right', render: (_, g) => cell(g, g.medianMinutes, fmtBusinessMinutes) },
                { title: '90e centile', align: 'right', render: (_, g) => cell(g, g.p90Minutes, fmtBusinessMinutes) },
                { title: `En ${target} au plus`, align: 'right', render: (_, g) => cell(g, g.withinTargetRate, (n) => `${n} %`) },
              ]}
              footer={() => <Typography.Text type="secondary" style={{ fontSize: 12 }}>« — » : moins de {fr.minSample} demandes, pas de chiffre affiché.</Typography.Text>}
            />
          )}
        </>
      )}
    </Card>
  );
}

/** Qui répond, sur 30 jours : les professionnels répondent dans Wisal, les partenaires hors de Wisal. */
export function PartnerResponsesCard({ data: d }: { data: NonNullable<LeadStats['partnerResponses']> }) {
  const rate = (r: number | null) => (r === null ? '—' : `${r} %`);
  const block = (title: string, value: number | null, detail: string, note: string) => (
    <Col xs={24} md={12}>
      <Typography.Text type="secondary">{title}</Typography.Text>
      <div style={{ fontSize: 26, fontWeight: 700 }}>{rate(value)}</div>
      <div>{detail}</div>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{note}</Typography.Text>
    </Col>
  );
  return (
    <Card title="Réponses des professionnels et des partenaires" data-testid="partner-responses">
      <Row gutter={[16, 16]}>
        {block(
          'Professionnels (aménagement, travaux)',
          d.professionals.rate,
          `${fmtNumber(d.professionals.sent)} transmissions · ${fmtNumber(d.professionals.viewed)} lues · ${fmtNumber(d.professionals.responded)} réponses${d.professionals.medianHours === null ? '' : ` · la moitié en ${d.professionals.medianHours} h ou moins`}`,
          'Transmissions des 30 derniers jours suivies d’un devis ou d’un refus.',
        )}
        {block('Autres partenaires', d.partners.rate, `${fmtNumber(d.partners.sent)} envois notés · ${fmtNumber(d.partners.responded)} avec une suite`, 'Le partenaire ne répond pas dans Wisal : c’est l’avancement noté par l’équipe (devis, ou demande gagnée).')}
      </Row>
      <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '12px 0 0' }}>« — » : moins de {d.minSample} envois, pas de taux affiché.</Typography.Paragraph>
    </Card>
  );
}
