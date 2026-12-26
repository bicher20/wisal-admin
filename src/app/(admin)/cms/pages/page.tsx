'use client';

import { ProFormSelect, ProFormText, type ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { Button, Tag } from 'antd';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import { useTrashConfirm } from '@/components/content/shared';
import { CMS_STATUS, type CmsPageRow } from '@/components/cms/types';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { CMS_TYPES } from '@/lib/labels';
import { ExampleTag } from '@/components/example-tag';
import { ModalForm } from '@/components/keep-draft';

/** Pages, articles, guides, FAQ, pages ville et pages légales du site. */
export default function CmsPages() {
  const router = useRouter();
  const ref = useRef<ActionType>(null);
  const trashConfirm = useTrashConfirm();
  const trash = useAction((v: { id: string; reason?: string }) => api(`/api/admin/content/pages/${v.id}`, { method: 'DELETE', body: v.reason ? { reason: v.reason } : {} }), { success: 'Page mise à la corbeille', onSuccess: () => ref.current?.reload() });
  const create = useAction((v: { type: string; title: string; slug: string }) => api<{ id: string }>('/api/admin/cms/pages', { body: { ...v, seo: { noindex: false } } }), {
    success: 'Brouillon créé',
    onSuccess: (r) => router.push(`/cms/pages/${r.id}`),
  });
  return (
    <PageContainer title="Pages et articles">
      <ProTable<CmsPageRow>
        actionRef={ref}
        rowKey="id"
        options={{ reload: true, density: false, setting: false }}
        search={{ labelWidth: 'auto', searchText: 'Filtrer', resetText: 'Réinitialiser' }}
        toolBarRender={() => [
          <ModalForm<{ type: string; title: string; slug: string }>
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
            key="new"
            title="Nouvelle page"
            trigger={<Button type="primary">Nouvelle page</Button>}
            modalProps={{ destroyOnHidden: true }}
            initialValues={{ type: 'article' }}
            onFinish={async (v) => {
              await create.mutateAsync(v);
              return true;
            }}
          >
            <ProFormSelect name="type" label="Type" options={Object.entries(CMS_TYPES).map(([value, label]) => ({ value, label }))} rules={[{ required: true }]} />
            <ProFormText name="title" label="Titre" rules={[{ required: true, min: 3, max: 160 }]} />
            <ProFormText name="slug" label="Adresse" placeholder="ex. bien-choisir-son-local" rules={[{ required: true, pattern: /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?$/, message: 'Minuscules sans accents, mots séparés par des tirets.' }]} />
          </ModalForm>,
        ]}
        request={async (params) => {
          const items = (await api<{ items: CmsPageRow[] }>('/api/admin/cms/pages', { query: { type: params.type } })).items;
          const q = typeof params.title === 'string' ? params.title.toLowerCase() : '';
          const filtered = items.filter((p) => (!q || p.title.toLowerCase().includes(q) || p.slug.includes(q)) && (!params.status || p.status === params.status));
          return { data: filtered, success: true, total: filtered.length };
        }}
        pagination={{ pageSize: 25 }}
        columns={[
          { title: 'Titre', dataIndex: 'title', render: (_, p) => <><Link href={`/cms/pages/${p.id}`}>{p.title}</Link><ExampleTag row={p} /></> },
          { title: 'Type', dataIndex: 'type', valueType: 'select', valueEnum: Object.fromEntries(Object.entries(CMS_TYPES).map(([k, v]) => [k, { text: v }])) },
          { title: 'Adresse', dataIndex: 'slug', search: false },
          { title: 'Statut', dataIndex: 'status', valueType: 'select', valueEnum: Object.fromEntries(Object.entries(CMS_STATUS).map(([k, v]) => [k, { text: v.label }])), render: (_, p) => <Tag color={CMS_STATUS[p.status]?.color}>{CMS_STATUS[p.status]?.label ?? p.status}{p.status === 'scheduled' && p.publishAt ? ` · ${fmtDateTime(p.publishAt)}` : ''}</Tag> },
          { title: 'Version', dataIndex: 'version', search: false, width: 80 },
          { title: 'Modifiée le', dataIndex: 'updatedAt', search: false, render: (_, p) => fmtDateTime(p.updatedAt) },
          {
            title: '',
            valueType: 'option',
            width: 170,
            render: (_, p) =>
              p.type === 'legal' ? null : (
                <a key="d" onClick={() => trashConfirm(p.title, null, (reason) => trash.mutateAsync({ id: p.id, reason }))}>
                  Mettre à la corbeille
                </a>
              ),
          },
        ]}
      />
    </PageContainer>
  );
}
