'use client';

import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, HistoryOutlined, UndoOutlined, PlusOutlined } from '@ant-design/icons';
import { PageContainer } from '@/components/page-container';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Col, Drawer, Form, Input, List, Popconfirm, Row, Segmented, Space, Tabs, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import type { FormListFieldData } from 'antd/es/form/FormList';
import { useState } from 'react';
import { QueryState } from '@/components/query-state';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { api, ApiError } from '@/lib/api';
import { NOTHING } from '@/lib/changes';
import { same } from '@/lib/fields';
import { DEFAULT_MENUS } from '@/lib/default-menus';
import { env } from '@/lib/env';
import { fmtDateTime } from '@/lib/format';
import { thenStep, useAction } from '@/lib/hooks';
import { RUBRICS } from '@/lib/labels';
import { useStaff } from '@/lib/staff';

/**
 * Menus du site : un lien pointe soit vers une rubrique (son nom, sa description et son adresse suivent la liste
 * « Rubriques » de Libellés et listes), soit vers une adresse libre. Historique et retour à une version précédente.
 * Brouillon : « Enregistrer le brouillon » garde le menu sans toucher au site, « Publier » l'applique.
 */
type Link = { rubric?: string; label?: string; href?: string; title?: string; description?: string; children?: Link[] };
type MenuKey = 'header' | 'header_more' | 'header_actions' | 'footer';
type FormLink = Link & { kind: 'rubric' | 'link' };

const MENUS: { key: MenuKey; label: string; help: string; nested?: boolean; withDescription?: boolean; /** Un élément peut ranger des liens sous lui : il devient un besoin du panneau « Par besoin ». */ needs?: boolean }[] = [
  { key: 'header', label: 'Menu principal', help: 'Un élément simple est un lien de la barre du haut. Un élément qui contient des liens est un besoin (« M’installer », « Financer »…) : il est rangé dans le panneau « Par besoin ». Sur téléphone, tout figure en premier dans le menu.', withDescription: true, needs: true },
  { key: 'header_more', label: 'Toutes les rubriques', help: 'Liste ouverte par le bouton « Toutes les rubriques » sur ordinateur, ou « Plus » si le menu principal n’a aucun besoin (à la suite dans le menu mobile). Laisser vide pour masquer le bouton.', withDescription: true },
  { key: 'header_actions', label: 'Boutons de l’en-tête', help: 'Le dernier lien est le bouton encadré (« Publier une annonce ») ; les autres sont des liens discrets.' },
  { key: 'footer', label: 'Pied de page', help: 'Chaque élément est une colonne : son titre, puis ses liens.', nested: true },
];
const RUBRIC_OPTIONS = Object.entries(RUBRICS).filter(([k]) => k !== 'account').map(([value, label]) => ({ value, label }));
const hrefRule = { pattern: /^(\/|https:\/\/|mailto:|tel:)/, message: 'Lien interne (/…) ou https://' };

const toForm = (items: Link[]): FormLink[] => items.map((i) => ({ ...i, kind: i.rubric ? 'rubric' : 'link', children: i.children ? toForm(i.children) : [] }));
function fromForm(items: FormLink[] = [], nested = false): Link[] {
  return items.map((i) => {
    const out: Link = {};
    if (i.kind === 'rubric' && i.rubric) out.rubric = i.rubric;
    else if (i.href?.trim()) out.href = i.href.trim();
    if (i.label?.trim()) out.label = i.label.trim();
    if (i.title?.trim()) out.title = i.title.trim();
    if (i.description?.trim()) out.description = i.description.trim();
    // Liens rangés sous un élément : toujours gardés, même par un menu dont l'éditeur ne les montre pas
    if (nested || i.children?.length) out.children = fromForm(i.children as FormLink[], false);
    return out;
  });
}

function LinkFields({ f, base, withDescription, isColumn, holder }: { /** Contient des liens : son propre lien est facultatif. */ holder?: boolean; f: FormListFieldData; base: (string | number)[]; withDescription?: boolean; isColumn?: boolean }) {
  const form = Form.useFormInstance();
  const kind = Form.useWatch([...base, f.name, 'kind'], form) as FormLink['kind'] | undefined;
  if (isColumn)
    return (
      <Form.Item name={[f.name, 'label']} label="Titre de la colonne" rules={[{ required: true, message: 'Titre obligatoire.' }, { max: 40 }]}>
        <Input maxLength={40} />
      </Form.Item>
    );
  return (
    <Row gutter={8}>
      <Col md={6} span={24}>
        <Form.Item name={[f.name, 'kind']} label="Type">
          <Segmented options={[{ value: 'rubric', label: 'Rubrique' }, { value: 'link', label: 'Lien' }]} />
        </Form.Item>
      </Col>
      {kind === 'rubric' ? (
        <>
          <Col md={9} span={24}>
            <Form.Item name={[f.name, 'rubric']} label="Rubrique" rules={[{ required: true, message: 'Choisissez une rubrique.' }]}>
              <Select options={RUBRIC_OPTIONS} />
            </Form.Item>
          </Col>
          <Col md={9} span={24}>
            <Form.Item name={[f.name, 'label']} label="Nom court (facultatif)" extra="Vide : nom de la rubrique." rules={[{ max: 40 }]}>
              <Input maxLength={40} />
            </Form.Item>
          </Col>
        </>
      ) : (
        <>
          <Col md={9} span={24}>
            <Form.Item name={[f.name, 'label']} label="Libellé" rules={[{ required: true, message: 'Libellé obligatoire.' }, { max: 40 }]}>
              <Input maxLength={40} />
            </Form.Item>
          </Col>
          <Col md={9} span={24}>
            <Form.Item name={[f.name, 'href']} label="Lien" extra={holder ? 'Facultatif : ses liens suffisent.' : undefined} rules={[...(holder ? [] : [{ required: true, message: 'Lien obligatoire.' }]), hrefRule]}>
              <Input placeholder="/media/guides" />
            </Form.Item>
          </Col>
        </>
      )}
      {withDescription && (
        <Col span={24}>
          <Form.Item name={[f.name, 'description']} label="Description (liste des rubriques et mobile)" extra={kind === 'rubric' ? 'Vide : description de la rubrique.' : undefined}>
            <Input maxLength={120} />
          </Form.Item>
        </Col>
      )}
    </Row>
  );
}

/** Élément du menu principal : besoin dès qu'il contient un lien. */
function NeedFields({ f, base, withDescription }: { f: FormListFieldData; base: (string | number)[]; withDescription?: boolean }) {
  const children = Form.useWatch([...base, f.name, 'children'], Form.useFormInstance()) as FormLink[] | undefined;
  return <LinkFields f={f} base={base} withDescription={withDescription} holder={!!children?.length} />;
}

function LinkList({ name, base, max, withDescription, nested, needs }: { needs?: boolean; name: (string | number)[]; base: (string | number)[]; max: number; withDescription?: boolean; nested?: boolean }) {
  return (
    <Form.List name={name}>
      {(fields, { add, remove, move }) => (
        <Space orientation="vertical" style={{ width: '100%' }}>
          {fields.map((f, i) => (
            <Card
              key={f.key}
              size="small"
              extra={
                <Space size={0}>
                  <Button type="text" size="small" icon={<ArrowUpOutlined />} aria-label="Monter" disabled={i === 0} onClick={() => move(i, i - 1)} />
                  <Button type="text" size="small" icon={<ArrowDownOutlined />} aria-label="Descendre" disabled={i === fields.length - 1} onClick={() => move(i, i + 1)} />
                  <Button type="text" size="small" danger icon={<DeleteOutlined />} aria-label="Retirer" onClick={() => remove(f.name)} />
                </Space>
              }
            >
              {needs ? <NeedFields f={f} base={base} withDescription={withDescription} /> : <LinkFields f={f} base={[...base]} withDescription={withDescription} isColumn={nested} />}
              {(nested || needs) && (
                <div style={{ paddingLeft: 16, borderLeft: '2px solid #e2e8f0' }}>
                  {needs && <Typography.Paragraph type="secondary">Liens rangés dessous (« Par besoin »)</Typography.Paragraph>}
                  <LinkList name={[f.name, 'children']} base={[...base, f.name, 'children']} max={12} />
                </div>
              )}
            </Card>
          ))}
          {needs && fields.length < max && (
            <Button type="dashed" block icon={<PlusOutlined />} onClick={() => add({ kind: 'link', label: '', children: [{ kind: 'rubric' }] })}>
              Ajouter un besoin
            </Button>
          )}
          {fields.length < max && (
            <Button type="dashed" block icon={<PlusOutlined />} onClick={() => add(nested ? { kind: 'link', label: '', children: [] } : { kind: 'rubric' })}>
              {nested ? 'Ajouter une colonne' : 'Ajouter un lien'}
            </Button>
          )}
        </Space>
      )}
    </Form.List>
  );
}

/** Aperçu sobre du menu tel que le site l'affichera (noms de rubriques résolus). */
function MenuPreview({ items: all, nested, needs }: { items: FormLink[]; nested?: boolean; needs?: boolean }) {
  const items = needs ? all.filter((l) => !l?.children?.length) : all;
  const groups = needs ? all.filter((l) => l?.children?.length) : [];
  const name = (l: FormLink) => l.label || (l.rubric ? RUBRICS[l.rubric] : '') || '—';
  if (nested)
    return (
      <Row gutter={16}>
        {items.map((c, i) => (
          <Col key={i} span={8}>
            <Typography.Text strong>{c.label || '—'}</Typography.Text>
            {(c.children as FormLink[] | undefined)?.map((l, j) => <div key={j}>{name(l)}</div>)}
          </Col>
        ))}
      </Row>
    );
  return (
    <>
      <Space wrap>
        {items.map((l, i) => (
          <Tag key={i}>{name(l)}</Tag>
        ))}
      </Space>
      {groups.length > 0 && (
        <div style={{ marginTop: 12 }} data-testid="par-besoin">
          <Typography.Text type="secondary">Par besoin</Typography.Text>
          {groups.map((g, i) => (
            <div key={i}>
              <Typography.Text strong>{name(g)}</Typography.Text> : {(g.children as FormLink[]).map((l) => name(l ?? { kind: 'link' })).join(', ')}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

type MenuState = { items: Link[]; exists: boolean; updatedAt: string | null; draft: Link[] | null; draftUpdatedAt: string | null; draftUpdatedById: string | null };
/** Contenu du formulaire : le brouillon en cours, sinon le menu publié. */
const menuFields = (m: MenuState) => ({ items: toForm(m.draft ?? m.items) });

function MenuEditor({ menu }: { menu: (typeof MENUS)[number] }) {
  const [form] = Form.useForm<{ items: FormLink[] }>();
  const [history, setHistory] = useState(false);
  const staff = useStaff();
  const qc = useQueryClient();
  const read = () => api<MenuState>(`/api/admin/cms/menus/${menu.key}`);
  const q = useQuery({ queryKey: ['menu', menu.key], queryFn: read });
  const versions = useQuery({ queryKey: ['menu-versions', menu.key], enabled: history, queryFn: async () => (await api<{ items: { version: number; items: Link[]; createdById: string | null; createdAt: string }[] }>(`/api/admin/cms/menus/${menu.key}/versions`)).items });
  // Brouillon en cours repris dans le formulaire ; sinon le menu publié
  const kept = useKeptForm(form, menu.key, q.data && menuFields(q.data), { items: 'Liens du menu' });
  const inv = [['menu', menu.key], ['menu-versions', menu.key]];
  const show = (now: MenuState) => qc.setQueryData(['menu', menu.key], now);
  const putDraft = (items: FormLink[]) => api(`/api/admin/cms/menus/${menu.key}/draft`, { method: 'PUT', body: { items: fromForm(items, menu.nested) } });
  // L'API remplace le brouillon entier : il est relu juste avant, celui d'un collègue n'est jamais effacé sans être montré
  const save = useAction(
    async (onto: OntoFresh) => {
      const now = await read();
      const mine = onto(menuFields(now), () => show(now));
      return mine && putDraft(mine.items);
    },
    { success: (r) => (r === null ? NOTHING : 'Brouillon enregistré : le site n’a pas changé'), invalidate: inv },
  );
  const publish = useAction(
    async ({ onto, seen }: { onto: OntoFresh; seen: FormLink[] }) => {
      const now = await read();
      const current = menuFields(now);
      const mine = onto(current, () => show(now));
      if (!mine && !same(fromForm(seen, menu.nested), fromForm(current.items, menu.nested))) {
        show(now);
        throw new ApiError(409, 'CHANGED_ELSEWHERE', 'Menu non publié : quelqu’un d’autre a modifié ce menu depuis l’ouverture. Sa version est maintenant affichée : relisez-la avant de publier.');
      }
      await putDraft((mine ?? current).items);
      return thenStep('Brouillon enregistré, mais menu non publié :', () => api(`/api/admin/cms/menus/${menu.key}/draft/publish`, { method: 'POST' }));
    },
    { success: 'Menu publié : visible sur le site', invalidate: inv },
  );
  const discard = useAction(() => kept.replacing(() => api(`/api/admin/cms/menus/${menu.key}/draft`, { method: 'DELETE' })), { success: 'Brouillon abandonné', invalidate: inv });
  const submitPublish = () =>
    form
      .validateFields()
      .then(() => kept.save(publish.mutateAsync({ onto: kept.edit(), seen: form.getFieldsValue(true).items })))
      .catch(() => undefined);
  // admin-10 : retour au menu d'origine du site (DELETE /api/admin/cms/menus/:clé) ; l'historique reste restaurable
  const reset = useAction(() => kept.replacing(() => api(`/api/admin/cms/menus/${menu.key}`, { method: 'DELETE' })), { success: 'Menu d’origine rétabli sur le site', invalidate: inv });
  const restore = useAction((v: number) => kept.replacing(() => api(`/api/admin/cms/menus/${menu.key}/versions/${v}/restore`, { method: 'POST' })), { success: 'Version rétablie', invalidate: inv, onSuccess: () => setHistory(false) });
  const watched = (Form.useWatch('items', { form, preserve: true }) ?? []) as FormLink[];
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      <Space orientation="vertical" style={{ width: '100%' }} size="middle">
        <Alert type="info" showIcon title={menu.help} />
        {q.data && !q.data.exists && <Alert type="warning" showIcon title="Ce menu n’a jamais été publié : le site affiche son menu d’origine." description="Publier le remplace en entier. Pour n’en changer qu’une partie, partez de lui." action={<Button size="small" onClick={() => form.setFieldsValue({ items: toForm(DEFAULT_MENUS[menu.key]) })}>Partir du menu d’origine</Button>} />}
        {q.data?.draft && (
          <Alert
            type="warning"
            showIcon
            title={`Brouillon non publié (${fmtDateTime(q.data.draftUpdatedAt)} · ${staff.name(q.data.draftUpdatedById)}) : le site affiche toujours le menu publié.`}
            action={
              <Popconfirm title="Abandonner le brouillon ?" okText="Abandonner" cancelText="Annuler" onConfirm={() => discard.mutateAsync(undefined)}>
                <Button size="small" danger>
                  Abandonner
                </Button>
              </Popconfirm>
            }
          />
        )}
        <Card size="small" title="Aperçu" extra={<Button size="small" href={env.NEXT_PUBLIC_SITE_URL} target="_blank">Voir sur le site</Button>}>
          <MenuPreview items={watched} nested={menu.nested} needs={menu.needs} />
        </Card>
        {kept.notice({}, { items: (v) => <MenuPreview items={(v ?? []) as FormLink[]} nested={menu.nested} needs={menu.needs} /> })}
        <Form form={form} layout="vertical" onFinish={() => void kept.save(save.mutateAsync(kept.edit()))}>
          <LinkList name={['items']} base={['items']} max={12} withDescription={menu.withDescription} nested={menu.nested} needs={menu.needs} />
          <Space style={{ marginTop: 16 }}>
            <Button htmlType="submit" loading={save.isPending}>
              Enregistrer le brouillon
            </Button>
            <Popconfirm title="Publier ce menu sur le site ?" okText="Publier" cancelText="Annuler" onConfirm={submitPublish}>
              <Button type="primary" loading={publish.isPending}>
                Publier
              </Button>
            </Popconfirm>
            <Button icon={<HistoryOutlined />} onClick={() => setHistory(true)}>
              Historique
            </Button>
            {q.data?.exists && (
              <Popconfirm
                title="Revenir au menu d’origine ?"
                description="Le site réaffiche le menu par défaut. Le menu actuel reste dans l’historique et peut être rétabli."
                okText="Revenir au menu d’origine"
                cancelText="Annuler"
                onConfirm={() => reset.mutateAsync(undefined)}
              >
                <Button icon={<UndoOutlined />} loading={reset.isPending}>
                  Revenir au menu d’origine
                </Button>
              </Popconfirm>
            )}
          </Space>
        </Form>
      </Space>
      <Drawer open={history} onClose={() => setHistory(false)} title={`Historique — ${menu.label}`} size={480}>
        <List
          loading={versions.isPending}
          dataSource={versions.data ?? []}
          locale={{ emptyText: 'Aucune modification enregistrée depuis l’admin.' }}
          renderItem={(v, i) => (
            <List.Item
              actions={[
                i === 0 ? (
                  <Tag key="c">Actuelle</Tag>
                ) : (
                  <Popconfirm key="r" title={`Revenir à la version ${v.version} ?`} okText="Rétablir" cancelText="Annuler" onConfirm={() => restore.mutateAsync(v.version)}>
                    <a>Rétablir</a>
                  </Popconfirm>
                ),
              ]}
            >
              <List.Item.Meta title={`Version ${v.version}`} description={`${fmtDateTime(v.createdAt)} · ${staff.name(v.createdById)} · ${v.items.length} élément(s)`} />
            </List.Item>
          )}
        />
      </Drawer>
    </QueryState>
  );
}

export default function Menus() {
  return (
    <PageContainer title="Menus du site" content="En-tête (ordinateur et mobile) et pied de page. Les noms des rubriques se changent dans Libellés et listes > Rubriques : ils suivent partout.">
      <Tabs destroyOnHidden items={MENUS.map((m) => ({ key: m.key, label: m.label, children: <MenuEditor menu={m} /> }))} />
    </PageContainer>
  );
}
