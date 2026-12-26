'use client';

import { PageContainer } from '@/components/page-container';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Col, Drawer, Form, Input, List, Popconfirm, Row, Space, Switch, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BlockEditor, cleanBlocks } from '@/components/cms/block-editor';
import { MediaInput } from '@/components/cms/media-input';
import { openPreview } from '@/components/cms/preview';
import { assertComplete, CMS_STATUS, publicPath, type CmsPage } from '@/components/cms/types';
import { QueryState } from '@/components/query-state';
import { SeoPreview } from '@/components/seo/seo-preview';
import { api, ApiError, apiWithNewFields } from '@/lib/api';
import { env } from '@/lib/env';
import { DateTimePicker } from '@/components/date-time';
import { dayjs, fmtDateTime, horlogeMaroc } from '@/lib/format';
import { loaded, thenStep, useAction } from '@/lib/hooks';
import { CMS_TYPES, RUBRICS } from '@/lib/labels';
import { useMe } from '@/lib/session';
import { useStaff } from '@/lib/staff';
import { KeepDraft } from '@/components/keep-draft';
import { removeDraft } from '@/lib/form-drafts';

/** État de la page sur lequel le rédacteur travaille : renvoyé à l'enregistrement, pour ne pas effacer le travail d'un autre (A10-7). */
type Base = { version: number; draftUpdatedAt: string | null };
/** `saved` : le brouillon était déjà enregistré quand un collègue a enregistré le sien (seconde étape de « Publier »). */
type Conflict = Base & { saved?: boolean; draftUpdatedById?: string | null; updatedById?: string | null };
const baseOf = (p: Base): Base => ({ version: p.version, draftUpdatedAt: p.draftUpdatedAt });

type Values = Pick<CmsPage, 'title' | 'slug' | 'excerpt' | 'coverKey' | 'rubric' | 'city' | 'blocks' | 'seo'>;

/**
 * Éditeur d'une page du CMS : contenu en blocs, référencement, publication (immédiate ou programmée) et versions.
 * Brouillon (benchmark Storyblok / Webflow) : « Enregistrer le brouillon » garde les modifications sans toucher au site,
 * « Publier » les applique ; « Aperçu du brouillon » montre la page telle qu'elle sera publiée ; l'historique garde tout.
 * Deux rédacteurs sur la même page : l'enregistrement est refusé et le second choisit, son texte restant à l'écran (A10-7).
 */
export default function CmsEditor() {
  const { id } = useParams<{ id: string }>();
  const { message, modal } = App.useApp();
  const { data: me } = useMe();
  const [form] = Form.useForm<Values>();
  const staff = useStaff();
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [when, setWhen] = useState<string | null>(null);
  const qc = useQueryClient();
  // Jamais relue d'un cache : l'éditeur part toujours de l'état actuel de la page
  const q = useQuery({ queryKey: ['cms-page', id], staleTime: 0, gcTime: 0, queryFn: () => api<CmsPage>(`/api/admin/cms/pages/${id}`) });
  const versions = useQuery({ queryKey: ['cms-versions', id], enabled: versionsOpen, queryFn: async () => (await api<{ items: { version: number; kind: 'draft' | 'published'; createdById: string | null; createdAt: string }[] }>(`/api/admin/cms/pages/${id}/versions`)).items });
  const base = useRef<Base | null>(null);
  const clean = useRef('');
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const typed = useCallback(() => JSON.stringify(form.getFieldsValue(true)), [form]);
  /** Remplit le formulaire avec la page (brouillon enregistré s'il existe : le site garde la version publiée). */
  const load = useCallback(
    (page: CmsPage) => {
      const d = { ...page, ...(page.draft ?? {}) };
      form.setFieldsValue({ ...d, seo: { noindex: false, ...d.seo } });
      base.current = baseOf(page);
      clean.current = JSON.stringify(form.getFieldsValue(true));
      setConflict(null);
    },
    [form],
  );
  useEffect(() => {
    // Une relecture en arrière-plan ne remplace jamais un texte en cours de saisie
    if (q.data && (!base.current || typed() === clean.current)) load(q.data);
  }, [q.data, load, typed]);
  /** L'écran (statut, brouillon, versions) suit la page renvoyée par une écriture, sans toucher ni au texte ni à `base`. */
  const show = (page: CmsPage) => {
    qc.setQueryData(['cms-page', id], page);
    void qc.invalidateQueries({ queryKey: ['cms-versions', id] });
  };
  /** Texte enregistré : le formulaire reprend la page, sauf ce qui a été tapé depuis l'envoi. */
  const written = (page: CmsPage, sent: string) => {
    removeDraft('page');
    setConflict(null);
    if (typed() === sent) load(page);
    else clean.current = sent;
    show(page);
  };

  const body = (v: Values) => ({
    ...v,
    excerpt: v.excerpt?.trim() || null,
    coverKey: v.coverKey || null,
    rubric: v.rubric || null,
    city: v.city?.trim() || null,
    blocks: cleanBlocks(v.blocks),
    seo: Object.fromEntries(Object.entries(v.seo ?? {}).filter(([, x]) => x !== '' && x !== undefined && x !== null)),
  });
  /**
   * Enregistre le brouillon. `forSchedule` : la page sortira plus tard. L'API en place avant le contrôle de `base` ne publiait
   * pas le brouillon à l'heure dite, mais le contenu de la page : il y est donc écrit (page hors ligne, le site ne change pas).
   */
  const putDraft = async (v: Values, forSchedule: boolean): Promise<CmsPage> => {
    assertComplete(v, loaded(q.data));
    let oldApi = false;
    let page = await apiWithNewFields<CmsPage>(`/api/admin/cms/pages/${id}/draft`, { method: 'PUT', body: { ...body(v), base: base.current ?? undefined } }, ['base'], () => (oldApi = true));
    base.current = baseOf(page);
    if (oldApi && page.status !== 'published' && (forSchedule || page.status === 'scheduled')) {
      await api(`/api/admin/cms/pages/${id}`, { method: 'PATCH', body: body(v) });
      page = await api<CmsPage>(`/api/admin/cms/pages/${id}/draft`, { method: 'DELETE' });
      base.current = baseOf(page);
    }
    // Même si la suite échoue (publication, programmation), le brouillon est enregistré : l'écran le montre
    show(page);
    return page;
  };
  // Page modifiée par quelqu'un d'autre depuis l'ouverture : rien n'est enregistré, le texte reste à l'écran
  const onError = (e: unknown) => {
    if (!(e instanceof ApiError) || e.code !== 'PAGE_CHANGED') return false;
    setConflict((e.details as Conflict | undefined) ?? { version: 0, draftUpdatedAt: null });
    void message.warning(
      (e.details as Conflict | undefined)?.saved
        ? 'Page non publiée : votre brouillon a été enregistré, puis quelqu’un d’autre a enregistré le sien. Votre texte est toujours à l’écran.'
        : 'Rien n’a été enregistré : cette page a été modifiée par quelqu’un d’autre. Votre texte est toujours à l’écran.',
      6,
    );
    return true;
  };
  const save = useAction((v: { values: Values; sent: string }) => putDraft(v.values, false), {
    success: (page) => (page.status === 'scheduled' ? 'Brouillon enregistré : il sortira à la date programmée' : 'Brouillon enregistré : le site n’a pas changé'),
    onSuccess: (page, v) => written(page, v.sent),
    onError,
  });
  /** « Publier » : enregistre le formulaire dans le brouillon, puis l'applique au site. */
  const publishDraft = useAction(
    async (v: { values: Values; sent: string }) => {
      await putDraft(v.values, false);
      const page = await thenStep('Brouillon enregistré, mais page non publiée :', () => api<CmsPage>(`/api/admin/cms/pages/${id}/draft/publish`, { body: { base: base.current } }));
      base.current = baseOf(page);
      return page;
    },
    { success: 'Publié : le site est à jour', onSuccess: (page, v) => written(page, v.sent), onError },
  );
  /** « Programmer » : enregistre d'abord le formulaire, puis programme ; la page sort avec son dernier brouillon (A04-1). */
  const schedule = useAction(
    async (v: { values: Values; sent: string; publishAt: string }) => {
      await putDraft(v.values, true);
      return thenStep('Brouillon enregistré, mais page non programmée :', () => api<CmsPage>(`/api/admin/cms/pages/${id}/publication`, { body: { action: 'schedule', publishAt: v.publishAt } }));
    },
    {
      success: (page) => `Publication programmée pour le ${fmtDateTime(page.publishAt)}`,
      onSuccess: (page, v) => {
        written(page, v.sent);
        setWhen(null);
      },
      onError,
    },
  );
  /**
   * Avant de remplacer le brouillon : la page est relue (l'API ne contrôle pas encore `base` ici). Un brouillon enregistré
   * depuis l'ouverture n'a pas été vu : on demande. Rend l'état à remplacer, ou null si la personne renonce.
   */
  const checked = async (): Promise<Base | null> => {
    const now = await api<CmsPage>(`/api/admin/cms/pages/${id}`);
    if (now.version === base.current?.version && now.draftUpdatedAt === base.current.draftUpdatedAt) return baseOf(now);
    const go = await new Promise<boolean>((resolve) =>
      modal.confirm({
        title: 'La page a changé depuis que vous l’avez ouverte',
        content: `${now.draftUpdatedAt ? `Un brouillon plus récent existe (${fmtDateTime(now.draftUpdatedAt)} · ${staff.name(now.draftUpdatedById)}).` : 'Une autre version a été publiée.'} Il sera remplacé ; il reste dans « Versions ».`,
        okText: 'Remplacer quand même',
        cancelText: 'Annuler',
        okButtonProps: { danger: true },
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      }),
    );
    return go ? baseOf(now) : null;
  };
  const replaced = (page: CmsPage | null) => {
    if (!page) return;
    load(page);
    show(page);
  };
  const discard = useAction(
    async () => {
      const seen = await checked();
      return seen && api<CmsPage>(`/api/admin/cms/pages/${id}/draft`, { method: 'DELETE', body: { base: seen } });
    },
    { success: (page) => (page ? 'Brouillon abandonné' : 'Rien n’a été changé'), onSuccess: replaced, onError },
  );
  const reload = async () => {
    const r = await q.refetch();
    // En échec, `r.data` est l'ancienne page : la charger effacerait la saisie
    if (r.isSuccess) load(r.data);
    else void message.error('La page n’a pas pu être rechargée. Votre texte est toujours à l’écran.');
  };
  /** Formulaire vérifié, puis transmis à l'action avec l'état exact de la saisie à l'envoi. */
  const submit = (run: (v: { values: Values; sent: string }) => void) =>
    form
      .validateFields()
      .then((values) => run({ values, sent: typed() }))
      .catch(() => void message.error('Corrigez les champs signalés.'));
  const submitPublish = () => submit((v) => publishDraft.mutate(v));
  const submitSchedule = () => {
    if (!when || !dayjs(when).isAfter(dayjs())) return void message.error('Choisissez une date à venir.');
    void submit((v) => schedule.mutate({ ...v, publishAt: when }));
  };
  const publication = useAction((v: { action: 'unpublish' | 'archive' }) => api<CmsPage>(`/api/admin/cms/pages/${id}/publication`, { body: v }), {
    success: 'Publication mise à jour',
    // `base` reste celle de l'ouverture : un brouillon enregistré entre-temps par un collègue n'a pas été lu
    onSuccess: show,
  });
  const restore = useAction(async (version: number) => (await checked()) && api<CmsPage>(`/api/admin/cms/pages/${id}/versions/${version}/restore?to=draft`, { method: 'POST' }), {
    success: (page) => (page ? 'Version chargée dans le brouillon : publiez pour l’appliquer au site' : 'Rien n’a été changé'),
    onSuccess: (page) => {
      replaced(page);
      if (page) setVersionsOpen(false);
    },
  });
  const slug = Form.useWatch('slug', form) as string | undefined;

  const p = q.data;
  const live = p?.status === 'published';
  const moved = live && slug && slug !== p.slug ? { from: publicPath({ ...p }), to: publicPath({ ...p, slug }) } : null;
  const publishNote = moved ? `L’adresse de la page passera de ${moved.from} à ${moved.to}.` : undefined;
  const conflictBy = conflict?.draftUpdatedById ?? conflict?.updatedById;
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
          <Button key="save" loading={save.isPending} onClick={() => void submit((v) => save.mutate(v))}>
            Enregistrer le brouillon
          </Button>,
          <Popconfirm key="publish" title="Publier ces modifications sur le site ?" description={publishNote} okText="Publier" cancelText="Annuler" onConfirm={submitPublish}>
            <Button type="primary" loading={publishDraft.isPending}>
              Publier
            </Button>
          </Popconfirm>,
        ]
      }
    >
      <QueryState isPending={q.isPending} error={q.error}>
        {conflict && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 16 }}
            data-testid="page-conflict"
            title={`Page modifiée pendant votre travail${conflict.draftUpdatedAt ? ` (${fmtDateTime(conflict.draftUpdatedAt)}${conflictBy ? ` · ${staff.name(conflictBy)}` : ''})` : ''}`}
            description={`${conflict.saved ? 'La page n’est pas publiée. Votre brouillon est dans « Versions », celui de votre collègue l’a suivi.' : 'Rien n’a été enregistré.'} Votre texte est toujours à l’écran. Comparez avec la version enregistrée, puis choisissez laquelle garder : l’autre reste dans « Versions ».`}
            action={
              <Space orientation="vertical">
                <Button size="small" href={`/cms/pages/${id}`} target="_blank">
                  Voir la version enregistrée
                </Button>
                <Popconfirm title="Garder votre texte ?" description="Il remplace le brouillon en cours, qui reste dans « Versions »." okText="Garder mon texte" cancelText="Annuler" onConfirm={() => { base.current = conflict.version ? baseOf(conflict) : null; void submit((v) => save.mutate(v)); }}>
                  <Button size="small">Garder mon texte</Button>
                </Popconfirm>
                <Popconfirm title="Recharger la page ?" description="Le texte que vous n’avez pas enregistré sera perdu." okText="Recharger" cancelText="Annuler" onConfirm={reload}>
                  <Button size="small" danger>
                    Recharger la page
                  </Button>
                </Popconfirm>
              </Space>
            }
          />
        )}
        <Form<Values> form={form} layout="vertical">
          {/* La page se charge après l'affichage : la saisie se compare à la version chargée */}
          <KeepDraft id="page" label={q.data ? `Page « ${q.data.title} »` : undefined} baseline={() => (clean.current ? (JSON.parse(clean.current) as Record<string, unknown>) : null)} />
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
                    description={p.status === 'published' ? 'Le site affiche toujours la version publiée. « Publier » applique le brouillon.' : p.status === 'scheduled' ? `La page sortira avec ce brouillon le ${fmtDateTime(p.publishAt)}.` : 'La page n’est pas en ligne. « Publier » applique le brouillon et met la page en ligne.'}
                    action={
                      <Popconfirm title="Abandonner le brouillon et revenir à la version publiée ?" description={p.draftUpdatedById && p.draftUpdatedById !== me?.id ? `Ce brouillon est celui de ${staff.name(p.draftUpdatedById)}, pas le vôtre.` : undefined} okText="Abandonner" cancelText="Annuler" onConfirm={() => discard.mutateAsync(undefined)}>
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
                  <Popconfirm title="Publier ces modifications sur le site ?" description={publishNote} okText="Publier" cancelText="Annuler" onConfirm={submitPublish}>
                    <Button type="primary" block loading={publishDraft.isPending}>
                      Publier maintenant
                    </Button>
                  </Popconfirm>
                  <Space.Compact style={{ width: '100%' }}>
                    <DateTimePicker value={when} onChange={setWhen} disabledDate={(d) => d.isBefore(horlogeMaroc(), 'day')} style={{ flex: 1 }} placeholder="Date de publication" disabled={live} />
                    <Button disabled={!when || live} loading={schedule.isPending} title={live ? 'Page déjà en ligne : la programmer la retirerait du site' : undefined} onClick={submitSchedule}>
                      Programmer
                    </Button>
                  </Space.Compact>
                  <Space>
                    <Button onClick={() => publication.mutate({ action: 'unpublish' })} disabled={p?.status === 'draft'}>
                      {p?.status === 'scheduled' ? 'Annuler la programmation' : 'Dépublier'}
                    </Button>
                    <Popconfirm title="Archiver cette page ?" okText="Archiver" cancelText="Annuler" onConfirm={() => publication.mutateAsync({ action: 'archive' })}>
                      <Button danger>Archiver</Button>
                    </Popconfirm>
                  </Space>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {live ? 'Page en ligne : publiez vos modifications maintenant, ou dépubliez-la avant de programmer une date.' : '« Programmer » enregistre d’abord vos modifications. La page sortira avec le dernier brouillon enregistré.'}
                  </Typography.Text>
                </Space>
              </Card>
              <Card title="Classement" style={{ marginTop: 16 }}>
                <Form.Item name="slug" label="Adresse" rules={[{ required: true, pattern: /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?$/, message: 'Minuscules sans accents, mots séparés par des tirets.' }]}>
                  <Input addonBefore={p ? publicPath({ type: p.type, slug: '' }) : '/'} />
                </Form.Item>
                {moved && (
                  <Alert
                    type="warning"
                    showIcon
                    style={{ marginBottom: 16 }}
                    title="L’adresse de cette page en ligne va changer"
                    description={`À la publication : ${moved.from} → ${moved.to}. Google et les liens déjà partagés visent l’ancienne adresse ; mettez aussi à jour les menus et les liens du site.`}
                  />
                )}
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
                  <Popconfirm key="r" title={`Charger la version ${v.version} dans le brouillon ?`} description="Le texte à l’écran sera remplacé." okText="Charger" cancelText="Annuler" onConfirm={() => restore.mutateAsync(v.version)}>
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
