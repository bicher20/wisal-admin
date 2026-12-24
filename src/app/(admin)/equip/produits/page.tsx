'use client';

import { PageContainer, ProTable, type ActionType } from '@ant-design/pro-components';
import { Alert, Button, Drawer, Dropdown, Segmented, Space, Tag, Typography } from 'antd';
import { useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState } from 'react';
import { ProductForm, type AdminProduct } from '@/components/equip/product-form';
import { ResaleForm } from '@/components/equip/resale-form';
import { ResaleReview } from '@/components/equip/resale-review';
import { trashDuration, useTrashConfirm, useTrashDays } from '@/components/content/shared';
import { api, ApiError } from '@/lib/api';
import { differences } from '@/lib/changes';
import { env } from '@/lib/env';
import { fmtMad } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useCan } from '@/lib/session';
import { CONDITIONS, PRICE_MODES, PRODUCT_STATUS } from '@/lib/labels';
import { pageQuery, pageResult } from '@/lib/table';
import { ExampleTag } from '@/components/example-tag';

function Products() {
  const sp = useSearchParams();
  const can = useCan();
  // Modération sans le catalogue : l'API ne lui donne que les reventes des praticiens, et la décision
  const catalog = can('can_manage_catalog');
  const [refused, setRefused] = useState(false);
  const ref = useRef<ActionType>(null);
  const reload = () => ref.current?.reload();
  const [view, setView] = useState<'exclude' | 'only'>('exclude');
  const trashConfirm = useTrashConfirm();
  const trashDays = useTrashDays();
  const trash = useAction((v: { id: string; reason?: string }) => api(`/api/admin/equip/products/${v.id}`, { method: 'DELETE', body: v.reason ? { reason: v.reason } : {} }), { success: `Produit mis à la corbeille (restaurable pendant ${trashDuration(trashDays)})`, onSuccess: reload });
  const restore = useAction((id: string) => api(`/api/admin/equip/products/${id}/restore`, { body: {} }), { success: 'Produit restauré', onSuccess: reload });
  const submit = useAction((id: string) => api(`/api/admin/equip/resales/${id}/submit`, { body: {} }), { success: 'Envoyée en vérification', onSuccess: reload });
  const setStatus = useAction(async (v: { p: AdminProduct; status: 'draft' | 'published' | 'archived' }) => {
    // La ligne affichée doit être à jour ; description et photos se relisent dans « Modifier »
    if (v.status === 'published') {
      const names = differences(v.p, await api<AdminProduct>(`/api/equip/products/${v.p.slug}`), { name: 'Nom', brand: 'Marque', model: 'Modèle', condition: 'État', priceMode: 'Mode de prix', price: 'Prix' });
      if (names.length) {
        reload();
        throw new ApiError(409, 'CHANGED_SINCE', `Rien n’a été publié : ${names.join(', ')} ${names.length > 1 ? 'ont' : 'a'} changé depuis l’affichage. La liste est actualisée : relisez, puis publiez.`);
      }
    }
    return api(`/api/admin/equip/products/${v.p.id}/status`, { body: { status: v.status } });
  }, { success: 'Statut mis à jour', onSuccess: reload });
  const [review, setReview] = useState<AdminProduct | null>(null);
  if (refused) return <Alert type="info" showIcon title="Accès refusé" description="La vérification des reventes ne vous est pas encore ouverte : elle le sera à la prochaine mise à jour. D’ici là, demandez à un super admin." />;
  return (
    <>
      <ProTable<AdminProduct>
        actionRef={ref}
        rowKey="id"
        options={{ reload: true, density: false, setting: false }}
        form={{ initialValues: { status: sp.get('statut') ?? undefined } }}
        search={{ labelWidth: 'auto', searchText: 'Rechercher', resetText: 'Réinitialiser' }}
        params={{ trash: view }}
        toolBarRender={() => (!catalog ? [] : [
          <Segmented key="v" value={view} onChange={(v) => setView(v as typeof view)} options={[{ value: 'exclude', label: 'Produits' }, { value: 'only', label: 'Corbeille' }]} />,
          // Choisir le compte du praticien demande l'accès aux membres (GET /api/admin/content/owners)
          can('can_manage_content') && <ResaleForm key="resale" trigger={<Button data-testid="new-resale">Revente au nom d’un praticien</Button>} onSaved={reload} />,
          <ProductForm key="new" trigger={<Button type="primary">Nouveau produit</Button>} onSaved={reload} />,
        ])}
        request={async (params) => {
          const p = pageQuery(params);
          try {
            const items = (await api<{ items: AdminProduct[] }>('/api/admin/equip/products', { query: { q: params.q, status: params.status, seller: catalog ? params.seller : undefined, trash: view, limit: p.limit, offset: p.offset } })).items;
            return pageResult(items, p.current, p.pageSize);
          } catch (e) {
            // API d'avant : liste réservée au catalogue
            if (catalog || !(e instanceof ApiError) || e.status !== 403) throw e;
            setRefused(true);
            return pageResult<AdminProduct>([], p.current, p.pageSize);
          }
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
          { title: 'Vendeur', dataIndex: 'seller', search: catalog ? undefined : false, valueType: 'select', valueEnum: { wisal: { text: 'Wisal' }, practitioner: { text: 'Praticien (revente)' } }, render: (_, p) => (p.sellerType === 'wisal' ? <Tag color="blue">Wisal</Tag> : <Tag>{p.sellerName ?? 'Praticien'}</Tag>) },
          { title: 'Statut', dataIndex: 'status', valueType: 'select', valueEnum: Object.fromEntries(Object.entries(PRODUCT_STATUS).map(([k, v]) => [k, { text: v.label }])), render: (_, p) => <Tag color={PRODUCT_STATUS[p.status]?.color}>{PRODUCT_STATUS[p.status]?.label ?? p.status}</Tag> },
          {
            title: '',
            valueType: 'option',
            width: 260,
            render: (_, p) => {
              const del = catalog && (
                <a key="t" style={{ color: 'var(--ant-color-error)' }} onClick={() => trashConfirm(p.name, null, (reason) => trash.mutateAsync({ id: p.id, reason }))} data-testid={`trash-${p.id}`}>
                  Corbeille
                </a>
              );
              if (view === 'only')
                return [
                  <a key="r" onClick={() => restore.mutate(p.id)} data-testid={`restore-${p.id}`}>
                    Restaurer
                  </a>,
                ];
              if (p.sellerType === 'practitioner' && ['draft', 'rejected'].includes(p.status) && !catalog) return [];
              if (p.sellerType === 'practitioner' && ['draft', 'rejected'].includes(p.status))
                return [
                  <ProductForm key="e" product={p} trigger={<a>Modifier / photos</a>} onSaved={reload} />,
                  <a key="s" onClick={() => submit.mutate(p.id)}>
                    Envoyer en vérification
                  </a>,
                  del,
                ];
              if (p.sellerType === 'practitioner')
                return p.status === 'pending_review' && !can('can_moderate')
                  ? [<Typography.Text key="m" type="secondary">Décision de la modération</Typography.Text>, del]
                  : p.status === 'pending_review'
                  ? [
                      <Button key="v" size="small" type="primary" onClick={() => setReview(p)}>
                        Examiner
                      </Button>,
                      del,
                    ]
                  : [p.status === 'published' && <a key="s" href={`${env.NEXT_PUBLIC_SITE_URL}/equip/${p.slug}`} target="_blank" rel="noreferrer">Voir</a>, del];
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
                    onClick: ({ key }) => setStatus.mutate({ p, status: key as 'draft' | 'published' | 'archived' }),
                  }}
                >
                  <a>Statut</a>
                </Dropdown>,
                del,
              ];
            },
          },
        ]}
      />
      <Drawer open={!!review} onClose={() => setReview(null)} size={640} title={review ? `Vérifier « ${review.name} »` : ''} destroyOnHidden>
        {review && <ResaleReview key={review.id} p={review} onDone={() => { setReview(null); reload(); }} />}
      </Drawer>
    </>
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
