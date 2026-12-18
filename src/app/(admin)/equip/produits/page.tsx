'use client';

import { PageContainer, ProTable, type ActionType } from '@ant-design/pro-components';
import { App, Button, Dropdown, Input, Space, Tag, Typography } from 'antd';
import { useSearchParams } from 'next/navigation';
import { Suspense, useRef } from 'react';
import { ProductForm, type AdminProduct } from '@/components/equip/product-form';
import { api } from '@/lib/api';
import { env } from '@/lib/env';
import { fmtMad } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { CONDITIONS, PRICE_MODES, PRODUCT_STATUS } from '@/lib/labels';
import { pageQuery, pageResult } from '@/lib/table';
import { ExampleTag } from '@/components/example-tag';

function Products() {
  const sp = useSearchParams();
  const ref = useRef<ActionType>(null);
  const { modal } = App.useApp();
  const reload = () => ref.current?.reload();
  const setStatus = useAction((v: { id: string; status: 'draft' | 'published' | 'archived' }) => api(`/api/admin/equip/products/${v.id}/status`, { body: { status: v.status } }), { success: 'Statut mis à jour', onSuccess: reload });
  const verify = useAction((v: { id: string; decision: 'approve' | 'reject'; reason?: string }) => api(`/api/admin/equip/resales/${v.id}/verify`, { body: { decision: v.decision, reason: v.reason } }), {
    success: (r) => ((r as { status?: string }).status === 'published' ? 'Revente vérifiée et publiée' : 'Revente refusée'),
    invalidate: [['overview']],
    onSuccess: reload,
  });
  const reject = (p: AdminProduct) => {
    let reason = '';
    modal.confirm({
      title: 'Refuser cette revente',
      content: <Input.TextArea rows={3} maxLength={500} onChange={(e) => (reason = e.target.value)} placeholder="Motif envoyé au praticien" />,
      okText: 'Refuser',
      cancelText: 'Annuler',
      okButtonProps: { danger: true },
      onOk: async () => {
        if (reason.trim().length < 3) throw new Error('Motif trop court');
        await verify.mutateAsync({ id: p.id, decision: 'reject', reason: reason.trim() });
      },
    });
  };
  return (
    <ProTable<AdminProduct>
      actionRef={ref}
      rowKey="id"
      options={{ reload: true, density: false, setting: false }}
      form={{ initialValues: { status: sp.get('statut') ?? undefined } }}
      search={{ labelWidth: 'auto', searchText: 'Rechercher', resetText: 'Réinitialiser' }}
      toolBarRender={() => [<ProductForm key="new" trigger={<Button type="primary">Nouveau produit</Button>} onSaved={reload} />]}
      request={async (params) => {
        const p = pageQuery(params);
        const items = (await api<{ items: AdminProduct[] }>('/api/admin/equip/products', { query: { q: params.q, status: params.status, seller: params.seller, limit: p.limit, offset: p.offset } })).items;
        return pageResult(items, p.current, p.pageSize);
      }}
      pagination={{ pageSize: 20, showSizeChanger: false }}
      scroll={{ x: 1000 }}
      columns={[
        { title: 'Recherche', dataIndex: 'q', hideInTable: true, fieldProps: { placeholder: 'Nom ou référence' } },
        {
          title: 'Produit',
          dataIndex: 'name',
          search: false,
          render: (_, p) => (
            <Space orientation="vertical" size={0}>
              <Typography.Text strong>
                {p.name}
                <ExampleTag row={p} />
              </Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {[p.brand, p.model, p.sku].filter(Boolean).join(' · ')}
              </Typography.Text>
            </Space>
          ),
        },
        { title: 'État', dataIndex: 'condition', search: false, render: (_, p) => CONDITIONS[p.condition] ?? p.condition },
        { title: 'Prix', dataIndex: 'price', search: false, render: (_, p) => (p.priceMode === 'quote' ? PRICE_MODES.quote : `${p.priceMode === 'from' ? 'dès ' : ''}${fmtMad(p.price)}`) },
        { title: 'Vendeur', dataIndex: 'seller', valueType: 'select', valueEnum: { wisal: { text: 'Wisal' }, practitioner: { text: 'Praticien (revente)' } }, render: (_, p) => (p.sellerType === 'wisal' ? <Tag color="blue">Wisal</Tag> : <Tag>{p.sellerName ?? 'Praticien'}</Tag>) },
        { title: 'Statut', dataIndex: 'status', valueType: 'select', valueEnum: Object.fromEntries(Object.entries(PRODUCT_STATUS).map(([k, v]) => [k, { text: v.label }])), render: (_, p) => <Tag color={PRODUCT_STATUS[p.status]?.color}>{PRODUCT_STATUS[p.status]?.label ?? p.status}</Tag> },
        {
          title: '',
          valueType: 'option',
          width: 260,
          render: (_, p) => {
            if (p.sellerType === 'practitioner')
              return p.status === 'pending_review'
                ? [
                    <Button key="v" size="small" type="primary" onClick={() => verify.mutate({ id: p.id, decision: 'approve' })}>
                      Vérifier et publier
                    </Button>,
                    <Button key="r" size="small" danger onClick={() => reject(p)}>
                      Refuser
                    </Button>,
                  ]
                : [p.status === 'published' && <a key="s" href={`${env.NEXT_PUBLIC_SITE_URL}/equip/${p.slug}`} target="_blank" rel="noreferrer">Voir</a>];
            return [
              <ProductForm key="e" product={p} trigger={<a>Modifier</a>} onSaved={reload} />,
              <Dropdown
                key="s"
                menu={{
                  items: [
                    { key: 'published', label: 'Publier', disabled: p.status === 'published' },
                    { key: 'draft', label: 'Repasser en brouillon', disabled: p.status === 'draft' },
                    { key: 'archived', label: 'Archiver', disabled: p.status === 'archived' },
                  ],
                  onClick: ({ key }) => setStatus.mutate({ id: p.id, status: key as 'draft' | 'published' | 'archived' }),
                }}
              >
                <a>Statut</a>
              </Dropdown>,
            ];
          },
        },
      ]}
    />
  );
}

export default function Page() {
  return (
    <PageContainer title="Équipement — produits et reventes">
      <Suspense>
        <Products />
      </Suspense>
    </PageContainer>
  );
}
