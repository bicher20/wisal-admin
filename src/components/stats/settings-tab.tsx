'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Col, Descriptions, Form, InputNumber, Input, Row, Space, Switch, Table, Typography } from 'antd';
import { Select } from '@/components/select';
import { useMemo } from 'react';
import { QueryState } from '@/components/query-state';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { api } from '@/lib/api';
import { BRAND } from '@/lib/brand';
import { NOTHING } from '@/lib/changes';
import { env } from '@/lib/env';
import { fmtNumber } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import type { StatusRes, TrackingSettings } from './api';
import { useStatus } from './api';
import { Pill } from './charts';
import { SearchConsoleGuide } from './tabs';

const OUTCOMES: Record<string, string> = {
  sent: 'Transmis',
  failed: 'Échec (Umami lent ou arrêté)',
  dnt: 'Ignorés : Do Not Track',
  staff: 'Ignorés : équipe Wisal',
  example: 'Ignorés : fiches d’exemple',
  host: 'Ignorés : autre domaine',
  unknown_event: 'Refusés : hors plan de marquage',
  duplicate: 'Ignorés : contact déjà compté',
  disabled: 'Ignorés : coupés dans les réglages',
  not_configured: 'Ignorés : Umami non configuré',
};

/** Réglages de la mesure (super admin) + santé de la collecte + plan de marquage. */
export function SettingsTab({ canEdit }: { canEdit: boolean }) {
  const q = useStatus();
  const [form] = Form.useForm<TrackingSettings>();
  const qc = useQueryClient();
  const save = useAction(
    async (onto: OntoFresh) => {
      const now = await api<StatusRes>('/api/admin/stats/status');
      const value = onto(now.tracking, () => qc.setQueryData(['stats', 'status'], now));
      return value && (await api('/api/admin/stats/settings', { method: 'PUT', body: { value } }), true);
    },
    { success: (r) => (r ? 'Réglages enregistrés' : NOTHING), invalidate: [['stats']] },
  );
  const kept = useKeptForm(form, 'mesure', q.data?.tracking);
  const s = q.data;
  const health = useMemo(() => healthRows(s), [s]);
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {s && (
        <Row gutter={[16, 16]}>
          <Col xs={24} xl={14}>
            <Card title="Mesure d’audience">
              {!canEdit && <Alert style={{ marginBottom: 12 }} type="info" showIcon title="Lecture seule" description="Seuls les super administrateurs modifient ces réglages." />}
              {kept.notice()}
              <Form form={form} layout="vertical" disabled={!canEdit} onFinish={() => void kept.save(save.mutateAsync(kept.edit()))}>
                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item name="enabled" label="Mesure active" valuePropName="checked" extra={<span style={{ color: BRAND.muted }}>Coupe toute la collecte (site et API) sans déploiement.</span>}>
                      <Switch />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="pageviews" label="Pages vues" valuePropName="checked">
                      <Switch />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="respectDoNotTrack" label="Respecter « Do Not Track » / GPC" valuePropName="checked" extra={<span style={{ color: BRAND.muted }}>Recommandé (loi 09-08).</span>}>
                      <Switch />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="excludeStaff" label="Ne pas compter l’équipe connectée" valuePropName="checked">
                      <Switch />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="excludeExamples" label="Ne pas compter les fiches d’exemple" valuePropName="checked">
                      <Switch />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="weeklyReport" label="Chiffres d’audience dans le rapport hebdomadaire" valuePropName="checked">
                      <Switch />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="webVitals" label="Core Web Vitals" valuePropName="checked">
                      <Switch />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="webVitalsSamplePct" label="Visites mesurées (Core Web Vitals)" rules={[{ required: true }]}>
                      <InputNumber min={0} max={100} addonAfter="%" style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col xs={24}>
                    <Form.Item name="hosts" label="Domaines mesurés" rules={[{ required: true, type: 'array', min: 1 }]} extra={<span style={{ color: BRAND.muted }}>Le premier est le site principal dans Umami. Les autres domaines (copies, recette) sont ignorés.</span>}>
                      {canEdit ? <Select mode="tags" tokenSeparators={[',', ' ']} /> : <ValeursLecture />}
                    </Form.Item>
                  </Col>
                  <Col xs={24}>
                    <Form.Item name="disabledEvents" label="Événements coupés" extra={<span style={{ color: BRAND.muted }}>Un événement coupé n’est plus envoyé ; son historique reste consultable.</span>}>
                      {canEdit ? <Select mode="multiple" allowClear options={s.catalog.map((c) => ({ value: c.key, label: `${c.label} (${c.key})` }))} /> : <ValeursLecture vide="Aucun" />}
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="retentionMonths" label="Conservation des données" rules={[{ required: true }]} extra={<span style={{ color: BRAND.muted }}>{s.purge ? 'Purge chaque nuit.' : 'Purge non configurée (UMAMI_DATABASE_URL absent).'}</span>}>
                      <InputNumber min={1} max={60} addonAfter="mois" style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name="cacheMinutes" label="Mise en cache des chiffres" rules={[{ required: true }]}>
                      <InputNumber min={0} max={1440} addonAfter="min" style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item name={['searchConsole', 'siteUrl']} label="Propriété Search Console" rules={[{ required: true }]} extra={<span style={{ color: BRAND.muted }}>« sc-domain:wisal.ma » (propriété de domaine) ou « https://wisal.ma/ ».</span>}>
                      <Input />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={6}>
                    <Form.Item name={['searchConsole', 'inspectPages']} label="Pages inspectées" rules={[{ required: true }]}>
                      <InputNumber min={0} max={100} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={6}>
                    <Form.Item name={['searchConsole', 'cacheMinutes']} label="Cache Google" rules={[{ required: true }]}>
                      <InputNumber min={5} max={1440} addonAfter="min" style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                </Row>
                {canEdit && (
                  <Space>
                    <Button type="primary" htmlType="submit" loading={save.isPending}>
                      Enregistrer
                    </Button>
                    <Button onClick={() => kept.replace()}>Annuler</Button>
                  </Space>
                )}
              </Form>
            </Card>
          </Col>
          <Col xs={24} xl={10}>
            <Card title="État" style={{ marginBottom: 16 }}>
              <Descriptions
                column={1}
                size="small"
                items={[
                  { key: 'u', label: <span style={{ color: BRAND.ink }}>Umami (lecture)</span>, children: s.umami.connected ? <Pill tone="bon">connecté</Pill> : <Pill tone="alerte">{s.umami.reason}</Pill> },
                  { key: 'c', label: <span style={{ color: BRAND.ink }}>Collecte</span>, children: s.collecte.configured ? <Pill tone="bon">active</Pill> : <Pill>non configurée</Pill> },
                  { key: 'g', label: <span style={{ color: BRAND.ink }}>Search Console</span>, children: s.searchConsole.connected ? <Pill tone="bon">{s.searchConsole.serviceAccount}</Pill> : <Pill>{s.searchConsole.reason}</Pill> },
                  { key: 'd', label: <span style={{ color: BRAND.ink }}>Tableau Umami</span>, children: s.dashboardUrl ? <Typography.Link href={s.dashboardUrl} target="_blank" rel="noopener noreferrer">{s.dashboardUrl}</Typography.Link> : '—' },
                ]}
              />
              <Typography.Paragraph style={{ marginTop: 12, marginBottom: 0 }}>
                Vous visitez le site sans être connecté ? <Typography.Link href={`${env.NEXT_PUBLIC_SITE_URL}/?mesure=off`} target="_blank" rel="noopener noreferrer" underline>Ne pas compter ce navigateur</Typography.Link>
              </Typography.Paragraph>
            </Card>
            <Card title="Collecte des 7 derniers jours">
              <Table size="small" rowKey="key" pagination={false} dataSource={health} locale={{ emptyText: 'Aucun envoi' }} columns={[{ title: 'Résultat', dataIndex: 'label' }, { title: 'Nombre', dataIndex: 'n', align: 'right', render: fmtNumber }]} />
            </Card>
          </Col>
          <Col xs={24}>
            <Card title="Plan de marquage">
              <Table
                size="small"
                rowKey="key"
                pagination={false}
                scroll={{ x: 720 }}
                dataSource={s.catalog}
                columns={[
                  { title: 'Événement', dataIndex: 'label', render: (l: string, r) => <span>{l} <Typography.Text style={{ color: BRAND.muted, fontSize: 12 }}>({r.key})</Typography.Text></span> },
                  { title: 'Source', dataIndex: 'source', render: (v: string) => (v === 'server' ? <Pill tone="info">API</Pill> : <Pill>Site</Pill>) },
                  { title: 'Entonnoir', dataIndex: 'funnel', render: (v: string | null) => v ?? '—' },
                  { title: 'Description', dataIndex: 'description' },
                  { title: 'Propriétés', dataIndex: 'props', render: (p: string[]) => p.join(', ') || '—' },
                ]}
              />
            </Card>
          </Col>
          {!s.searchConsole.connected && (
            <Col xs={24}>
              <Card title="Connecter Google Search Console">
                <SearchConsoleGuide />
              </Card>
            </Col>
          )}
        </Row>
      )}
    </QueryState>
  );
}

/** Liste affichée en lecture seule (rôle sans droit de modification) : lisible, contrairement à un champ désactivé. */
function ValeursLecture({ value, vide = '—' }: { value?: string[]; vide?: string }) {
  return value?.length ? <div>{value.map((v) => <Pill key={v}>{v}</Pill>)}</div> : <span style={{ color: BRAND.muted }}>{vide}</span>;
}

function healthRows(s: StatusRes | undefined) {
  if (!s) return [];
  const total: Record<string, number> = {};
  for (const d of s.collecte.health) for (const [k, n] of Object.entries(d.counts)) total[k] = (total[k] ?? 0) + n;
  return Object.entries(total)
    .sort((a, b) => b[1] - a[1])
    .map(([key, n]) => ({ key, label: OUTCOMES[key] ?? key, n }));
}
