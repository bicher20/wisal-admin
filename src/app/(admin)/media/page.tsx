'use client';

import { TagSelect } from '@/components/tags/tag-select';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { ProFormDigit, ProFormText, ProFormTextArea, type ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Drawer, Form, Input, Space, Switch, Tabs, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { TaxonomyNotice } from '@/components/content/taxonomy-notice';
import { QueryState } from '@/components/query-state';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { api } from '@/lib/api';
import { NOTHING } from '@/lib/changes';
import { fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { ExampleTag } from '@/components/example-tag';
import { ModalForm } from '@/components/keep-draft';

type MediaCategory = { id: string; slug: string; name: string; description: string | null; sortOrder: number; count: number };
type Page = { id: string; type: string; slug: string; title: string; status: string; updatedAt: string; publishedAt?: string | null };
type Meta = { pageId: string; categoryId: string | null; tags: string[]; tagItems?: { slug: string; label: string; facet: string }[]; sources: { label: string; url: string }[]; featured: boolean; updatedAt: string | null };

const useMediaCategories = () => useQuery({ queryKey: ['media-categories'], queryFn: async () => (await api<{ items: MediaCategory[] }>('/api/admin/media/categories')).items });

function CategoryForm({ initial, trigger }: { initial?: MediaCategory; trigger: React.ReactElement }) {
  type F = { slug: string; name: string; description?: string; sortOrder?: number };
  const save = useAction(
    (v: F) => {
      const body = { ...v, description: v.description?.trim() ? v.description.trim() : null, sortOrder: v.sortOrder ?? 0 };
      return initial ? api(`/api/admin/media/categories/${initial.id}`, { method: 'PATCH', body }) : api('/api/admin/media/categories', { body });
    },
    { success: 'Rubrique enregistrée', invalidate: [['media-categories']] },
  );
  return (
    <ModalForm<F>
      title={initial ? `Modifier « ${initial.name} »` : 'Nouvelle rubrique éditoriale'}
      trigger={trigger}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ? { ...initial, description: initial.description ?? undefined } : { sortOrder: 0 }}
      onFinish={async (v) => {
        await save.mutateAsync(v);
        return true;
      }}
    >
      <ProFormText name="name" label="Nom" rules={[{ required: true, min: 2, max: 60 }]} />
      <ProFormText name="slug" label="Adresse (slug)" tooltip="Utilisée dans /media/<adresse>." rules={[{ required: true, pattern: /^[a-z0-9]+(-[a-z0-9]+)*$/, max: 80, message: 'Minuscules sans accents, mots séparés par des tirets.' }]} />
      <ProFormTextArea name="description" label="Description" fieldProps={{ maxLength: 300, showCount: true }} />
      <ProFormDigit name="sortOrder" label="Ordre d’affichage" min={0} max={1000} />
    </ModalForm>
  );
}

function Categories() {
  const { modal } = App.useApp();
  const cats = useMediaCategories();
  const del = useAction((id: string) => api(`/api/admin/media/categories/${id}`, { method: 'DELETE' }), { success: 'Rubrique supprimée', invalidate: [['media-categories']] });
  return (
    <QueryState isPending={cats.isPending} error={cats.error}>
      <TaxonomyNotice scheme="media.category" />
      <ProTable<MediaCategory>
        rowKey="id"
        search={false}
        options={false}
        pagination={false}
        dataSource={cats.data ?? []}
        headerTitle="Rubriques éditoriales des actualités"
        toolBarRender={() => [<CategoryForm key="n" trigger={<Button type="primary">Nouvelle rubrique</Button>} />]}
        columns={[
          { title: 'Nom', dataIndex: 'name' },
          { title: 'Adresse', dataIndex: 'slug', render: (_, c) => <Typography.Text code>/media/{c.slug}</Typography.Text> },
          { title: 'Description', dataIndex: 'description', ellipsis: true },
          { title: 'Articles publiés', dataIndex: 'count', width: 140 },
          { title: 'Ordre', dataIndex: 'sortOrder', width: 80 },
          {
            title: '',
            valueType: 'option',
            width: 160,
            render: (_, c) => [
              <CategoryForm key="e" initial={c} trigger={<a>Modifier</a>} />,
              <a key="d" onClick={() => modal.confirm({ title: `Supprimer « ${c.name} » ?`, content: c.count > 0 ? 'Les articles de cette rubrique n’auront plus de rubrique.' : undefined, okText: 'Supprimer', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => del.mutateAsync(c.id) })}>
                Supprimer
              </a>,
            ],
          },
        ]}
      />
    </QueryState>
  );
}

const metaFields = (m: Meta) => ({ categoryId: m.categoryId, tags: m.tags, sources: m.sources, featured: m.featured });

/** Métadonnées Media d'un article ou guide (rubrique, mots-clés, sources, mise en avant). Le contenu se modifie dans le CMS. */
function MetaEditor({ page, onDone }: { page: Page; onDone: () => void }) {
  const qc = useQueryClient();
  const cats = useMediaCategories();
  const meta = useQuery({ queryKey: ['media-meta', page.id], queryFn: () => api<Meta>(`/api/admin/media/articles/${page.id}/meta`) });
  const [form] = Form.useForm<Omit<Meta, 'pageId' | 'updatedAt'>>();
  const kept = useKeptForm(form, page.id, meta.data && metaFields(meta.data), { sources: 'Sources' });
  const save = useAction(
    async (onto: OntoFresh) => {
      const now = await api<Meta>(`/api/admin/media/articles/${page.id}/meta`);
      const v = onto(metaFields(now), () => qc.setQueryData(['media-meta', page.id], now));
      return v && api(`/api/admin/media/articles/${page.id}/meta`, { method: 'PUT', body: { categoryId: v.categoryId ?? null, tags: v.tags ?? [], sources: (v.sources ?? []).filter((x) => x?.label && x?.url), featured: !!v.featured } });
    },
    { success: (r) => (r === null ? NOTHING : 'Métadonnées enregistrées'), invalidate: [['media-meta', page.id], ['media-categories']], onSuccess: onDone },
  );
  return (
    <QueryState isPending={meta.isPending} error={meta.error}>
      {kept.notice({ categoryId: Object.fromEntries((cats.data ?? []).map((c) => [c.id, c.name])), tags: Object.fromEntries((meta.data?.tagItems ?? []).map((t) => [t.slug, t.label])) })}
      <Form form={form} layout="vertical" onFinish={() => void kept.save(save.mutateAsync(kept.edit()))}>
        <Form.Item name="categoryId" label="Rubrique">
          <Select allowClear placeholder="Aucune rubrique" options={(cats.data ?? []).map((c) => ({ value: c.id, label: c.name }))} />
        </Form.Item>
        <Form.Item name="tags" label="Tags" tooltip="10 au plus, choisis dans le vocabulaire commun (Contenus > Tags) ou créés en les saisissant ; servent aux filtres, aux pages tag et aux suggestions entre rubriques." rules={[{ type: 'array', max: 10, message: '10 tags au plus.' }]}>
          <TagSelect target="page" allowCreate known={meta.data?.tagItems} data-testid="media-tags" />
        </Form.Item>
        <Typography.Text strong>Sources</Typography.Text>
        <Form.List name="sources">
          {(fields, { add, remove }) => (
            <Space orientation="vertical" style={{ width: '100%', marginTop: 8 }}>
              {fields.map((f) => (
                <Space key={f.key} align="start" style={{ display: 'flex' }}>
                  <Form.Item name={[f.name, 'label']} rules={[{ required: true, min: 2, max: 160, message: 'Libellé requis.' }]} style={{ marginBottom: 0 }}>
                    <Input placeholder="Libellé (ex. OMS, 2024)" style={{ width: 220 }} />
                  </Form.Item>
                  <Form.Item name={[f.name, 'url']} rules={[{ required: true, pattern: /^https:\/\/\S+$/, message: 'Adresse https:// requise.' }]} style={{ marginBottom: 0 }}>
                    <Input placeholder="https://…" style={{ width: 280 }} />
                  </Form.Item>
                  <Button aria-label="Retirer la source" icon={<DeleteOutlined />} onClick={() => remove(f.name)} />
                </Space>
              ))}
              {fields.length < 20 && (
                <Button icon={<PlusOutlined />} onClick={() => add({ label: '', url: '' })}>
                  Ajouter une source
                </Button>
              )}
            </Space>
          )}
        </Form.List>
        <Form.Item name="featured" label="Mise en avant sur l’accueil des actualités" valuePropName="checked" style={{ marginTop: 16 }}>
          <Switch />
        </Form.Item>
        <Space>
          <Button type="primary" htmlType="submit" loading={save.isPending}>
            Enregistrer
          </Button>
          <Link href={`/cms/pages/${page.id}`}>Modifier le contenu dans le CMS</Link>
        </Space>
      </Form>
    </QueryState>
  );
}

function Articles() {
  const ref = useRef<ActionType>(null);
  const [type, setType] = useState<'article' | 'guide'>('article');
  const [open, setOpen] = useState<Page | null>(null);
  return (
    <>
      <ProTable<Page>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        params={{ type }}
        headerTitle="Articles et guides (contenu dans le CMS, métadonnées ici)"
        toolBarRender={() => [
          <Select key="t" aria-label="Type" value={type} onChange={setType} style={{ width: 140 }} options={[{ value: 'article', label: 'Articles' }, { value: 'guide', label: 'Guides' }]} />,
          <Link key="n" href="/cms/pages">
            <Button>Nouveau contenu (CMS)</Button>
          </Link>,
        ]}
        request={async () => ({ data: (await api<{ items: Page[] }>('/api/admin/cms/pages', { query: { type } })).items, success: true })}
        pagination={{ pageSize: 20, showSizeChanger: false }}
        onRow={(p) => ({ onClick: () => setOpen(p), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Titre', dataIndex: 'title', ellipsis: true, render: (_, p) => <><a>{p.title}</a><ExampleTag row={p} /></> },
          { title: 'Statut', dataIndex: 'status', width: 120, render: (_, p) => (p.status === 'published' ? <Tag color="success">Publié</Tag> : p.status === 'scheduled' ? <Tag color="blue">Programmé</Tag> : <Tag>Brouillon</Tag>) },
          { title: 'Mise à jour', dataIndex: 'updatedAt', width: 160, render: (_, p) => fmtDateTime(p.updatedAt) },
        ]}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} size={640} title={open ? `Métadonnées — ${open.title}` : ''} destroyOnHidden>
        {open && <MetaEditor page={open} onDone={() => setOpen(null)} />}
      </Drawer>
    </>
  );
}

/** Wisal Media : rubriques éditoriales et métadonnées des articles (mots-clés, sources, mise en avant). */
export default function MediaAdmin() {
  return (
    <PageContainer title="Actualités">
      <Tabs
        destroyOnHidden
        items={[
          { key: 'articles', label: 'Articles et guides', children: <Articles /> },
          { key: 'rubriques', label: 'Rubriques', children: <Categories /> },
        ]}
      />
    </PageContainer>
  );
}
