'use client';

import type { ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Col, Descriptions, Empty, Form, Input, InputNumber, Modal, Popconfirm, Progress, Row, Space, Statistic, Switch, Tabs, Tag, Tooltip, Typography, theme } from 'antd';
import { Select } from '@/components/select';
import { useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState } from 'react';
import { DELIVERY_STATUS, PRIORITY, SUPPRESSION_REASON, type EmailDelivery, type Preview, type PreviewKey, type QuotaConfig, type Suppression, type UsageReport } from '@/components/emails/api';
import { EmailFrame } from '@/components/emails/email-frame';
import { QueryState } from '@/components/query-state';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { api, ApiError } from '@/lib/api';
import { NOTHING } from '@/lib/changes';
import { auMaroc, fmtDateTime, fmtNumber, joursMaroc } from '@/lib/format';
import { saved, useAction } from '@/lib/hooks';

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// ------------------------------------------------------------------ Consommation et plafonds

function UsageBar({ label, count, cap, pct, period }: { label: string; count: number; cap: number; pct: number; period: string }) {
  const status = pct >= 100 ? 'exception' : pct >= 80 ? 'normal' : 'active';
  return (
    <Card size="small" title={label} extra={<Typography.Text type="secondary">{period}</Typography.Text>}>
      <Statistic value={count} suffix={`/ ${fmtNumber(cap)}`} />
      <Progress aria-label={label} percent={Math.min(100, pct)} status={status} strokeColor={pct >= 80 && pct < 100 ? 'gold' : undefined} format={() => `${pct} %`} />
    </Card>
  );
}

function History({ items, cap }: { items: UsageReport['history']; cap: number }) {
  const { token } = theme.useToken();
  if (items.length === 0) return <Empty description="Aucun envoi sur les 30 derniers jours" />;
  const max = Math.max(cap, ...items.map((i) => i.count));
  return (
    <div role="img" aria-label="Envois par jour sur les 30 derniers jours" style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 120, borderBottom: `1px solid ${token.colorBorder}` }}>
      {items.map((i) => (
        <Tooltip key={i.period} title={`${auMaroc(i.period).format('DD/MM')} : ${i.count} e-mail${i.count > 1 ? 's' : ''}`}>
          <div style={{ flex: 1, minWidth: 4, height: `${Math.max(2, (i.count / max) * 100)}%`, background: i.count >= cap ? token.colorError : token.colorPrimary, borderRadius: '3px 3px 0 0' }} />
        </Tooltip>
      ))}
    </div>
  );
}

function QuotaForm({ config }: { config: QuotaConfig }) {
  const qc = useQueryClient();
  const [form] = Form.useForm<QuotaConfig>();
  const pro = Form.useWatch('proMode', form) ?? config.proMode;
  // Consommation relue chaque minute : un plafond en cours de saisie est gardé
  const kept = useKeptForm(form, 'plafonds', config);
  const save = useAction(
    async (onto: OntoFresh) => {
      const now = await api<UsageReport>('/api/admin/emails/usage');
      const body = onto(now.config, () => qc.setQueryData(['emails-usage'], now));
      return body && api<UsageReport>('/api/admin/emails/quota', { method: 'PUT', body });
    },
    {
      success: (r) => (r ? 'Plafonds enregistrés' : NOTHING),
      onSuccess: (r) => r && void qc.setQueryData(['emails-usage'], r),
    },
  );
  return (
    <Form form={form} layout="vertical" initialValues={config} onFinish={() => void kept.save(save.mutateAsync(kept.edit()))} data-testid="quota-form">
      {kept.notice()}
      <Form.Item
        name="proMode"
        label="Mode Pro (offre Pro de Resend)"
        valuePropName="checked"
        extra="À activer seulement une fois l’abonnement Pro pris chez Resend : plus de limite par jour, seul le plafond du mois compte (50 000 sur l’offre Pro)."
      >
        <Switch
          data-testid="pro-mode"
          onChange={(on) => {
            // Valeur de l'offre choisie, modifiable ensuite
            if (on && form.getFieldValue('monthlyCap') < 50_000) form.setFieldValue('monthlyCap', 50_000);
            if (!on && form.getFieldValue('monthlyCap') > 3000) form.setFieldValue('monthlyCap', 3000);
          }}
        />
      </Form.Item>
      <Row gutter={16}>
        <Col xs={12} md={4}>
          <Form.Item name="dailyCap" label="Plafond par jour" rules={[{ required: true }]} extra={pro ? 'Ignoré en mode Pro' : 'Offre gratuite : 100'}>
            <InputNumber min={1} max={1_000_000} style={{ width: '100%' }} disabled={pro} />
          </Form.Item>
        </Col>
        <Col xs={12} md={5}>
          <Form.Item name="monthlyCap" label="Plafond par mois" rules={[{ required: true }]} extra={pro ? 'Offre Pro : 50 000' : 'Offre gratuite : 3 000'}>
            <InputNumber min={1} max={10_000_000} style={{ width: '100%' }} />
          </Form.Item>
        </Col>
        <Col xs={12} md={5}>
          <Form.Item name="engagementDeferPct" label="Seuil « engagement » (%)" rules={[{ required: true }]} extra="Au-delà, alertes et résumés reportés">
            <InputNumber min={10} max={100} style={{ width: '100%' }} suffix="%" />
          </Form.Item>
        </Col>
        <Col xs={12} md={5}>
          <Form.Item name="marketingDeferPct" label="Seuil « marketing » (%)" rules={[{ required: true }]} extra="Au-delà, newsletter reportée">
            <InputNumber min={10} max={100} style={{ width: '100%' }} suffix="%" />
          </Form.Item>
        </Col>
        <Col xs={12} md={5}>
          <Form.Item name="alertPct" label="Alerte de l’équipe (%)" rules={[{ required: true }]} extra="Centre de notifications">
            <InputNumber min={10} max={100} style={{ width: '100%' }} suffix="%" />
          </Form.Item>
        </Col>
      </Row>
      <Space>
        <Button type="primary" htmlType="submit" loading={save.isPending}>
          Enregistrer
        </Button>
        <Button onClick={() => kept.replace()}>Annuler</Button>
      </Space>
    </Form>
  );
}

function UsageTab() {
  const q = useQuery({ queryKey: ['emails-usage'], refetchInterval: 60_000, queryFn: () => api<UsageReport>('/api/admin/emails/usage') });
  const u = q.data;
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {u && (
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          {u.config.proMode && <Alert type="success" showIcon title="Mode Pro actif : pas de limite par jour, seul le plafond du mois s’applique." />}
          {u.day.engagementDeferred ? (
            <Alert type="warning" showIcon title={`Seuil « engagement » (${u.config.engagementDeferPct} % du jour) atteint : alertes de recherche, résumés et newsletter partent demain.`} />
          ) : (
            u.day.marketingDeferred && <Alert type="info" showIcon title={`Seuil « marketing » (${u.config.marketingDeferPct} % du jour) atteint : la newsletter et les campagnes partent demain.`} />
          )}
          {(u.day.pct >= 100 || u.month.pct >= 100) && <Alert type="error" showIcon title="Plafond atteint : seuls les e-mails critiques (codes, mot de passe, commandes, reçus) partent ; les autres sont reportés, sans perte." />}
          <Row gutter={[16, 16]}>
            <Col xs={24} md={8}>
              <UsageBar label={u.config.proMode ? 'Aujourd’hui (UTC, indicatif)' : 'Aujourd’hui (UTC)'} {...u.day} />
            </Col>
            <Col xs={24} md={8}>
              <UsageBar label="Ce mois-ci" {...u.month} />
            </Col>
            <Col xs={24} md={8}>
              <Card size="small" title="Reportés">
                <Statistic value={u.deferred} suffix={`e-mail${u.deferred > 1 ? 's' : ''} en attente`} />
                <Typography.Text type="secondary">Ils partent automatiquement à la période suivante.</Typography.Text>
              </Card>
            </Col>
          </Row>
          <Card size="small" title="Envois des 30 derniers jours">
            <History items={u.history} cap={u.config.dailyCap} />
          </Card>
          <Card size="small" title="Plafonds et priorités">
            <Typography.Paragraph type="secondary">
              Offre gratuite Resend : 100 e-mails par jour et 3 000 par mois. Les e-mails <Tag color={PRIORITY.critical.color}>critiques</Tag> partent toujours ; les <Tag color={PRIORITY.business.color}>business</Tag> sont reportés une fois le plafond atteint ; les{' '}
              <Tag color={PRIORITY.engagement.color}>engagement</Tag> et <Tag>marketing</Tag> au-delà de leur seuil. Au passage en offre Pro, activez le mode Pro (réservé aux super admins).
            </Typography.Paragraph>
            <QuotaForm config={u.config} />
          </Card>
        </Space>
      )}
    </QueryState>
  );
}

// ------------------------------------------------------------------ Journal des envois

function ContentModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ['email-content', id], enabled: !!id, retry: false, queryFn: () => api<{ subject: string; html: string; text: string }>(`/api/admin/emails/deliveries/${id}/content`) });
  return (
    <Modal open={!!id} onCancel={onClose} footer={null} width={760} title={q.data?.subject ?? 'Aperçu'} destroyOnHidden>
      <QueryState isPending={q.isPending} error={q.error}>
        {q.data && <EmailFrame html={q.data.html} title="Contenu de l’e-mail" height={640} />}
      </QueryState>
    </Modal>
  );
}

/** admin-05 : nom du modèle (catalogue des e-mails) à la place de sa clé technique ; repli : clé rendue lisible. */
function useTemplateLabels() {
  const q = useQuery({ queryKey: ['email-templates'], retry: false, staleTime: 10 * 60_000, queryFn: () => api<{ items: { key: string; label: string }[] }>('/api/admin/cms/email-templates') });
  const map = new Map((q.data?.items ?? []).map((i) => [i.key, i.label]));
  return (key: string) => map.get(key) ?? map.get(key.replace(/^team_/, '')) ?? key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

function JournalTab() {
  const templateLabel = useTemplateLabels();
  const ref = useRef<ActionType>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  /** Lignes que l'API a refusé de renvoyer : le bouton n'y revient pas. */
  const [refused, setRefused] = useState<string[]>([]);
  const resend = useAction((id: string) => api<{ status: string }>(`/api/admin/emails/deliveries/${id}/resend`, { method: 'POST' }), {
    success: (r) => (r.status === 'deferred' ? 'Renvoi programmé (plafond atteint)' : 'E-mail renvoyé'),
    onSuccess: () => void ref.current?.reload(),
    onError: (e, id) => {
      if (e instanceof ApiError && ['ADDRESS_CHANGED', 'NOT_RESENDABLE'].includes(e.code)) setRefused((old) => [...old, id]);
    },
  });
  return (
    <>
      <ProTable<EmailDelivery>
        actionRef={ref}
        rowKey="id"
        options={{ reload: true, density: false, setting: false }}
        search={{ labelWidth: 'auto', searchText: 'Filtrer', resetText: 'Réinitialiser' }}
        scroll={{ x: 1100 }}
        request={async (params) => {
          const pageSize = params.pageSize ?? 30;
          const offset = ((params.current ?? 1) - 1) * pageSize;
          const range = params.createdAt as [string, string] | undefined;
          const r = await api<{ items: EmailDelivery[]; total: number }>('/api/admin/emails/deliveries', {
            query: {
              status: params.status,
              priority: params.priority,
              audience: params.audience,
              q: params.recipients,
              ...joursMaroc(range),
              limit: pageSize,
              offset,
            },
          });
          return { data: r.items, total: r.total, success: true };
        }}
        pagination={{ pageSize: 30, showSizeChanger: false }}
        columns={[
          { title: 'Date', dataIndex: 'createdAt', valueType: 'dateRange', width: 140, render: (_, d) => fmtDateTime(d.createdAt) },
          { title: 'Destinataire', dataIndex: 'recipients', fieldProps: { placeholder: 'Adresse ou partie' }, render: (_, d) => d.recipients.join(', ') },
          { title: 'Objet', dataIndex: 'subject', search: false, ellipsis: true, render: (_, d) => <>{d.isTest && <Tag>Test</Tag>}{d.resentFromId && <Tag>Renvoi</Tag>}{d.subject}</> },
          { title: 'Type', dataIndex: 'template', search: false, width: 150, render: (_, d) => <Tooltip title={d.template}>{templateLabel(d.template)}</Tooltip> },
          {
            title: 'Priorité',
            dataIndex: 'priority',
            valueType: 'select',
            width: 110,
            valueEnum: Object.fromEntries(Object.entries(PRIORITY).map(([k, v]) => [k, { text: v.label }])),
            render: (_, d) => {
              const p = PRIORITY[d.priority] ?? { label: d.priority, color: 'default', help: '' };
              return (
                <Tooltip title={p.help}>
                  <Tag color={p.color}>{p.label}</Tag>
                </Tooltip>
              );
            },
          },
          { title: 'Public', dataIndex: 'audience', valueType: 'select', width: 100, valueEnum: { user: { text: 'Utilisateurs' }, team: { text: 'Équipe' } }, render: (_, d) => (d.audience === 'team' ? 'Équipe' : 'Utilisateur') },
          {
            title: 'Statut',
            dataIndex: 'status',
            valueType: 'select',
            width: 130,
            valueEnum: Object.fromEntries(Object.entries(DELIVERY_STATUS).map(([k, v]) => [k, { text: v.label }])),
            render: (_, d) => {
              const s = DELIVERY_STATUS[d.status] ?? { label: d.status, color: 'default', help: '' };
              return (
                <Tooltip title={d.status === 'deferred' && d.deferredUntil ? `Départ prévu le ${fmtDateTime(d.deferredUntil)}` : s.help}>
                  <Tag color={s.color}>{s.label}</Tag>
                </Tooltip>
              );
            },
          },
          { title: 'Détail', dataIndex: 'lastError', search: false, ellipsis: true, render: (_, d) => d.lastError ?? (d.lastEvent ? `${d.lastEvent} · ${fmtDateTime(d.lastEventAt)}` : '—') },
          {
            title: 'Actions',
            valueType: 'option',
            width: 170,
            fixed: 'right',
            render: (_, d) =>
              refused.includes(d.id)
                ? [
                    <Tooltip key="x" title="Le compte a changé d’adresse ou a été supprimé depuis l’envoi.">
                      <Typography.Text type="secondary">Non renvoyable</Typography.Text>
                    </Tooltip>,
                  ]
                : d.resendable
                ? [
                    <a key="v" onClick={() => setViewing(d.id)}>
                      Aperçu
                    </a>,
                    <Popconfirm key="r" title={`Renvoyer cet e-mail à ${d.recipients[0]} ?`} okText="Renvoyer" cancelText="Annuler" onConfirm={() => saved(resend.mutateAsync(d.id))}>
                      <a>Renvoyer</a>
                    </Popconfirm>,
                  ]
                : [
                    <Tooltip key="n" title="Codes à usage unique : jamais conservés (l’utilisateur en redemande un). Autres e-mails : contenu effacé après 30 jours.">
                      <Typography.Text type="secondary">Non conservé</Typography.Text>
                    </Tooltip>,
                  ],
          },
        ]}
      />
      <ContentModal id={viewing} onClose={() => setViewing(null)} />
    </>
  );
}

// ------------------------------------------------------------------ Liste de suppression

function SuppressionsTab() {
  const ref = useRef<ActionType>(null);
  const [form] = Form.useForm<{ email: string }>();
  const add = useAction((email: string) => api('/api/admin/emails/suppressions', { body: { email } }), {
    success: 'Adresse ajoutée',
    onSuccess: () => {
      form.resetFields();
      void ref.current?.reload();
    },
  });
  const remove = useAction((email: string) => api('/api/admin/emails/suppressions/remove', { body: { email } }), { success: 'Adresse retirée', onSuccess: () => void ref.current?.reload() });
  return (
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        title="Adresses auxquelles Wisal n’écrit plus"
        description="Remplie automatiquement par Resend (rejet définitif, signalement comme indésirable) et par les liens « Se désinscrire ». Retirez une adresse seulement si la personne vous l’a demandé ou si l’erreur est corrigée."
      />
      <Form form={form} layout="inline" onFinish={(v) => add.mutate(v.email.trim().toLowerCase())}>
        <Form.Item name="email" rules={[{ required: true, pattern: emailRe, message: 'Adresse email invalide.' }]}>
          <Input placeholder="adresse@exemple.ma" style={{ width: 280 }} />
        </Form.Item>
        <Button htmlType="submit" loading={add.isPending}>
          Ajouter
        </Button>
      </Form>
      <ProTable<Suppression>
        actionRef={ref}
        rowKey="email"
        options={{ reload: true, density: false, setting: false }}
        search={{ labelWidth: 'auto', searchText: 'Filtrer', resetText: 'Réinitialiser' }}
        request={async (params) => {
          const pageSize = params.pageSize ?? 30;
          const r = await api<{ items: Suppression[]; total: number }>('/api/admin/emails/suppressions', { query: { q: params.email, limit: pageSize, offset: ((params.current ?? 1) - 1) * pageSize } });
          return { data: r.items, total: r.total, success: true };
        }}
        pagination={{ pageSize: 30, showSizeChanger: false }}
        columns={[
          { title: 'Adresse', dataIndex: 'email' },
          {
            title: 'Raison',
            dataIndex: 'reason',
            search: false,
            render: (_, s) => (
              <Tooltip title={SUPPRESSION_REASON[s.reason].help}>
                <Tag color={SUPPRESSION_REASON[s.reason].color}>{SUPPRESSION_REASON[s.reason].label}</Tag>
              </Tooltip>
            ),
          },
          { title: 'Détail', dataIndex: 'detail', search: false, ellipsis: true },
          { title: 'Depuis', dataIndex: 'createdAt', search: false, render: (_, s) => fmtDateTime(s.createdAt) },
          {
            title: 'Actions',
            valueType: 'option',
            render: (_, s) => [
              <Popconfirm key="r" title={`Réautoriser les envois vers ${s.email} ?`} okText="Retirer" cancelText="Annuler" onConfirm={() => remove.mutateAsync(s.email)}>
                <a>Retirer</a>
              </Popconfirm>,
            ],
          },
        ]}
      />
    </Space>
  );
}

// ------------------------------------------------------------------ Aperçus des gabarits

function PreviewsTab() {
  const keys = useQuery({ queryKey: ['email-previews'], queryFn: () => api<{ items: PreviewKey[] }>('/api/admin/emails/previews') });
  const [key, setKey] = useState('login_code');
  const p = useQuery({ queryKey: ['email-preview', key], retry: false, queryFn: () => api<Preview>(`/api/admin/emails/previews/${key}`) });
  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} xl={16}>
        <Card
          size="small"
          title={
            <Select
              aria-label="Modèle"
              style={{ width: '100%', maxWidth: 420 }}
              value={key}
              onChange={setKey}
              loading={keys.isPending}
              options={(keys.data?.items ?? []).map((k) => ({ value: k.key, label: k.label }))}
              data-testid="preview-select"
            />
          }
        >
          <QueryState isPending={p.isPending} error={p.error}>
            {p.data && <EmailFrame html={p.data.html} title={`Aperçu : ${p.data.subject}`} />}
          </QueryState>
        </Card>
      </Col>
      <Col xs={24} xl={8}>
        {p.data && (
          <Card size="small" title="Détails">
            <Descriptions column={1} size="small">
              <Descriptions.Item label="Objet">{p.data.subject}</Descriptions.Item>
              <Descriptions.Item label="Priorité">
                <Tag color={PRIORITY[p.data.priority].color}>{PRIORITY[p.data.priority].label}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Public">{p.data.audience === 'team' ? 'Équipe' : 'Utilisateurs'}</Descriptions.Item>
              <Descriptions.Item label="Désinscription">{p.data.headers['List-Unsubscribe'] ? 'En un clic (en-têtes List-Unsubscribe)' : 'Non (e-mail transactionnel)'}</Descriptions.Item>
            </Descriptions>
            <Typography.Title level={5}>Version texte</Typography.Title>
            <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, maxHeight: 420, overflow: 'auto' }}>{p.data.text}</pre>
          </Card>
        )}
      </Col>
    </Row>
  );
}

function Content() {
  const tab = useSearchParams().get('onglet');
  return (
    <Tabs
      defaultActiveKey={tab ?? 'usage'}
      items={[
        { key: 'usage', label: 'Consommation', children: <UsageTab /> },
        { key: 'journal', label: 'Journal des envois', children: <JournalTab /> },
        { key: 'suppression', label: 'Liste de suppression', children: <SuppressionsTab /> },
        { key: 'apercus', label: 'Aperçus', children: <PreviewsTab /> },
      ]}
    />
  );
}

/** E-mails de la plateforme : consommation Resend et plafonds, journal (aperçu, renvoi), suppression, aperçus des gabarits. */
export default function EmailsPage() {
  return (
    <PageContainer title="E-mails" subTitle="Envois Resend, plafonds de l’offre et journal">
      <Suspense>
        <Content />
      </Suspense>
    </PageContainer>
  );
}
