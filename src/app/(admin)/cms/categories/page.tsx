'use client';

import { ProFormSelect, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { Alert, App, Form, Button, Card, Col, Descriptions, Empty, InputNumber, Menu, Modal, Row, Space, Tag, Tree, Typography } from 'antd';
import { Select } from '@/components/select';
import type { TreeProps } from 'antd';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { RUBRICS } from '@/lib/labels';
import { ModalForm } from '@/components/keep-draft';

/** Champ propre à une liste (ex. coefficient de prix des catégories Équipement), enregistré dans `extra`. */
type ExtraField = { key: string; label: string; type: 'number'; min: number; max: number; step?: number; help?: string };
type Scheme = { key: string; rubric: string; label: string; depth: 1 | 2; allowCreate: boolean; fields?: ExtraField[] };
type Overview = { schemes: Scheme[]; dedicated: { rubric: string; label: string; adminPath: string }[]; icons: string[] };
type Term = {
  id: string;
  scheme: string;
  parentId: string | null;
  code: string;
  slug: string;
  labelFr: string;
  labelAr: string | null;
  description: string | null;
  icon: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  sortOrder: number;
  status: 'active' | 'archived';
  locked: boolean;
  mergedIntoId: string | null;
  extra?: Record<string, unknown>;
  usage: Record<string, number>;
  usageTotal: number;
};
type SchemeTree = { scheme: Scheme; items: Term[]; orphans: { code: string; usage: Record<string, number> }[] };
type TermForm = { labelFr: string; labelAr?: string; description?: string; icon?: string; seoTitle?: string; seoDescription?: string; slug?: string; parentId?: string | null; extra?: Record<string, number | null | undefined> };

const usageText = (u: Record<string, number>) =>
  Object.entries(u)
    .map(([k, n]) => `${k} : ${n}`)
    .join(' · ');

function TermModal({ scheme, tree, icons, initial, parentId, trigger }: { scheme: Scheme; tree: Term[]; icons: string[]; initial?: Term; parentId?: string | null; trigger: React.ReactElement }) {
  const [form] = Form.useForm<TermForm>();
  const save = useAction(
    (v: TermForm) => {
      const extra = scheme.fields?.length ? Object.fromEntries(scheme.fields.map((f) => [f.key, typeof v.extra?.[f.key] === 'number' ? v.extra[f.key] : null])) : undefined;
      const body = { labelFr: v.labelFr, labelAr: v.labelAr || null, description: v.description || null, icon: v.icon || null, seoTitle: v.seoTitle || null, seoDescription: v.seoDescription || null, ...(v.slug ? { slug: v.slug } : {}), ...(extra ? { extra } : {}) };
      return initial ? api(`/api/admin/taxonomy/terms/${initial.id}`, { method: 'PATCH', body }) : api(`/api/admin/taxonomy/schemes/${scheme.key}/terms`, { body: { ...body, parentId: v.parentId ?? null } });
    },
    { success: 'Catégorie enregistrée', invalidate: [['taxonomy']] },
  );
  const roots = tree.filter((t) => !t.parentId && t.status === 'active');
  return (
    <ModalForm<TermForm>
      draftId={initial?.id ?? `${scheme.key}:${parentId ?? ''}`}
      form={form}
      // Formulaire vide à chaque nouvelle création (sinon la saisie précédente réapparaît)
      onOpenChange={(open) => open && !initial && form.resetFields()}
      title={initial ? `Modifier « ${initial.labelFr} »` : 'Nouvelle catégorie'}
      trigger={trigger}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ? { ...initial, extra: initial.extra as TermForm['extra'], labelAr: initial.labelAr ?? undefined, description: initial.description ?? undefined, icon: initial.icon ?? undefined, seoTitle: initial.seoTitle ?? undefined, seoDescription: initial.seoDescription ?? undefined } : { parentId: parentId ?? null }}
      onFinish={async (v) => {
        await save.mutateAsync(v);
        return true;
      }}
    >
      {initial?.locked ? <Alert type="info" showIcon style={{ marginBottom: 16 }} title="Valeur liée à une règle métier : vous pouvez la renommer, la traduire et la réordonner." /> : null}
      <ProFormText name="labelFr" label="Libellé" rules={[{ required: true, min: 2, max: 80 }]} />
      {!initial && scheme.depth === 2 ? <ProFormSelect name="parentId" label="Catégorie parente" allowClear placeholder="Aucune (catégorie principale)" options={roots.map((r) => ({ value: r.id, label: r.labelFr }))} /> : null}
      <ProFormText name="labelAr" label="Libellé en arabe" fieldProps={{ dir: 'rtl' }} />
      <ProFormTextArea name="description" label="Description" fieldProps={{ maxLength: 500, showCount: true }} />
      <ProFormSelect name="icon" label="Icône (facultative)" allowClear showSearch options={icons.map((i) => ({ value: i, label: i }))} />
      <ProFormText name="seoTitle" label="Titre pour Google" fieldProps={{ maxLength: 70, showCount: true }} />
      <ProFormTextArea name="seoDescription" label="Description pour Google" fieldProps={{ maxLength: 170, showCount: true }} />
 {(scheme.fields ?? []).map((f) => (
        <Form.Item key={f.key} name={['extra', f.key]} label={f.label} extra={f.help}>
          <InputNumber min={f.min} max={f.max} step={f.step ?? 0.1} style={{ width: 200 }} placeholder="Vide : hérité" />
        </Form.Item>
      ))}
      <ProFormText name="slug" label="Adresse (slug)" tooltip="Laissez vide pour la générer depuis le libellé." rules={[{ pattern: /^[a-z0-9]+(-[a-z0-9]+)*$/, message: 'Minuscules, chiffres et tirets.' }]} />
      {initial ? (
        <Typography.Text type="secondary">
          Code enregistré dans les contenus : <Typography.Text code>{initial.code}</Typography.Text> (ne change jamais).
        </Typography.Text>
      ) : null}
    </ModalForm>
  );
}

type MergePreview = { source: { label: string }; target: { label: string }; usage: Record<string, number>; total: number };

function MergeModal({ term, tree, onClose }: { term: Term; tree: Term[]; onClose: () => void }) {
  const [targetId, setTargetId] = useState<string>();
  const preview = useQuery({ queryKey: ['taxonomy-merge', term.id, targetId], enabled: !!targetId, queryFn: () => api<MergePreview>(`/api/admin/taxonomy/terms/${term.id}/merge-preview`, { query: { targetId } }) });
  const merge = useAction(() => api(`/api/admin/taxonomy/terms/${term.id}/merge`, { body: { targetId } }), { success: 'Catégories fusionnées', invalidate: [['taxonomy']], onSuccess: onClose });
  return (
    <Modal open title={`Fusionner « ${term.labelFr} » dans…`} okText="Fusionner" cancelText="Annuler" okButtonProps={{ danger: true, disabled: !preview.data, loading: merge.isPending }} onOk={() => merge.mutate(undefined)} onCancel={onClose} destroyOnHidden>
      <Select
        style={{ width: '100%' }}
        placeholder="Catégorie de destination"
        value={targetId}
        onChange={setTargetId}
        showSearch
        optionFilterProp="label"
        data-testid="term-merge-target"
        options={tree.filter((t) => t.id !== term.id && t.status === 'active').map((t) => ({ value: t.id, label: t.labelFr }))}
      />
      {preview.data ? (
        <Descriptions size="small" column={1} bordered style={{ marginTop: 16 }}>
          <Descriptions.Item label="Contenus réaffectés">{preview.data.total ? usageText(preview.data.usage) : 'Aucun'}</Descriptions.Item>
          <Descriptions.Item label="Après la fusion">« {preview.data.source.label} » est archivée ; ses contenus et alertes passent dans « {preview.data.target.label} ».</Descriptions.Item>
        </Descriptions>
      ) : preview.error ? (
        <Alert type="error" style={{ marginTop: 16 }} title={(preview.error as Error).message} />
      ) : null}
    </Modal>
  );
}

function SchemeEditor({ schemeKey, icons }: { schemeKey: string; icons: string[] }) {
  const { modal } = App.useApp();
  const data = useQuery({ queryKey: ['taxonomy', schemeKey], queryFn: () => api<SchemeTree>(`/api/admin/taxonomy/schemes/${schemeKey}`) });
  const [merging, setMerging] = useState<Term>();
  const reorder = useAction((v: { parentId: string | null; ids: string[] }) => api(`/api/admin/taxonomy/schemes/${schemeKey}/reorder`, { body: v }), { success: 'Ordre enregistré', invalidate: [['taxonomy']] });
  const move = useAction((v: { id: string; parentId: string | null }) => api(`/api/admin/taxonomy/terms/${v.id}/move`, { body: { parentId: v.parentId } }), { success: 'Catégorie déplacée', invalidate: [['taxonomy']] });
  const act = useAction((v: { id: string; action: 'archive' | 'restore' | 'delete' }) => (v.action === 'delete' ? api(`/api/admin/taxonomy/terms/${v.id}`, { method: 'DELETE' }) : api(`/api/admin/taxonomy/terms/${v.id}/${v.action}`, { body: {} })), {
    success: 'Catégorie mise à jour',
    invalidate: [['taxonomy']],
  });
  const items = useMemo(() => data.data?.items ?? [], [data.data]);
  const scheme = data.data?.scheme;
  const siblings = (parentId: string | null) => items.filter((t) => t.parentId === parentId).sort((a, b) => a.sortOrder - b.sortOrder);

  /** Monter / descendre (alternative clavier au glisser-déposer). */
  const shift = (t: Term, delta: -1 | 1) => {
    const list = siblings(t.parentId).map((s) => s.id);
    const i = list.indexOf(t.id);
    const j = i + delta;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j]!, list[i]!];
    reorder.mutate({ parentId: t.parentId, ids: list });
  };

  const onDrop: TreeProps['onDrop'] = (info) => {
    const dragged = items.find((t) => t.id === info.dragNode.key);
    const target = items.find((t) => t.id === info.node.key);
    if (!dragged || !target) return;
    // Déposé « dans » une catégorie principale : devient sa sous-catégorie (listes à deux niveaux)
    if (!info.dropToGap) {
      if (scheme?.depth === 2 && !target.parentId && dragged.parentId !== target.id) move.mutate({ id: dragged.id, parentId: target.id });
      return;
    }
    const parentId = target.parentId;
    if (parentId !== dragged.parentId) {
      move.mutate({ id: dragged.id, parentId });
      return;
    }
    const list = siblings(parentId)
      .map((s) => s.id)
      .filter((id) => id !== dragged.id);
    const rel = info.dropPosition - Number(String(info.node.pos).split('-').pop());
    const at = list.indexOf(target.id) + (rel > 0 ? 1 : 0);
    list.splice(Math.max(0, at), 0, dragged.id);
    reorder.mutate({ parentId, ids: list });
  };

  const title = (t: Term) => (
    <Space size={6} wrap data-testid={`term-${t.code}`}>
      <Typography.Text strong={!t.parentId} delete={!!t.mergedIntoId}>
        {t.labelFr}
      </Typography.Text>
      {t.status === 'archived' ? <Tag>{t.mergedIntoId ? 'Fusionnée' : 'Archivée'}</Tag> : null}
      {t.locked ? <Tag color="gold">Règle métier</Tag> : null}
      {t.usageTotal ? <Typography.Text type="secondary" style={{ fontSize: 12 }}>{usageText(t.usage)}</Typography.Text> : null}
      {scheme ? (
        <span onClick={(e) => e.stopPropagation()}>
          <Space size={8}>
            <a aria-label="Monter" onClick={() => shift(t, -1)}>
              ↑
            </a>
            <a aria-label="Descendre" onClick={() => shift(t, 1)}>
              ↓
            </a>
            <TermModal scheme={scheme} tree={items} icons={icons} initial={t} trigger={<a>Modifier</a>} />
            {scheme.depth === 2 && !t.parentId && scheme.allowCreate ? <TermModal scheme={scheme} tree={items} icons={icons} parentId={t.id} trigger={<a>Sous-catégorie</a>} /> : null}
            {!t.locked && t.status === 'active' ? <a onClick={() => setMerging(t)}>Fusionner</a> : null}
            {!t.locked && !t.mergedIntoId ? (
              <a onClick={() => act.mutate({ id: t.id, action: t.status === 'active' ? 'archive' : 'restore' })}>{t.status === 'active' ? 'Archiver' : 'Restaurer'}</a>
            ) : null}
            {!t.locked && t.usageTotal === 0 ? (
              <a onClick={() => modal.confirm({ title: `Supprimer « ${t.labelFr} » ?`, okText: 'Supprimer', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => act.mutateAsync({ id: t.id, action: 'delete' }) })}>Supprimer</a>
            ) : null}
          </Space>
        </span>
      ) : null}
    </Space>
  );

  const treeData = siblings(null).map((r) => ({ key: r.id, title: title(r), children: siblings(r.id).map((c) => ({ key: c.id, title: title(c), isLeaf: true })) }));

  return (
    <QueryState isPending={data.isPending} error={data.error}>
      {scheme ? (
        <Card
          title={scheme.label}
          extra={scheme.allowCreate ? <TermModal scheme={scheme} tree={items} icons={icons} trigger={<Button type="primary" data-testid="term-new">Nouvelle catégorie</Button>} /> : <Tag>Ajout réservé au développement (règles métier)</Tag>}
        >
          {data.data?.orphans.length ? (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              title="Valeurs trouvées dans les contenus mais absentes de la liste"
              description={data.data.orphans.map((o) => `${o.code} (${usageText(o.usage)})`).join(', ')}
            />
          ) : null}
          <Typography.Paragraph type="secondary">Glissez une catégorie pour changer l’ordre{scheme.depth === 2 ? ' ou la déposer dans une autre (sous-catégorie)' : ''} ; les flèches font de même au clavier. Une catégorie utilisée ne se supprime pas : fusionnez-la pour réaffecter ses contenus.</Typography.Paragraph>
          {treeData.length ? <Tree blockNode draggable={{ icon: false }} defaultExpandAll treeData={treeData} onDrop={onDrop} selectable={false} /> : <Empty description="Aucune catégorie" />}
        </Card>
      ) : null}
      {merging ? <MergeModal term={merging} tree={items} onClose={() => setMerging(undefined)} /> : null}
    </QueryState>
  );
}

/** Contenus > Catégories : catégories et sous-catégories de chaque rubrique, gérées sans code. */
export default function CategoriesPage() {
  return (
    <Suspense>
      <Categories />
    </Suspense>
  );
}

function Categories() {
  const overview = useQuery({ queryKey: ['taxonomy', 'overview'], queryFn: () => api<Overview>('/api/admin/taxonomy') });
  // Lien direct vers une liste (?liste=equip.category), depuis les écrans de catégories des catalogues
  const [selected, setSelected] = useState<string | undefined>(useSearchParams().get('liste') ?? undefined);
  const schemes = useMemo(() => overview.data?.schemes ?? [], [overview.data]);
  const current = selected ?? schemes[0]?.key;
  const byRubric = useMemo(() => {
    const m = new Map<string, Scheme[]>();
    for (const s of schemes) m.set(s.rubric, [...(m.get(s.rubric) ?? []), s]);
    return m;
  }, [schemes]);
  return (
    <PageContainer title="Catégories" content="Listes de chaque rubrique (métiers, types de biens, thèmes, types de travaux…) : utilisées par les formulaires de dépôt, les filtres, les alertes et les pages du site.">
      <QueryState isPending={overview.isPending} error={overview.error}>
        <Row gutter={[16, 16]}>
          <Col xs={24} md={7}>
            <Menu
              mode="inline"
              selectedKeys={current ? [current] : []}
              onClick={(e) => setSelected(e.key)}
              items={[...byRubric.entries()].map(([rubric, list]) => ({ type: 'group' as const, key: rubric, label: RUBRICS[rubric] ?? rubric, children: list.map((s) => ({ key: s.key, label: s.label })) }))}
            />
            {!!overview.data?.dedicated.length && (
              <Card size="small" title="Catalogues à table dédiée" style={{ marginTop: 16 }}>
                <Space orientation="vertical">
                  {overview.data.dedicated.map((d) => (
                    <Link key={d.rubric} href={d.adminPath}>
                      {d.label}
                    </Link>
                  ))}
                </Space>
              </Card>
            )}
          </Col>
          <Col xs={24} md={17}>{current ? <SchemeEditor key={current} schemeKey={current} icons={overview.data?.icons ?? []} /> : null}</Col>
        </Row>
      </QueryState>
    </PageContainer>
  );
}
