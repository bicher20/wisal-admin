'use client';

import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { App, Button, Card, Col, DatePicker, Drawer, Form, Input, List, Popconfirm, Row, Select, Space, Switch, Tag, Typography } from 'antd';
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

/** Éditeur d'une page du CMS : contenu en blocs, référencement, publication (immédiate ou programmée) et versions. */
export default function CmsEditor() {
  const { id } = useParams<{ id: string }>();
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const staff = useStaff();
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [when, setWhen] = useState<Dayjs | null>(null);
  const q = useQuery({ queryKey: ['cms-page', id], queryFn: () => api<CmsPage>(`/api/admin/cms/pages/${id}`) });
  const versions = useQuery({ queryKey: ['cms-versions', id], enabled: versionsOpen, queryFn: async () => (await api<{ items: { version: number; createdById: string | null; createdAt: string }[] }>(`/api/admin/cms/pages/${id}/versions`)).items });
  const inv = [['cms-page', id], ['cms-versions', id]];
  useEffect(() => {
    if (q.data) form.setFieldsValue({ ...q.data, seo: { noindex: false, ...q.data.seo } });
  }, [q.data, form]);

  const save = useAction(
    (v: Values) =>
      api<CmsPage>(`/api/admin/cms/pages/${id}`, {
        method: 'PATCH',
        body: {
          ...v,
          excerpt: v.excerpt?.trim() || null,
          coverKey: v.coverKey || null,
          rubric: v.rubric || null,
          city: v.city?.trim() || null,
          blocks: cleanBlocks(v.blocks),
          seo: Object.fromEntries(Object.entries(v.seo ?? {}).filter(([, x]) => x !== '' && x !== undefined && x !== null)),
        },
      }),
    { success: 'Enregistré (nouvelle version)', invalidate: inv },
  );
  const publication = useAction((v: { action: 'publish' | 'schedule' | 'unpublish' | 'archive'; publishAt?: string }) => api(`/api/admin/cms/pages/${id}/publication`, { body: v }), {
    success: 'Publication mise à jour',
    invalidate: inv,
  });
  const restore = useAction((version: number) => api(`/api/admin/cms/pages/${id}/versions/${version}/restore`, { method: 'POST' }), {
    success: 'Version restaurée',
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
          <Button key="save" type="primary" loading={save.isPending} onClick={() => form.submit()}>
            Enregistrer
          </Button>,
        ]
      }
    >
      <QueryState isPending={q.isPending} error={q.error}>
        <Form<Values>
          form={form}
          layout="vertical"
          onFinish={(v) =>
            save.mutate(v, {
              onError: (e) => {
                const errs = fieldErrors(e);
                const list = Object.entries(errs).slice(0, 3).map(([k, m]) => `${k} : ${m}`);
                if (list.length) void message.error(list.join(' — '));
              },
            })
          }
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
                {p?.status === 'published' && (
                  <Typography.Paragraph type="secondary" style={{ fontSize: 13 }}>
                    Page en ligne : « Enregistrer » met le site à jour aussitôt. Vérifiez d’abord avec « Aperçu » ; en cas d’erreur, « Versions » permet de revenir en arrière.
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
                  <Popconfirm title="Publier la dernière version enregistrée ?" okText="Publier" cancelText="Annuler" onConfirm={() => publication.mutateAsync({ action: 'publish' })}>
                    <Button type="primary" block loading={publication.isPending}>
                      Publier maintenant
                    </Button>
                  </Popconfirm>
                  <Space.Compact style={{ width: '100%' }}>
                    <DatePicker showTime format="DD/MM/YYYY HH:mm" value={when} onChange={setWhen} disabledDate={(d) => d.isBefore(dayjs(), 'day')} style={{ flex: 1 }} placeholder="Date de publication" />
                    <Button disabled={!when} onClick={() => when && publication.mutate({ action: 'schedule', publishAt: when.toISOString() })}>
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
                    Enregistrez avant de publier : la publication porte sur la dernière version enregistrée.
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
      <Drawer open={versionsOpen} onClose={() => setVersionsOpen(false)} title="Versions enregistrées">
        <List
          loading={versions.isPending}
          dataSource={versions.data ?? []}
          renderItem={(v) => (
            <List.Item
              actions={[
                v.version === p?.version ? (
                  <Tag key="c">Actuelle</Tag>
                ) : (
                  <Popconfirm key="r" title={`Restaurer la version ${v.version} ?`} okText="Restaurer" cancelText="Annuler" onConfirm={() => restore.mutateAsync(v.version)}>
                    <a>Restaurer</a>
                  </Popconfirm>
                ),
              ]}
            >
              <List.Item.Meta title={`Version ${v.version}`} description={`${fmtDateTime(v.createdAt)} · ${staff.name(v.createdById)}`} />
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
