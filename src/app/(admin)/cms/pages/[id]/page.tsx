'use client';

import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Card, Col, DatePicker, Drawer, Form, Input, List, Popconfirm, Row, Select, Space, Switch, Tag, Typography } from 'antd';
import type { Dayjs } from 'dayjs';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BlockEditor, cleanBlocks } from '@/components/cms/block-editor';
import { MediaInput } from '@/components/cms/media-input';
import { openPreview } from '@/components/cms/preview';
import { CMS_STATUS, publicPath, type CmsPage } from '@/components/cms/types';
import { QueryState } from '@/components/query-state';
import { SeoPreview } from '@/components/seo/seo-preview';
import { api, fieldErrors } from '@/lib/api';
import { env } from '@/lib/env';
import { dayjs, fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { CMS_TYPES, RUBRICS } from '@/lib/labels';
import { useStaff } from '@/lib/staff';

type Values = Pick<CmsPage, 'title' | 'slug' | 'excerpt' | 'coverKey' | 'rubric' | 'city' | 'blocks' | 'seo'>;

/**
 * Éditeur d'une page du CMS : contenu en blocs, référencement, publication (immédiate ou programmée) et versions.
 * Brouillon (benchmark Storyblok / Webflow) : « Enregistrer le brouillon » garde les modifications sans toucher au site,
 * « Publier » les applique ; « Aperçu du brouillon » montre la page telle qu'elle sera publiée ; l'historique garde tout.
 */
export default function CmsEditor() {
  const { id } = useParams<{ id: string }>();
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const staff = useStaff();
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [when, setWhen] = useState<Dayjs | null>(null);
  const q = useQuery({ queryKey: ['cms-page', id], queryFn: () => api<CmsPage>(`/api/admin/cms/pages/${id}`) });
  const versions = useQuery({ queryKey: ['cms-versions', id], enabled: versionsOpen, queryFn: async () => (await api<{ items: { version: number; kind: 'draft' | 'published'; createdById: string | null; createdAt: string }[] }>(`/api/admin/cms/pages/${id}/versions`)).items });
  const inv = [['cms-page', id], ['cms-versions', id]];
  useEffect(() => {
    // Un brouillon enregistré est repris dans le formulaire (le site garde la version publiée)
    if (q.data) {
      const d = { ...q.data, ...(q.data.draft ?? {}) };
      form.setFieldsValue({ ...d, seo: { noindex: false, ...d.seo } });
    }
  }, [q.data, form]);

  const body = (v: Values) => ({
    ...v,
    excerpt: v.excerpt?.trim() || null,
    coverKey: v.coverKey || null,
    rubric: v.rubric || null,
    city: v.city?.trim() || null,
    blocks: cleanBlocks(v.blocks),
    seo: Object.fromEntries(Object.entries(v.seo ?? {}).filter(([, x]) => x !== '' && x !== undefined && x !== null)),
  });
  const save = useAction((v: Values) => api<CmsPage>(`/api/admin/cms/pages/${id}/draft`, { method: 'PUT', body: body(v) }), {
    success: 'Brouillon enregistré : le site n’a pas changé',
    invalidate: inv,
  });
  /** « Publier » : enregistre le formulaire dans le brouillon, puis l'applique au site. */
  const publishDraft = useAction(
    async (v: Values) => {
      await api(`/api/admin/cms/pages/${id}/draft`, { method: 'PUT', body: body(v) });
      return api<CmsPage>(`/api/admin/cms/pages/${id}/draft/publish`, { method: 'POST' });
    },
    { success: 'Publié : le site est à jour', invalidate: inv },
  );
  const discard = useAction(() => api(`/api/admin/cms/pages/${id}/draft`, { method: 'DELETE' }), { success: 'Brouillon abandonné', invalidate: inv });
  const showError = (e: unknown) => {
    const errs = fieldErrors(e);
    const list = Object.entries(errs).slice(0, 3).map(([k, m]) => `${k} : ${m}`);
    if (list.length) void message.error(list.join(' — '));
  };
  const submitPublish = () =>
    form
      .validateFields()
      .then((v) => publishDraft.mutate(v, { onError: showError }))
      .catch(() => void message.error('Corrigez les champs signalés avant de publier.'));
  const publication = useAction((v: { action: 'publish' | 'schedule' | 'unpublish' | 'archive'; publishAt?: string }) => api(`/api/admin/cms/pages/${id}/publication`, { body: v }), {
    success: 'Publication mise à jour',
    invalidate: inv,
  });
  const restore = useAction((version: number) => api(`/api/admin/cms/pages/${id}/versions/${version}/restore?to=draft`, { method: 'POST' }), {
    success: 'Version chargée dans le brouillon : publiez pour l’appliquer au site',
    invalidate: inv,
    onSuccess: () => setVersionsOpen(false),
  });

  const p = q.data;
  return (
    <PageContainer
      title={p ? p.title : 'Page'}
      onBack={() => history.back()}
      tags={p ? [<Tag key="t">{CMS_TYPES[p.type] ?? p.type}</Tag>, <Tag key="s" color={CMS_STATUS[p.status]?.color}>{CMS_STATUS[p.status]?.label}</Tag>] : undefined}
      extra={
        p && [
          <Button key="v" onClick={() => setVersionsOpen(true)}>
            Versions (v{p.version})
          </Button>,
          p.status === 'published' && (
            <Button key="see" href={`${env.NEXT_PUBLIC_SITE_URL}${publicPath(p)}`} target="_blank">
              Voir sur le site
            </Button>
          ),
          p.type === 'page' && (
            <Button
              key="preview"
              onClick={() =>
                void openPreview(p.slug, cleanBlocks(form.getFieldValue('blocks'))).then((err) => err && void message.warning(err))
              }
            >
              Aperçu
            </Button>
          ),
          p.type === 'page' && (
            <Button key="preview-m" onClick={() => void openPreview(p.slug, cleanBlocks(form.getFieldValue('blocks')), true).then((err) => err && void message.warning(err))}>
              Aperçu mobile
            </Button>
          ),
          p.type === 'page' && p.draft && (
            <Button key="preview-d" href={`${env.NEXT_PUBLIC_SITE_URL}/apercu?brouillon=${p.id}`} target="_blank">
              Aperçu du brouillon
            </Button>
          ),
          <Button key="save" loading={save.isPending} onClick={() => form.submit()}>
            Enregistrer le brouillon
          </Button>,
          <Popconfirm key="publish" title="Publier ces modifications sur le site ?" okText="Publier" cancelText="Annuler" onConfirm={submitPublish}>
            <Button type="primary" loading={publishDraft.isPending}>
              Publier
            </Button>
          </Popconfirm>,
        ]
      }
    >
      <QueryState isPending={q.isPending} error={q.error}>
        <Form<Values>
          form={form}
          layout="vertical"
          onFinish={(v) => save.mutate(v, { onError: showError })}
        >
          <Row gutter={16}>
            <Col xs={24} xl={16}>
              <Card title="Contenu">
                <Form.Item name="title" label="Titre" rules={[{ required: true, min: 3, max: 160 }]}>
                  <Input />
                </Form.Item>
                <Form.Item name="excerpt" label="Résumé (listes et partages)">
                  <Input.TextArea rows={2} maxLength={300} showCount />
                </Form.Item>
                {p?.draft ? (
                  <Alert
                    type="warning"
                    showIcon
                    style={{ marginBottom: 16 }}
                    title={`Brouillon non publié (${fmtDateTime(p.draftUpdatedAt)} · ${staff.name(p.draftUpdatedById)})`}
                    description={p.status === 'published' ? 'Le site affiche toujours la version publiée. « Publier » applique le brouillon.' : 'La page n’est pas en ligne. « Publier » applique le brouillon et met la page en ligne.'}
                    action={
                      <Popconfirm title="Abandonner le brouillon et revenir à la version publiée ?" okText="Abandonner" cancelText="Annuler" onConfirm={() => discard.mutateAsync(undefined)}>
                        <Button size="small" danger>
                          Abandonner
                        </Button>
                      </Popconfirm>
                    }
                  />
                ) : (
                  <Typography.Paragraph type="secondary" style={{ fontSize: 13 }}>
                    « Enregistrer le brouillon » garde vos modifications sans toucher au site ; « Publier » les met en ligne. Vérifiez avec « Aperçu » ; « Versions » permet de revenir en arrière.
                  </Typography.Paragraph>
                )}
                <BlockEditor />
              </Card>
            </Col>
            <Col xs={24} xl={8}>
              <Card title="Publication">
                <Space orientation="vertical" style={{ width: '100%' }}>
                  <Typography.Text type="secondary">
                    {p?.status === 'published' ? `Publiée le ${fmtDateTime(p.publishedAt)}` : p?.status === 'scheduled' ? `Programmée pour le ${fmtDateTime(p.publishAt)}` : 'Non publiée'}
                  </Typography.Text>
                  <Popconfirm title="Publier ces modifications sur le site ?" okText="Publier" cancelText="Annuler" onConfirm={submitPublish}>
                    <Button type="primary" block loading={publishDraft.isPending}>
                      Publier maintenant
                    </Button>
                  </Popconfirm>
                  <Space.Compact style={{ width: '100%' }}>
                    <DatePicker showTime format="DD/MM/YYYY HH:mm" value={when} onChange={setWhen} disabledDate={(d) => d.isBefore(dayjs(), 'day')} style={{ flex: 1 }} placeholder="Date de publication" />
                    <Button disabled={!when || Boolean(p?.draft)} title={p?.draft ? 'Publiez ou abandonnez d’abord le brouillon' : undefined} onClick={() => when && publication.mutate({ action: 'schedule', publishAt: when.toISOString() })}>
                      Programmer
                    </Button>
                  </Space.Compact>
                  <Space>
                    <Button onClick={() => publication.mutate({ action: 'unpublish' })} disabled={p?.status === 'draft'}>
                      Dépublier
                    </Button>
                    <Popconfirm title="Archiver cette page ?" okText="Archiver" cancelText="Annuler" onConfirm={() => publication.mutateAsync({ action: 'archive' })}>
                      <Button danger>Archiver</Button>
                    </Popconfirm>
                  </Space>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    La programmation porte sur la version publiée : publiez ou abandonnez d’abord un brouillon en cours.
                  </Typography.Text>
                </Space>
              </Card>
              <Card title="Classement" style={{ marginTop: 16 }}>
                <Form.Item name="slug" label="Adresse" rules={[{ required: true, pattern: /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?$/, message: 'Minuscules sans accents, mots séparés par des tirets.' }]}>
                  <Input addonBefore={p ? publicPath({ type: p.type, slug: '' }) : '/'} />
                </Form.Item>
                <Form.Item name="rubric" label="Rubrique">
                  <Select allowClear options={Object.entries(RUBRICS).map(([value, label]) => ({ value, label }))} />
                </Form.Item>
                <Form.Item name="city" label="Ville">
                  <Input maxLength={80} />
                </Form.Item>
                <Form.Item name="coverKey" label="Image de couverture">
                  <MediaInput />
                </Form.Item>
              </Card>
              <Card title="Référencement (Google, IA, réseaux)" style={{ marginTop: 16 }}>
                <SeoPreviewFromForm form={form} type={p?.type ?? 'page'} locale={(p as { locale?: string } | undefined)?.locale} />
                <Form.Item name={['seo', 'title']} label="Titre SEO" extra="60 caractères conseillés (70 au plus) ; sinon le titre de la page." style={{ marginTop: 16 }}>
                  <Input maxLength={70} showCount />
                </Form.Item>
                <Form.Item name={['seo', 'description']} label="Description SEO" extra="70 à 160 caractères. Donnez la réponse dès la première phrase : c'est ce que reprennent Google et les IA.">
                  <Input.TextArea rows={3} maxLength={170} showCount />
                </Form.Item>
                <Form.Item name={['seo', 'ogImage']} label="Image de partage">
                  <MediaInput />
                </Form.Item>
                <Form.Item name={['seo', 'canonical']} label="URL canonique (facultatif)" rules={[{ pattern: /^(\/|https:\/\/)/, message: 'Lien interne (/…) ou https://' }]}>
                  <Input />
                </Form.Item>
                <Form.Item name={['seo', 'noindex']} label="Ne pas indexer (robots noindex)" extra="La page reste visible par lien mais sort de Google, des IA et du plan du site." valuePropName="checked">
                  <Switch />
                </Form.Item>
              </Card>
            </Col>
          </Row>
        </Form>
      </QueryState>
      <Drawer open={versionsOpen} onClose={() => setVersionsOpen(false)} title="Versions (publiées et brouillons)">
        <List
          loading={versions.isPending}
          dataSource={versions.data ?? []}
          renderItem={(v) => (
            <List.Item
              actions={[
                v.version === p?.version ? (
                  <Tag key="c">Actuelle</Tag>
                ) : (
                  <Popconfirm key="r" title={`Charger la version ${v.version} dans le brouillon ?`} okText="Charger" cancelText="Annuler" onConfirm={() => restore.mutateAsync(v.version)}>
                    <a>Charger</a>
                  </Popconfirm>
                ),
              ]}
            >
              <List.Item.Meta
                title={
                  <Space>
                    {`Version ${v.version}`}
                    <Tag color={v.kind === 'draft' ? 'warning' : 'success'}>{v.kind === 'draft' ? 'Brouillon' : 'Publiée'}</Tag>
                  </Space>
                }
                description={`${fmtDateTime(v.createdAt)} · ${staff.name(v.createdById)}`}
              />
            </List.Item>
          )}
        />
      </Drawer>
    </PageContainer>
  );
}

/** Aperçu Google / partage, mis à jour pendant la saisie. */
function SeoPreviewFromForm({ form, type, locale }: { form: ReturnType<typeof Form.useForm<Values>>[0]; type: string; locale?: string }) {
  const title = Form.useWatch(['seo', 'title'], form) as string | undefined;
  const pageTitle = Form.useWatch('title', form) as string | undefined;
  const description = Form.useWatch(['seo', 'description'], form) as string | undefined;
  const excerpt = Form.useWatch('excerpt', form) as string | undefined;
  const slug = (Form.useWatch('slug', form) as string | undefined) ?? '';
  const ogImage = Form.useWatch(['seo', 'ogImage'], form) as string | undefined;
  const cover = Form.useWatch('coverKey', form) as string | undefined;
  const noindex = Form.useWatch(['seo', 'noindex'], form) as boolean | undefined;
  return <SeoPreview title={title || pageTitle || ''} description={description || excerpt || ''} path={publicPath({ type, slug, locale })} image={ogImage || cover} noindex={noindex} />;
}
