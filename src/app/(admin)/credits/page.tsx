'use client';

import { PageContainer } from '@/components/page-container';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Col, Form, Input, InputNumber, Row, Space, Statistic, Table, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { fmtDateTime, fullName } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { CREDIT_CHANNELS, CREDIT_REASONS } from '@/lib/labels';
import type { AdminUser } from '@/lib/users';
import { KeepDraft } from '@/components/keep-draft';
import { removeDraft } from '@/lib/form-drafts';

type Tx = { id: string; amount: number; reason: string; note: string | null; channel: string | null; createdAt: string };
type Pack = { key: string; label: string; credits: number; priceMad: number };

function Account({ user }: { user: AdminUser }) {
  const [form] = Form.useForm();
  const q = useQuery({ queryKey: ['credits', user.id], queryFn: () => api<{ balance: number; history: Tx[]; account?: Pick<AdminUser, 'firstName' | 'lastName' | 'email'> | null }>(`/api/admin/credits/${user.id}`) });
  // Ouverte depuis une demande : seul l'identifiant est dans l'adresse, le nom vient de l'API (absent des API antérieures au 27/12/2026)
  const holder = { ...user, ...q.data?.account };
  const settings = useQuery({ queryKey: ['settings'], retry: false, queryFn: () => api<Record<string, unknown>>('/api/admin/settings') });
  const packs = (settings.data?.['credits.packs'] as Pack[] | undefined) ?? [];
  const adjust = useAction((v: { amount: number; channel: string; packKey?: string; note: string }) => api<{ balance: number }>(`/api/admin/credits/${user.id}`, { body: v }), {
    success: (r) => `Nouveau solde : ${r.balance}`,
    invalidate: [['credits', user.id]],
    onSuccess: () => {
      form.resetFields();
      removeDraft(`credits#${user.id}`);
    },
  });
  return (
    <Row gutter={16}>
      <Col xs={24} lg={9}>
        <Card>
          <Statistic title={`Solde de ${fullName(holder)}`} value={q.isError ? '—' : (q.data?.balance ?? '—')} suffix={q.isError ? undefined : 'crédits'} loading={q.isFetching} />
          {q.isError && <Alert type="warning" showIcon style={{ marginBottom: 8 }} title="Solde inconnu" description="Il n’a pas pu être relu : n’ajoutez rien avant de l’avoir vérifié." action={<Button size="small" onClick={() => void q.refetch()}>Relire</Button>} />}
          <Typography.Text type="secondary">{holder.email}</Typography.Text>
        </Card>
        <Card title="Ajouter ou retirer des crédits" style={{ marginTop: 16 }}>
          <Form
            form={form}
            layout="vertical"
            initialValues={{ channel: 'bank_transfer' }}
            onValuesChange={(ch) => {
              if ('packKey' in ch) {
                const p = packs.find((x) => x.key === ch.packKey);
                if (p) form.setFieldValue('amount', p.credits);
              }
            }}
            onFinish={(v) => adjust.mutate({ amount: v.amount, channel: v.channel, packKey: v.packKey || undefined, note: v.note.trim() })}
          >
            <KeepDraft id={`credits#${user.id}`} label="Crédits d’un compte" />
            <Form.Item name="packKey" label="Pack (facultatif)">
              <Select allowClear options={packs.map((p) => ({ value: p.key, label: `${p.label} — ${p.credits} crédits${p.priceMad ? ` (${p.priceMad} MAD)` : ''}` }))} />
            </Form.Item>
            <Form.Item name="amount" label="Nombre de crédits (négatif pour retirer)" rules={[{ required: true, message: 'Indiquez un nombre.' }, { validator: (_, v) => (v === 0 ? Promise.reject(new Error('Montant non nul.')) : Promise.resolve()) }]}>
              <InputNumber min={-10000} max={10000} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="channel" label="Demande reçue par" rules={[{ required: true }]}>
              <Select options={Object.entries(CREDIT_CHANNELS).map(([value, label]) => ({ value, label }))} />
            </Form.Item>
            <Form.Item name="note" label="Raison" rules={[{ required: true, min: 3, message: 'Précisez la raison (référence du virement, échange…).' }]}>
              <Input.TextArea rows={2} maxLength={500} />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={adjust.isPending} block>
              Enregistrer
            </Button>
          </Form>
        </Card>
      </Col>
      <Col xs={24} lg={15}>
        <Card title="Historique">
          <QueryState isPending={q.isPending} error={q.error}>
            <Table
              size="small"
              rowKey="id"
              dataSource={q.data?.history ?? []}
              pagination={{ pageSize: 15 }}
              columns={[
                { title: 'Date', dataIndex: 'createdAt', render: (d: string) => fmtDateTime(d), width: 150 },
                { title: 'Mouvement', dataIndex: 'amount', width: 100, render: (a: number) => <Tag color={a > 0 ? 'success' : 'default'}>{a > 0 ? `+${a}` : a}</Tag> },
                { title: 'Motif', dataIndex: 'reason', render: (r: string) => CREDIT_REASONS[r] ?? r },
                { title: 'Canal', dataIndex: 'channel', render: (c: string | null) => (c ? CREDIT_CHANNELS[c] ?? c : '—') },
                { title: 'Note', dataIndex: 'note' },
              ]}
            />
          </QueryState>
        </Card>
      </Col>
    </Row>
  );
}

/** Crédits CV : recherche du compte, puis attribution ou retrait motivé (journalisé, notifié à l'utilisateur). */
function CreditsContent() {
  const sp = useSearchParams();
  const preset = sp.get('user');
  const [q, setQ] = useState('');
  const [user, setUser] = useState<AdminUser | null>(
    preset ? { id: preset, email: '', firstName: 'Compte', lastName: '', phone: null, kind: 'customer', accountType: '', status: 'active' } : null,
  );
  const search = useQuery({ queryKey: ['users-search', q], enabled: q.trim().length >= 2, retry: false, queryFn: async () => (await api<{ items: AdminUser[] }>('/api/admin/users', { query: { q: q.trim(), kind: 'customer', limit: 20 } })).items });
  return (
    <>
      <Card style={{ marginBottom: 16 }}>
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Input.Search placeholder="Rechercher un compte (nom, email, téléphone)" allowClear enterButton="Rechercher" onSearch={setQ} style={{ maxWidth: 520 }} />
          {search.error ? (
            <Alert type="warning" showIcon title="La recherche de comptes est réservée aux super admins." description="Ouvrez le compte depuis une demande de crédits dans le CRM, ou demandez à un super admin." />
          ) : (
            search.data && (
              <Table
                size="small"
                rowKey="id"
                dataSource={search.data}
                pagination={false}
                onRow={(u) => ({ onClick: () => setUser(u), style: { cursor: 'pointer' } })}
                columns={[
                  { title: 'Nom', render: (_, u) => fullName(u) },
                  { title: 'Email', dataIndex: 'email' },
                  { title: 'Téléphone', dataIndex: 'phone' },
                  { title: '', render: (_, u) => <a onClick={() => setUser(u)}>{user?.id === u.id ? 'Sélectionné' : 'Choisir'}</a> },
                ]}
              />
            )
          )}
        </Space>
      </Card>
      {user && <Account key={user.id} user={user} />}
    </>
  );
}

export default function Credits() {
  return (
    <PageContainer title="Crédits">
      <Suspense>
        <CreditsContent />
      </Suspense>
    </PageContainer>
  );
}
