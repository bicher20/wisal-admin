'use client';

import { PageContainer } from '@ant-design/pro-components';
import { ProTable } from '@/components/pro-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Badge, Button, Card, Col, Empty, Form, List, Row, Segmented, Select, Space, Switch, Tabs, Tag, Typography } from 'antd';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { CATEGORY_LABELS, TEAM_CATEGORIES, type CategorySetting, type Delivery, type FeedItem, type SettingsResponse, type TeamCategory } from '@/components/notifications/api';
import { DELIVERY_STATUS } from '@/components/emails/api';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { NOTHING } from '@/lib/changes';
import { dayjs, fmtDateTime, fromNow } from '@/lib/format';
import { loaded, useAction } from '@/lib/hooks';

const OUTCOME: Record<FeedItem['emailOutcome'], { label: string; color: string }> = {
  sent: { label: 'Email envoyé', color: 'success' },
  skipped_disabled: { label: 'Email désactivé', color: 'default' },
  skipped_no_recipients: { label: 'Aucun destinataire', color: 'warning' },
};
const DELIVERY = DELIVERY_STATUS;
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function Feed() {
  const qc = useQueryClient();
  const [category, setCategory] = useState<TeamCategory | undefined>();
  const [unread, setUnread] = useState(false);
  const q = useQuery({
    queryKey: ['team-feed', category, unread],
    refetchInterval: 30_000,
    queryFn: () => api<{ items: FeedItem[]; unread: number }>('/api/admin/team-notifications/feed', { query: { category, unread: unread ? 'true' : undefined, limit: 100 } }),
  });
  const read = useAction((ids: string[] | 'all') => api('/api/admin/team-notifications/feed/read', { body: { ids } }), { onSuccess: () => void qc.invalidateQueries({ queryKey: ['team-feed'] }) });
  return (
    <Card
      title={
        <Space wrap>
          <Segmented value={unread ? 'unread' : 'all'} onChange={(v) => setUnread(v === 'unread')} options={[{ value: 'all', label: 'Toutes' }, { value: 'unread', label: `Non lues${q.data ? ` (${q.data.unread})` : ''}` }]} />
          <Select allowClear placeholder="Toutes les catégories" style={{ width: 200 }} value={category} onChange={setCategory} options={TEAM_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))} />
        </Space>
      }
      extra={<Button onClick={() => read.mutate('all')} disabled={!q.data?.unread}>Tout marquer comme lu</Button>}
    >
      <QueryState isPending={q.isPending} error={q.error}>
        <List
          dataSource={q.data?.items ?? []}
          locale={{ emptyText: <Empty description="Aucune notification" /> }}
          renderItem={(n) => (
            <List.Item
              style={{ background: n.read ? undefined : '#f2f7fc' }}
              actions={[!n.read && <a key="r" onClick={() => read.mutate([n.id])}>Marquer lu</a>, n.link && <Link key="o" href={n.link} onClick={() => !n.read && read.mutate([n.id])}>Ouvrir</Link>].filter(Boolean)}
            >
              <List.Item.Meta
                avatar={<Badge status={n.read ? 'default' : 'processing'} />}
                title={
                  <Space wrap>
                    <span style={{ fontWeight: n.read ? 500 : 700 }}>{n.title}</span>
                    <Tag>{CATEGORY_LABELS[n.category] ?? n.category}</Tag>
                    <Tag color={OUTCOME[n.emailOutcome].color}>{OUTCOME[n.emailOutcome].label}</Tag>
                  </Space>
                }
                description={
                  <>
                    {n.summary && <div>{n.summary}</div>}
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {fromNow(n.createdAt)} · {fmtDateTime(n.createdAt)}
                    </Typography.Text>
                  </>
                }
              />
            </List.Item>
          )}
        />
      </QueryState>
    </Card>
  );
}

const categoryFields = (s: CategorySetting) => ({ enabled: s.enabled, recipients: s.recipients });

function CategoryCard({ s }: { s: CategorySetting }) {
  const qc = useQueryClient();
  const [form] = Form.useForm<{ enabled: boolean; recipients: string[] }>();
  const name = `notif-${s.category}`;
  const kept = useKeptForm(form, name, categoryFields(s));
  const save = useAction(
    async (onto: OntoFresh) => {
      const now = await api<SettingsResponse>('/api/admin/team-notifications/settings');
      const v = onto(categoryFields(loaded(now.categories.find((c) => c.category === s.category))), () => qc.setQueryData(['team-notif-settings'], now));
      return v && api(`/api/admin/team-notifications/settings/${s.category}`, { method: 'PUT', body: { enabled: v.enabled, recipients: v.recipients.map((e) => e.trim().toLowerCase()) } });
    },
    { success: (r) => (r === null ? NOTHING : 'Réglage enregistré'), invalidate: [['team-notif-settings']] },
  );
  const test = useAction(() => api<{ queued?: number }>(`/api/admin/team-notifications/settings/${s.category}/test`, { method: 'POST' }), {
    success: 'Email de test envoyé : vérifiez la boîte de réception (et les indésirables)',
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['team-deliveries'] }),
  });
  return (
    <Card
      data-testid={`card-${s.category}`}
      title={s.label}
      extra={!s.enabled ? <Tag>Désactivée</Tag> : s.recipients.length === 0 ? (s.category === 'system_alert' ? <Tag>Super administrateurs</Tag> : <Tag color="warning">Aucun destinataire</Tag>) : <Tag color="success">{s.recipients.length} destinataire{s.recipients.length > 1 ? 's' : ''}</Tag>}
    >
      {kept.notice()}
      <Form form={form} name={name} layout="vertical" initialValues={categoryFields(s)} onFinish={() => void kept.save(save.mutateAsync(kept.edit()))}>
        <Form.Item name="enabled" label="Envoyer ces emails" valuePropName="checked">
          <Switch />
        </Form.Item>
        <Form.Item
          name="recipients"
          label="Destinataires"
          extra="Tapez une adresse puis Entrée ; 20 au maximum."
          rules={[
            {
              validator: (_, v: string[] = []) => {
                const bad = v.filter((e) => !emailRe.test(e.trim()));
                if (bad.length) return Promise.reject(new Error(`Adresse invalide : ${bad.join(', ')}`));
                if (v.length > 20) return Promise.reject(new Error('20 adresses au plus.'));
                return Promise.resolve();
              },
            },
          ]}
        >
          <Select mode="tags" tokenSeparators={[',', ';', ' ']} open={false} placeholder="equipe@wisal.ma" data-testid={`recipients-${s.category}`} />
        </Form.Item>
        <Space>
          <Button type="primary" htmlType="submit" loading={save.isPending}>
            Enregistrer
          </Button>
          <Button onClick={() => test.mutate(undefined)} loading={test.isPending} disabled={s.recipients.length === 0}>
            Envoyer un email de test
          </Button>
        </Space>
      </Form>
    </Card>
  );
}

function SettingsTab() {
  const q = useQuery({ queryKey: ['team-notif-settings'], queryFn: () => api<SettingsResponse>('/api/admin/team-notifications/settings') });
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {(q.data?.warnings ?? []).map((w) => (
        <Alert key={w.category} type={w.reason === 'no_recipients' ? 'warning' : 'info'} showIcon title={w.message} style={{ marginBottom: 8 }} />
      ))}
      <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
        Sans destinataire, aucun email n’est envoyé pour la catégorie{(q.data?.categories ?? []).some((c) => c.category === 'system_alert') ? ', sauf les alertes techniques, envoyées alors aux super administrateurs' : ''}. Chaque évènement reste visible dans le centre de notifications.
      </Typography.Paragraph>
      <Row gutter={[16, 16]}>
        {(q.data?.categories ?? []).map((s) => (
          <Col key={s.category} xs={24} lg={12}>
            <CategoryCard key={s.category} s={s} />
          </Col>
        ))}
      </Row>
    </QueryState>
  );
}

function DeliveriesTab() {
  return (
    <ProTable<Delivery>
      rowKey="id"
      options={{ reload: true, density: false, setting: false }}
      search={{ labelWidth: 'auto', searchText: 'Filtrer', resetText: 'Réinitialiser' }}
      request={async (params) => {
        const pageSize = params.pageSize ?? 50;
        const offset = ((params.current ?? 1) - 1) * pageSize;
        const range = params.createdAt as [string, string] | undefined;
        const r = await api<{ items: Delivery[]; total: number }>('/api/admin/team-notifications/deliveries', {
          query: { category: params.category, status: params.status, from: range ? dayjs(range[0]).startOf('day').toISOString() : undefined, to: range ? dayjs(range[1]).endOf('day').toISOString() : undefined, limit: pageSize, offset },
        });
        return { data: r.items, total: r.total, success: true };
      }}
      pagination={{ pageSize: 50, showSizeChanger: false }}
      columns={[
        { title: 'Date', dataIndex: 'createdAt', valueType: 'dateRange', render: (_, d) => fmtDateTime(d.createdAt), width: 150 },
        { title: 'Catégorie', dataIndex: 'category', valueType: 'select', valueEnum: Object.fromEntries(TEAM_CATEGORIES.map((c) => [c, { text: CATEGORY_LABELS[c] }])), render: (_, d) => (d.category ? (CATEGORY_LABELS[d.category] ?? d.category) : d.template) },
        { title: 'Objet', dataIndex: 'subject', search: false, ellipsis: true, render: (_, d) => <>{d.isTest && <Tag>Test</Tag>}{d.subject}</> },
        { title: 'Destinataires', dataIndex: 'recipients', search: false, render: (_, d) => d.recipients.join(', ') },
        { title: 'Statut', dataIndex: 'status', valueType: 'select', valueEnum: Object.fromEntries(Object.entries(DELIVERY).map(([k, v]) => [k, { text: v.label }])), render: (_, d) => <Tag color={DELIVERY[d.status].color}>{DELIVERY[d.status].label}</Tag> },
        { title: 'Tentatives', dataIndex: 'attempts', search: false, width: 100, render: (_, d) => `${d.attempts}/${d.maxAttempts}` },
        { title: 'Erreur', dataIndex: 'lastError', search: false, ellipsis: true },
      ]}
    />
  );
}

function Content() {
  const tab = useSearchParams().get('onglet');
  return (
    <Tabs
      defaultActiveKey={tab === 'reglages' ? 'settings' : tab === 'journal' ? 'log' : 'feed'}
      items={[
        { key: 'feed', label: 'Centre de notifications', children: <Feed /> },
        { key: 'settings', label: 'Emails de l’équipe', children: <SettingsTab /> },
        { key: 'log', label: 'Journal des envois', children: <DeliveriesTab /> },
      ]}
    />
  );
}

/** Notifications de l'équipe : fil des évènements, destinataires des emails par catégorie, journal des envois. */
export default function NotificationsPage() {
  return (
    <PageContainer title="Notifications">
      <Suspense>
        <Content />
      </Suspense>
    </PageContainer>
  );
}
