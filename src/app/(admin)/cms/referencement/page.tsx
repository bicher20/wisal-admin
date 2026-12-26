'use client';

import { PageContainer } from '@/components/page-container';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Col, Form, Input, InputNumber, Row, Switch, Table, Tabs, Tag, Typography } from 'antd';
import Link from 'next/link';
import { useState } from 'react';
import { MediaInput } from '@/components/cms/media-input';
import { publicPath } from '@/components/cms/types';
import { QueryState } from '@/components/query-state';
import { SeoPreview } from '@/components/seo/seo-preview';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { api } from '@/lib/api';
import { NOTHING } from '@/lib/changes';
import { env } from '@/lib/env';
import { fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { CMS_TYPES, RUBRIC_SEO_DEFAULTS, RUBRICS } from '@/lib/labels';

type Missing = {
  pages: { id: string; type: string; slug: string; locale: string; title: string; issues: string[]; updatedAt: string }[];
  rubricsWithoutDescription: string[];
};
type RubricSeo = { title?: string; description?: string; ogImage?: string; noindex?: boolean };

/** Référencement : contenus à compléter et titres/descriptions des pages d'accueil de rubrique. */
export default function SeoPage() {
  return (
    <PageContainer title="Référencement (Google et IA)" content="Titres, descriptions et indexation des contenus. Le plan du site, robots.txt et llms.txt sont générés automatiquement.">
      <Tabs
        items={[
          { key: 'missing', label: 'Contenus sans description', children: <MissingReport /> },
          { key: 'rubrics', label: 'Pages des rubriques', children: <RubricsEditor /> },
          { key: 'categories', label: 'Pages catégories', children: <CategoryPages /> },
          { key: 'files', label: 'Fichiers pour les robots', children: <RobotFiles /> },
        ]}
      />
    </PageContainer>
  );
}

function MissingReport() {
  const q = useQuery({ queryKey: ['seo-missing'], queryFn: () => api<Missing>('/api/admin/seo/missing') });
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {q.data && (
        <>
          {q.data.rubricsWithoutDescription.length > 0 && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message={`Rubriques sans description personnalisée : ${q.data.rubricsWithoutDescription.map((r) => RUBRICS[r] ?? r).join(', ')}`}
              description="La description par défaut du site est utilisée. Complétez-la dans l’onglet « Pages des rubriques »."
            />
          )}
          <Table
            rowKey="id"
            size="middle"
            dataSource={q.data.pages}
            pagination={{ pageSize: 20 }}
            locale={{ emptyText: 'Tous les contenus publiés ont une description.' }}
            columns={[
              { title: 'Contenu', dataIndex: 'title', render: (t: string, r) => <Link href={`/cms/pages/${r.id}`}>{t}</Link> },
              { title: 'Type', dataIndex: 'type', width: 120, render: (t: string) => CMS_TYPES[t] ?? t },
              { title: 'Adresse', width: 260, render: (_, r) => <Typography.Text type="secondary">{publicPath(r)}</Typography.Text> },
              { title: 'À corriger', dataIndex: 'issues', render: (xs: string[]) => xs.map((x) => <Tag key={x} color={x === 'Aucune description' ? 'error' : 'warning'}>{x}</Tag>) },
              { title: 'Modifié', dataIndex: 'updatedAt', width: 160, render: fmtDateTime },
            ]}
          />
        </>
      )}
    </QueryState>
  );
}

const seoFields = (r?: RubricSeo): RubricSeo => ({ noindex: false, ...r });

function RubricsEditor() {
  const read = () => api<Partial<Record<string, RubricSeo>>>('/api/admin/seo/rubrics');
  const q = useQuery({ queryKey: ['seo-rubrics'], queryFn: read });
  const qc = useQueryClient();
  const [rubric, setRubric] = useState('immo');
  const [form] = Form.useForm<RubricSeo>();
  const kept = useKeptForm(form, rubric, q.data && seoFields(q.data[rubric]), { ogImage: 'Image de partage' });
  const save = useAction(
    async ({ rubric: sent, onto }: { rubric: string; onto: OntoFresh }) => {
      // L'API reçoit toutes les rubriques : elles sont relues juste avant, et seuls les champs changés ici sont posés dessus
      const now = await read();
      const merged = onto(seoFields(now[sent]), () => qc.setQueryData(['seo-rubrics'], now));
      if (!merged) return null;
      const clean = Object.fromEntries(Object.entries(merged).filter(([k, x]) => x !== '' && x !== undefined && x !== null && !(k === 'noindex' && x === false)));
      const value = { ...now, [sent]: clean };
      await api('/api/admin/seo/rubrics', { method: 'PUT', body: { value } });
      return value;
    },
    {
      success: (value) => (value ? 'Référencement de la rubrique enregistré' : NOTHING),
      // Toutes les rubriques partent ensemble : la suivante doit repartir de celle-ci sans attendre la relecture
      onSuccess: (value) => value && void qc.setQueryData(['seo-rubrics'], value),
      invalidate: [['seo-rubrics'], ['seo-missing']],
    },
  );
  const title = Form.useWatch('title', form) ?? '';
  const description = Form.useWatch('description', form) ?? '';
  const ogImage = Form.useWatch('ogImage', form);
  const noindex = Form.useWatch('noindex', form);
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      <Row gutter={24}>
        <Col xs={24} lg={6}>
          <Card size="small" title="Rubrique">
            {Object.entries(RUBRICS).map(([k, label]) => (
              <Button key={k} type={k === rubric ? 'primary' : 'text'} block style={{ textAlign: 'left', justifyContent: 'flex-start' }} onClick={() => setRubric(k)}>
                {label} {q.data?.[k]?.description ? '' : <Tag style={{ marginLeft: 8 }}>par défaut</Tag>}
                {kept.unsaved.includes(k) && <Tag color="warning" style={{ marginLeft: 8 }}>non enregistré</Tag>}
              </Button>
            ))}
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          {kept.notice()}
          <Form form={form} layout="vertical" onFinish={() => void kept.save(save.mutateAsync({ rubric, onto: kept.edit() }))}>
            <Form.Item name="title" label="Titre SEO" extra="60 caractères conseillés. Laisser vide pour garder le titre par défaut (affiché en gris).">
              <Input maxLength={70} showCount placeholder={RUBRIC_SEO_DEFAULTS[rubric]?.title} />
            </Form.Item>
            <Form.Item name="description" label="Description SEO" extra="70 à 160 caractères, réponse directe dès la première phrase.">
              <Input.TextArea rows={4} maxLength={170} showCount placeholder={RUBRIC_SEO_DEFAULTS[rubric]?.description} />
            </Form.Item>
            <Form.Item name="ogImage" label="Image de partage">
              <MediaInput />
            </Form.Item>
            <Form.Item name="noindex" label="Ne pas indexer cette rubrique" valuePropName="checked" extra="À n’utiliser que pour une rubrique pas encore ouverte au public.">
              <Switch />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={save.isPending}>Enregistrer</Button>
          </Form>
        </Col>
        <Col xs={24} lg={8}>
          <SeoPreview title={title || RUBRIC_SEO_DEFAULTS[rubric]?.title || RUBRICS[rubric] || ''} description={description || RUBRIC_SEO_DEFAULTS[rubric]?.description || ''} path={`/${rubric}`} image={ogImage} noindex={noindex} />
        </Col>
      </Row>
    </QueryState>
  );
}

type CategoryRow = { rubric: string; slug: string; label: string; path: string; count: number; indexable: boolean; seoTitle: string | null; seoDescription: string | null; description: string | null; parentSlug: string | null };
const CATEGORY_RUBRIC_LABELS: Record<string, string> = { immo: 'Immobilier (type de bien)', career: 'Emploi (métier)', equip: 'Équipement', academy: 'Formation (thème)' };

/**
 * Pages catégories (#51) : une page par catégorie (Immobilier, Emploi, Équipement, Formation). Leurs textes (nom, adresse,
 * introduction, titre et description SEO) se règlent dans Contenus > Catégories ; ici, l'état d'indexation et le seuil.
 */
function CategoryPages() {
  const q = useQuery({ queryKey: ['seo-categories'], queryFn: () => api<{ items: CategoryRow[]; minItems: number }>('/api/seo/categories') });
  const [min, setMin] = useState<number | null>(null);
  const save = useAction((value: number) => api('/api/admin/settings/seo.categoryMinItems', { method: 'PUT', body: { value } }), { success: 'Seuil enregistré', invalidate: [['seo-categories']] });
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {q.data && (
        <>
          <Card size="small" style={{ marginBottom: 16 }}>
            <Typography.Paragraph type="secondary">
              Une page catégorie n’est indexée par Google (et listée dans le plan du site) qu’à partir de ce nombre de contenus publiés. En dessous, elle reste visible sur le site mais en « noindex » : pas de page vide dans les résultats de recherche.
            </Typography.Paragraph>
            <Form layout="inline" onFinish={() => min !== null && save.mutate(min)}>
              <Form.Item label="Contenus minimum pour indexer">
                <InputNumber min={1} max={50} value={min ?? q.data.minItems} onChange={(v) => setMin(typeof v === 'number' ? v : null)} data-testid="category-min-items" />
              </Form.Item>
              <Button type="primary" htmlType="submit" loading={save.isPending} disabled={min === null || min === q.data.minItems}>
                Enregistrer
              </Button>
            </Form>
          </Card>
          <Table<CategoryRow>
            rowKey="path"
            size="small"
            pagination={{ pageSize: 50 }}
            dataSource={q.data.items}
            columns={[
              { title: 'Rubrique', dataIndex: 'rubric', width: 190, render: (r: string) => CATEGORY_RUBRIC_LABELS[r] ?? r, filters: Object.entries(CATEGORY_RUBRIC_LABELS).map(([value, text]) => ({ value, text })), onFilter: (v, r) => r.rubric === v },
              { title: 'Catégorie', dataIndex: 'label', render: (l: string, r) => (r.parentSlug ? <span>↳ {l}</span> : l) },
              { title: 'Adresse', dataIndex: 'path', render: (p: string) => <a href={`${env.NEXT_PUBLIC_SITE_URL}${p}`} target="_blank" rel="noreferrer">{p}</a> },
              { title: 'Contenus', dataIndex: 'count', width: 100, sorter: (a, b) => a.count - b.count },
              { title: 'Google', dataIndex: 'indexable', width: 120, render: (i: boolean) => (i ? <Tag color="success">Indexée</Tag> : <Tag>Non indexée</Tag>) },
              { title: 'Textes', key: 'texts', width: 160, render: (_: unknown, r) => (r.seoTitle && r.seoDescription ? <Tag color="success">Rédigés</Tag> : <Tag color="warning">Par défaut</Tag>) },
            ]}
          />
          <Typography.Paragraph type="secondary" style={{ marginTop: 12 }}>
            Rédiger l’introduction, le titre et la description d’une catégorie : <Link href="/cms/categories">Contenus › Catégories</Link>. Sans texte rédigé, la page utilise les modèles de Libellés et listes (groupe « Pages de recherche et listes », clés « categorie.… »).
          </Typography.Paragraph>
        </>
      )}
    </QueryState>
  );
}

function RobotFiles() {
  const files = [
    { path: '/robots.txt', what: 'Autorise tous les moteurs et robots IA (GPTBot, ClaudeBot, PerplexityBot, Google-Extended…) et exclut les espaces privés.' },
    { path: '/sitemap.xml', what: 'Index des plans du site, une section par rubrique, mis à jour automatiquement à chaque publication.' },
    { path: '/llms.txt', what: 'Présentation du site pour les assistants IA (ChatGPT, Claude, Perplexity…).' },
    { path: '/llms-full.txt', what: 'Version détaillée : rubriques, derniers guides et pages par section.' },
    { path: '/villes', what: 'Pages villes : leur texte d’introduction se rédige comme une page de type « Page ville » avec l’adresse « immo-fes », « transfer-rabat », « career-casablanca »…' },
  ];
  return (
    <Table
      rowKey="path"
      pagination={false}
      dataSource={files}
      columns={[
        { title: 'Fichier', dataIndex: 'path', width: 200, render: (p: string) => <a href={`${env.NEXT_PUBLIC_SITE_URL}${p}`} target="_blank" rel="noreferrer">{p}</a> },
        { title: 'Rôle', dataIndex: 'what' },
      ]}
    />
  );
}
