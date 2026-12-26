'use client';

import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, HistoryOutlined, PlusOutlined, UndoOutlined } from '@ant-design/icons';
import { PageContainer } from '@/components/page-container';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Col, Drawer, Empty, Form, Input, List, Popconfirm, Row, Space, Switch, Table, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { useMemo, useState } from 'react';
import { QueryState } from '@/components/query-state';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { api } from '@/lib/api';
import { NOTHING } from '@/lib/changes';
import { env } from '@/lib/env';
import { fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useStaff } from '@/lib/staff';

type Loc = { fr: string; ar?: string };
type ListItem = { value: string; label: Loc; description?: Loc; hidden?: boolean };
type Value = Loc | { items: ListItem[] };
type Entry = {
  key: string;
  kind: 'text' | 'list';
  group: string;
  groupLabel: string;
  label: string;
  help: string | null;
  path: string | null;
  max?: number;
  multiline?: boolean;
  vars?: string[];
  mode?: 'labels' | 'hideable' | 'free';
  withDescription?: boolean;
  maxItems?: number;
  /** Listes libres : format imposé des valeurs (ex. montant en chiffres). */
  valuePattern?: { regex: string; message: string } | null;
  default: Value;
  value: Value;
  modified: boolean;
  version: number;
  updatedAt: string | null;
  updatedById: string | null;
};

const MODE_HELP: Record<string, string> = {
  labels: 'Les valeurs sont liées au fonctionnement du site : vous changez les textes affichés, pas la liste.',
  hideable: 'Vous pouvez changer les textes et masquer une option (elle n’est plus proposée).',
  free: 'Vous pouvez ajouter, retirer et réordonner les options. Le code d’une option existante ne change pas (il sert d’adresse ou de valeur de filtre).',
};

/** Aperçu court d'une valeur (colonne « Texte actuel »). */
function summary(e: Entry): string {
  if (e.kind === 'text') return (e.value as Loc).fr;
  return (e.value as { items: ListItem[] }).items
    .filter((i) => !i.hidden)
    .map((i) => i.label.fr)
    .join(' · ');
}

/**
 * Libellés et listes du site (« rien en dur ») : chaque texte visible a sa valeur par défaut (celle du code)
 * et peut être modifié en français et en arabe, avec historique et retour à une version précédente.
 */
export default function ContentLabels() {
  const [group, setGroup] = useState<string>('all');
  const [q, setQ] = useState('');
  const [onlyModified, setOnlyModified] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const groups = useQuery({ queryKey: ['content-groups'], queryFn: async () => (await api<{ items: { key: string; label: string; count: number }[] }>('/api/admin/dictionary/groups')).items });
  const list = useQuery({
    queryKey: ['content-entries', group, q, onlyModified],
    queryFn: async () => (await api<{ items: Entry[] }>('/api/admin/dictionary/entries', { query: { group: group === 'all' ? undefined : group, q: q || undefined, modified: onlyModified ? '1' : undefined } })).items,
  });
  return (
    <PageContainer title="Libellés et listes" content="Tous les textes courts du site et des messages : rubriques, statuts, villes, budgets, listes d’options, pages de recherche, états vides, messages d’erreur, documents PDF, paiement. Une modification est visible aussitôt.">
      <Card>
        <Space orientation="vertical" style={{ width: '100%' }} size="middle">
          <Space wrap>
            {/* 20+ groupes : liste déroulante avec recherche (un Segmented débordait de l'écran, même sur ordinateur) */}
            <Select
              aria-label="Groupe de textes"
              showSearch={{ optionFilterProp: 'label' }}
              value={group}
              onChange={(v) => setGroup(String(v))}
              options={[{ value: 'all', label: 'Tous les groupes' }, ...(groups.data ?? []).map((g) => ({ value: g.key, label: `${g.label} (${g.count})` }))]}
              style={{ minWidth: 280 }}
            />
            <Input.Search allowClear placeholder="Chercher un texte ou une clé" onSearch={setQ} style={{ width: 320 }} />
            <Space>
              <Switch checked={onlyModified} onChange={setOnlyModified} aria-label="Modifiés seulement" />
              <span>Modifiés seulement</span>
            </Space>
          </Space>
          <QueryState isPending={list.isPending} error={list.error}>
            <Table<Entry>
              rowKey="key"
              dataSource={list.data ?? []}
              pagination={{ pageSize: 30, showSizeChanger: false }}
              onRow={(e) => ({ onClick: () => setOpen(e.key), style: { cursor: 'pointer' } })}
              locale={{ emptyText: <Empty description="Aucun texte ne correspond." /> }}
              columns={[
                {
                  title: 'Où',
                  dataIndex: 'label',
                  render: (_, e) => (
                    <Space orientation="vertical" size={0}>
                      {/* admin-16 : les messages d'erreur étaient libellés par leur code (« … — INVALID_CREDENTIALS ») */}
                      <Typography.Text strong title={e.key}>{readableLabel(e.label)}</Typography.Text>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {e.groupLabel} · {e.kind === 'list' ? 'liste' : 'texte'}
                      </Typography.Text>
                    </Space>
                  ),
                },
                { title: 'Texte actuel', dataIndex: 'value', render: (_, e) => <Typography.Text ellipsis={{ tooltip: summary(e) }} style={{ maxWidth: 520 }}>{summary(e)}</Typography.Text> },
                { title: 'État', dataIndex: 'modified', width: 120, render: (_, e) => (e.modified ? <Tag color="processing">Modifié</Tag> : <Tag>Par défaut</Tag>) },
                { title: '', key: 'edit', width: 100, render: (_, e) => <Button size="small" onClick={() => setOpen(e.key)}>Modifier</Button> },
              ]}
            />
          </QueryState>
        </Space>
      </Card>
      {open && <EntryEditor entryKey={open} onClose={() => setOpen(null)} />}
    </PageContainer>
  );
}

/** « Connexion et inscription — INVALID_CREDENTIALS » → « Connexion et inscription — message d’erreur » (code en info-bulle). */
function readableLabel(label: string): string {
  return label.replace(/\s[—-]\s[A-Z][A-Z0-9_]{2,}$/, ' — message d’erreur');
}

type EntryFields = { fr?: string; ar?: string; items?: ListItem[] };
const entryFields = (e: Entry): EntryFields => (e.kind === 'text' ? { fr: (e.value as Loc).fr, ar: (e.value as Loc).ar } : { items: (e.value as { items: ListItem[] }).items });
/** Champs saisis → valeur de l'API : textes sans espaces autour, arabe et description vides retirés. */
function entryValue(kind: Entry['kind'], v: EntryFields): Value {
  const loc = (l?: Partial<Loc>): Loc | undefined => (l?.fr?.trim() ? { fr: l.fr.trim(), ...(l.ar?.trim() ? { ar: l.ar.trim() } : {}) } : undefined);
  if (kind === 'text') return loc({ fr: v.fr, ar: v.ar }) ?? { fr: '' };
  return {
    items: (v.items ?? []).map((i) => {
      const description = loc(i.description);
      return { value: i.value, label: loc(i.label) ?? { fr: '' }, ...(description ? { description } : {}), ...(i.hidden ? { hidden: true } : {}) };
    }),
  };
}

function EntryEditor({ entryKey, onClose }: { entryKey: string; onClose: () => void }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm<EntryFields>();
  const [history, setHistory] = useState(false);
  const staff = useStaff();
  const q = useQuery({ queryKey: ['content-entry', entryKey], queryFn: () => api<Entry>(`/api/admin/dictionary/entries/${encodeURIComponent(entryKey)}`) });
  const versions = useQuery({
    queryKey: ['content-versions', entryKey],
    enabled: history,
    queryFn: async () => (await api<{ items: { version: number; value: Value; isDefault: boolean; createdById: string | null; createdAt: string }[] }>(`/api/admin/dictionary/entries/${encodeURIComponent(entryKey)}/versions`)).items,
  });
  const e = q.data;
  const kept = useKeptForm(form, entryKey, e && entryFields(e), { items: 'Options de la liste' });
  const inv = [['content-entry', entryKey], ['content-versions', entryKey], ['content-entries']];
  const save = useAction(
    async (onto: OntoFresh) => {
      const now = await api<Entry>(`/api/admin/dictionary/entries/${encodeURIComponent(entryKey)}`);
      const v = onto(entryFields(now), () => qc.setQueryData(['content-entry', entryKey], now));
      return v && api<Entry>(`/api/admin/dictionary/entries/${encodeURIComponent(entryKey)}`, { method: 'PUT', body: { value: entryValue(now.kind, v) } });
    },
    { success: (r) => (r ? 'Enregistré : visible sur le site' : NOTHING), invalidate: inv },
  );
  const reset = useAction(() => kept.replacing(() => api<Entry>(`/api/admin/dictionary/entries/${encodeURIComponent(entryKey)}`, { method: 'DELETE' })), { success: 'Texte par défaut rétabli', invalidate: inv });
  const restore = useAction((v: number) => kept.replacing(() => api<Entry>(`/api/admin/dictionary/entries/${encodeURIComponent(entryKey)}/versions/${v}/restore`, { method: 'POST' })), { success: 'Version rétablie', invalidate: inv, onSuccess: () => setHistory(false) });

  const submit = (v: EntryFields) => {
    // Formulaire pas encore à l'écran : rien ne part, une liste vide effacerait les options du site
    if (!e) return;
    // (Form.List rend une liste vide, jamais « absent », tant qu'il n'est pas rempli ; la dernière option ne se retire pas)
    if (e.kind === 'list' && !v.items?.length) return void message.error('Rien n’a été envoyé : la liste n’est pas affichée. Rechargez la page.');
    void kept.save(save.mutateAsync(kept.edit()));
  };
  const defaultText = useMemo(() => (e ? (e.kind === 'text' ? (e.default as Loc).fr : null) : null), [e]);
  const defaults = e?.kind === 'list' ? new Map((e.default as { items: ListItem[] }).items.map((i) => [i.value, i])) : new Map<string, ListItem>();
  /** Codes déjà enregistrés (non modifiables) : ceux du texte d'origine et de la valeur actuelle. */
  const saved = new Set(e?.kind === 'list' ? (e.value as { items: ListItem[] }).items.map((i) => i.value) : []);

  return (
    <Drawer
      open
      size={720}
      onClose={onClose}
      title={e?.label ?? 'Texte'}
      extra={
        <Space>
          <Button icon={<HistoryOutlined />} onClick={() => setHistory(true)} disabled={!e?.version}>
            Historique
          </Button>
          {e?.path && (
            <Button href={`${env.NEXT_PUBLIC_SITE_URL}${e.path}`} target="_blank">
              Voir sur le site
            </Button>
          )}
        </Space>
      }
      footer={
        <Space style={{ justifyContent: 'space-between', width: '100%' }}>
          <Popconfirm title="Revenir au texte d’origine ?" okText="Rétablir" cancelText="Annuler" onConfirm={() => reset.mutateAsync()} disabled={!e?.modified}>
            <Button icon={<UndoOutlined />} disabled={!e?.modified}>
              Texte par défaut
            </Button>
          </Popconfirm>
          <Space>
            <Button onClick={onClose}>Annuler</Button>
            <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
              Enregistrer
            </Button>
          </Space>
        </Space>
      }
    >
      <QueryState isPending={q.isPending} error={q.error}>
        {e && (
          <Form form={form} layout="vertical" onFinish={submit}>
            {kept.notice()}
            {e.help && <Alert type="info" showIcon title={e.help} style={{ marginBottom: 16 }} />}
            {e.kind === 'text' ? (
              <>
                {!!e.vars?.length && (
                  <Alert type="warning" showIcon style={{ marginBottom: 16 }} title={`Gardez ${e.vars.map((v) => `{${v}}`).join(' et ')} : le site y place ${e.vars.length > 1 ? 'des valeurs' : 'une valeur'} (lien, nombre, montant…).`} />
                )}
                <Form.Item name="fr" label="Français" rules={[{ required: true, message: 'Le texte français est obligatoire.' }, { max: e.max }]} extra={defaultText ? `Texte d’origine : ${defaultText}` : undefined}>
                  {e.multiline || (e.max ?? 0) > 120 ? <Input.TextArea rows={3} maxLength={e.max} showCount /> : <Input maxLength={e.max} showCount />}
                </Form.Item>
                <Form.Item name="ar" label="Arabe (facultatif)" extra="Vide : le site affiche le texte français.">
                  {e.multiline || (e.max ?? 0) > 120 ? <Input.TextArea rows={3} maxLength={e.max} showCount dir="rtl" /> : <Input maxLength={e.max} showCount dir="rtl" />}
                </Form.Item>
              </>
            ) : (
              <>
                <Typography.Paragraph type="secondary">{MODE_HELP[e.mode ?? 'labels']}</Typography.Paragraph>
                <Form.List name="items">
                  {(fields, { move, add, remove }) => (
                    <Space orientation="vertical" style={{ width: '100%' }}>
                      {fields.map((f, i) => {
                        const value = form.getFieldValue(['items', f.name, 'value']) as string;
                        const d = defaults.get(value);
                        return (
                          <Card
                            key={f.key}
                            size="small"
                            title={<Typography.Text type="secondary" style={{ fontSize: 12 }}>{d ? `Origine : ${d.label.fr}` : value ? `Code : ${value}` : 'Nouvelle option'}</Typography.Text>}
                            extra={
                              <Space>
                                {e.mode === 'hideable' && (
                                  <Form.Item name={[f.name, 'hidden']} valuePropName="checked" noStyle>
                                    <Switch checkedChildren="Masqué" unCheckedChildren="Proposé" disabled={value === 'other'} />
                                  </Form.Item>
                                )}
                                {e.mode === 'free' && (
                                  <>
                                    <Button size="small" type="text" icon={<ArrowUpOutlined />} aria-label="Monter" disabled={i === 0} onClick={() => move(i, i - 1)} />
                                    <Button size="small" type="text" icon={<ArrowDownOutlined />} aria-label="Descendre" disabled={i === fields.length - 1} onClick={() => move(i, i + 1)} />
                                    <Button size="small" type="text" danger icon={<DeleteOutlined />} aria-label="Retirer" disabled={fields.length <= 1} onClick={() => remove(f.name)} />
                                  </>
                                )}
                              </Space>
                            }
                          >
                            {e.mode === 'free' && !d && !saved.has(value) ? (
                              <Form.Item
                                name={[f.name, 'value']}
                                label="Code"
                                extra={e.valuePattern?.message ?? 'Minuscules sans accents, chiffres, - ou _ (ex. ifrane). Ne change plus ensuite.'}
                                rules={[
                                  { required: true, message: 'Code obligatoire.' },
                                  { pattern: new RegExp(e.valuePattern?.regex ?? '^[a-z0-9_-]{1,40}$'), message: e.valuePattern?.message ?? 'Minuscules, chiffres, - ou _.' },
                                ]}
                              >
                                <Input maxLength={40} />
                              </Form.Item>
                            ) : (
                              <Form.Item name={[f.name, 'value']} hidden>
                                <Input />
                              </Form.Item>
                            )}
                            <Row gutter={8}>
                              <Col md={12} span={24}>
                                <Form.Item name={[f.name, 'label', 'fr']} label="Libellé" rules={[{ required: true, message: 'Libellé obligatoire.' }, { max: 120 }]}>
                                  <Input maxLength={120} />
                                </Form.Item>
                              </Col>
                              <Col md={12} span={24}>
                                <Form.Item name={[f.name, 'label', 'ar']} label="Libellé en arabe">
                                  <Input maxLength={120} dir="rtl" />
                                </Form.Item>
                              </Col>
                              {e.withDescription && (
                                <>
                                  <Col md={12} span={24}>
                                    <Form.Item name={[f.name, 'description', 'fr']} label="Description">
                                      <Input.TextArea rows={2} maxLength={300} />
                                    </Form.Item>
                                  </Col>
                                  <Col md={12} span={24}>
                                    <Form.Item name={[f.name, 'description', 'ar']} label="Description en arabe">
                                      <Input.TextArea rows={2} maxLength={300} dir="rtl" />
                                    </Form.Item>
                                  </Col>
                                </>
                              )}
                            </Row>
                          </Card>
                        );
                      })}
                      {e.mode === 'free' && fields.length < (e.maxItems ?? 60) && (
                        <Button type="dashed" block icon={<PlusOutlined />} onClick={() => add({ value: '', label: { fr: '' } })}>
                          Ajouter une option
                        </Button>
                      )}
                    </Space>
                  )}
                </Form.List>
              </>
            )}
            <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginTop: 16 }}>
              {e.modified ? `Modifié le ${fmtDateTime(e.updatedAt)} par ${staff.name(e.updatedById)} (version ${e.version}).` : 'Texte d’origine du site, jamais modifié.'} Clé technique : <Typography.Text code>{e.key}</Typography.Text>
            </Typography.Paragraph>
          </Form>
        )}
      </QueryState>
      <Drawer open={history} onClose={() => setHistory(false)} title="Historique" size={480}>
        <List
          loading={versions.isPending}
          dataSource={versions.data ?? []}
          renderItem={(v) => (
            <List.Item
              actions={[
                v.version === e?.version ? (
                  <Tag key="c">Actuelle</Tag>
                ) : (
                  <Popconfirm key="r" title={`Revenir à la version ${v.version} ?`} okText="Rétablir" cancelText="Annuler" onConfirm={() => restore.mutateAsync(v.version)}>
                    <a>Rétablir</a>
                  </Popconfirm>
                ),
              ]}
            >
              <List.Item.Meta
                title={`Version ${v.version}${v.isDefault ? ' — texte par défaut' : ''}`}
                description={
                  <>
                    <div>{fmtDateTime(v.createdAt)} · {staff.name(v.createdById)}</div>
                    <Typography.Text type="secondary" ellipsis style={{ maxWidth: 380 }}>
                      {'fr' in v.value ? v.value.fr : v.value.items.filter((i) => !i.hidden).map((i) => i.label.fr).join(' · ')}
                    </Typography.Text>
                  </>
                }
              />
            </List.Item>
          )}
        />
      </Drawer>
    </Drawer>
  );
}
