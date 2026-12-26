'use client';

import { ProFormDigit, ProFormSelect, ProFormSwitch, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery } from '@tanstack/react-query';
import { Button, Tag, Typography } from 'antd';
import { useCategories, type Category } from '@/components/equip/use-categories';
import { TaxonomyNotice } from '@/components/content/taxonomy-notice';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { ModalForm } from '@/components/keep-draft';

type CatForm = Omit<Category, 'id' | 'children' | 'description'> & { description?: string };

function CategoryForm({ initial, trigger }: { initial?: Category; trigger: React.ReactElement }) {
  const cats = useCategories();
  const save = useAction((v: CatForm) => (initial ? api(`/api/admin/equip/categories/${initial.id}`, { method: 'PATCH', body: v }) : api('/api/admin/equip/categories', { body: v })), { success: 'Catégorie enregistrée', invalidate: [['equip-categories']] });
  return (
    <ModalForm<CatForm>
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      title={initial ? `Modifier « ${initial.name} »` : 'Nouvelle catégorie'}
      trigger={trigger}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ? { ...initial, description: initial.description ?? undefined } : { parentId: null, position: 0, coefficient: null, active: true }}
      onFinish={async (v) => {
        await save.mutateAsync({ ...v, parentId: v.parentId ?? null, coefficient: v.coefficient ?? null, description: v.description || undefined });
        return true;
      }}
    >
      <ProFormText name="name" label="Nom" rules={[{ required: true, min: 2, max: 80 }]} />
      <ProFormText name="slug" label="Adresse (slug)" rules={[{ required: true, pattern: /^[a-z0-9-]{2,80}$/, message: 'Minuscules, chiffres et tirets.' }]} />
      <ProFormSelect name="parentId" label="Catégorie parente" allowClear placeholder="Aucune (catégorie principale)" options={(cats.data ?? []).filter((c) => c.id !== initial?.id).map((c) => ({ value: c.id, label: c.name }))} />
      <ProFormTextArea name="description" label="Description" fieldProps={{ maxLength: 1000, showCount: true }} />
      <ProFormDigit name="position" label="Ordre" min={0} max={1000} />
      <ProFormDigit name="coefficient" label="Coefficient de prix" min={0.1} max={10} fieldProps={{ step: 0.05 }} tooltip="Multiplie le prix de base des produits de la catégorie. Vide : coefficient général." />
      <ProFormSwitch name="active" label="Active" />
    </ModalForm>
  );
}

/** Arborescence des catégories Equip et coefficients de prix. */
export default function Categories() {
  const cats = useCategories();
  const pricing = useQuery({ queryKey: ['settings'], retry: false, queryFn: () => api<Record<string, unknown>>('/api/admin/settings') });
  const general = (pricing.data?.['equip.pricing'] as { globalCoefficient?: number } | undefined)?.globalCoefficient;
  return (
    // Ligne du coefficient réservée pendant la lecture, avis toujours là : rien ne descend une fois les réglages lus
    <PageContainer title="Équipement — catégories" content={general || pricing.isPending ? <Typography.Text type="secondary">{general ? `Coefficient général : ${general} (modifiable dans Paramètres).` : '\u00a0'}</Typography.Text> : undefined}>
      <TaxonomyNotice scheme="equip.category" />
      <QueryState isPending={cats.isPending} error={cats.error}>
        <ProTable<Category>
          rowKey="id"
          search={false}
          options={false}
          pagination={false}
          dataSource={cats.data ?? []}
          expandable={{ defaultExpandAllRows: true, childrenColumnName: 'children' }}
          toolBarRender={() => [<CategoryForm key="new" trigger={<Button type="primary">Nouvelle catégorie</Button>} />]}
          columns={[
            { title: 'Nom', dataIndex: 'name' },
            { title: 'Adresse', dataIndex: 'slug', render: (_, c) => <Typography.Text code>{c.slug}</Typography.Text> },
            { title: 'Ordre', dataIndex: 'position', width: 80 },
            { title: 'Coefficient', dataIndex: 'coefficient', render: (_, c) => c.coefficient ?? '—' },
            { title: 'État', dataIndex: 'active', render: (_, c) => (c.active ? <Tag color="success">Active</Tag> : <Tag>Masquée</Tag>) },
            { title: '', valueType: 'option', render: (_, c) => [<CategoryForm key="e" initial={c} trigger={<a>Modifier</a>} />] },
          ]}
        />
      </QueryState>
    </PageContainer>
  );
}
