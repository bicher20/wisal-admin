'use client';

import { ProFormDigit, ProFormSelect, ProFormText } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { App, Button, Typography } from 'antd';
import { useSupplyCategories, type SupplyCategory } from '@/components/supply/api';
import { TaxonomyNotice } from '@/components/content/taxonomy-notice';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { ModalForm } from '@/components/keep-draft';

type F = { name: string; slug?: string; parentId?: string | null; position?: number };

function CategoryForm({ initial, parentId, trigger }: { initial?: SupplyCategory; parentId?: string | null; trigger: React.ReactElement }) {
  const cats = useSupplyCategories();
  const save = useAction(
    (v: F) => {
      const body = { name: v.name, ...(v.slug ? { slug: v.slug } : {}), parentId: v.parentId ?? null, ...(v.position !== undefined ? { position: v.position } : {}) };
      return initial ? api(`/api/admin/supply/categories/${initial.id}`, { method: 'PATCH', body }) : api('/api/admin/supply/categories', { body });
    },
    { success: 'Catégorie enregistrée', invalidate: [['supply-categories']] },
  );
  return (
    <ModalForm<F>
      draftId={initial?.id ?? `sous:${parentId ?? ''}`}
      title={initial ? `Modifier « ${initial.name} »` : 'Nouvelle catégorie'}
      trigger={trigger}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ? { name: initial.name, slug: initial.slug, parentId } : { parentId: parentId ?? null }}
      onFinish={async (v) => {
        await save.mutateAsync(v);
        return true;
      }}
    >
      <ProFormText name="name" label="Nom" rules={[{ required: true, min: 2, max: 80 }]} />
      <ProFormText name="slug" label="Adresse (slug)" tooltip="Laissez vide pour la générer depuis le nom." rules={[{ pattern: /^[a-z0-9-]{2,120}$/, message: 'Minuscules, chiffres et tirets.' }]} />
      <ProFormSelect name="parentId" label="Catégorie parente" allowClear placeholder="Aucune (catégorie principale)" options={(cats.data ?? []).filter((c) => c.id !== initial?.id).map((c) => ({ value: c.id, label: c.name }))} />
      <ProFormDigit name="position" label="Ordre" min={0} max={1000} />
    </ModalForm>
  );
}

/** Supply : arborescence des catégories (deux niveaux, comme la boutique). */
export default function SupplyCategories() {
  const { modal } = App.useApp();
  const cats = useSupplyCategories();
  const del = useAction((id: string) => api(`/api/admin/supply/categories/${id}`, { method: 'DELETE' }), { success: 'Catégorie supprimée', invalidate: [['supply-categories']] });
  const parentOf = (id: string) => (cats.data ?? []).find((c) => c.children?.some((k) => k.id === id))?.id ?? null;
  return (
    <PageContainer title="Fournitures — catégories">
      <TaxonomyNotice scheme="supply.category" />
      <QueryState isPending={cats.isPending} error={cats.error}>
        <ProTable<SupplyCategory>
          rowKey="id"
          search={false}
          options={false}
          pagination={false}
          dataSource={(cats.data ?? []).map((c) => ({ ...c, children: c.children?.length ? c.children : undefined }))}
          expandable={{ defaultExpandAllRows: true }}
          toolBarRender={() => [<CategoryForm key="n" trigger={<Button type="primary">Nouvelle catégorie</Button>} />]}
          columns={[
            { title: 'Nom', dataIndex: 'name' },
            { title: 'Adresse', dataIndex: 'slug', render: (_, c) => <Typography.Text code>{c.slug}</Typography.Text> },
            {
              title: '',
              valueType: 'option',
              width: 260,
              render: (_, c) => [
                <CategoryForm key="e" initial={c} parentId={parentOf(c.id)} trigger={<a>Modifier</a>} />,
                ...(parentOf(c.id) ? [] : [<CategoryForm key="s" parentId={c.id} trigger={<a>Sous-catégorie</a>} />]),
                <a key="d" onClick={() => modal.confirm({ title: `Supprimer « ${c.name} » ?`, okText: 'Supprimer', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => del.mutateAsync(c.id) })}>
                  Supprimer
                </a>,
              ],
            },
          ]}
        />
      </QueryState>
    </PageContainer>
  );
}
