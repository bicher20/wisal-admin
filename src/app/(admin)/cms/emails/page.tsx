'use client';

import { PageContainer } from '@/components/page-container';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Col, Collapse, Drawer, Empty, Form, Input, List, Modal, Popconfirm, Row, Space, Switch, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { Preview } from '@/components/emails/api';
import { EmailFrame } from '@/components/emails/email-frame';
import { RichText } from '@/components/cms/rich-text';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { NOTHING, useWholeEdit } from '@/lib/changes';
import { loaded, useAction } from '@/lib/hooks';
import { KeepDraft } from '@/components/keep-draft';
import { removeDraft } from '@/lib/form-drafts';

type Parts = { subject: string; preheader: string; body: string; buttonLabel: string };
type Item = {
  key: string;
  group: string;
  label: string;
  when: string;
  audience: 'user' | 'team';
  vars: { name: string; label: string; required: boolean; sample: string }[];
  hasButton: boolean;
  default: Parts;
  custom: (Parts & { updatedAt: string }) | null;
};
type Data = { groups: Record<string, string>; items: Item[] };

/**
 * Contenus → E-mails automatiques : chaque e-mail envoyé par Wisal, avec son texte par défaut (celui du code),
 * modifiable (objet, préheader, texte, bouton), variables documentées, aperçu dans l'enveloppe réelle, retour au défaut.
 * Benchmark : Postmark / Customer.io / Brevo (liste des modèles par usage, variables à côté de l'éditeur, aperçu
 * ordinateur/mobile, état « modifié »).
 */
export default function EmailTemplates() {
  const q = useQuery({ queryKey: ['email-templates'], queryFn: () => api<Data>('/api/admin/cms/email-templates') });
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState<string | undefined>();
  const [modifiedOnly, setModifiedOnly] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (q.data?.items ?? []).filter(
      (i) => (!group || i.group === group) && (!modifiedOnly || i.custom) && (!s || `${i.label} ${i.when} ${i.key} ${(i.custom ?? i.default).subject}`.toLowerCase().includes(s)),
    );
  }, [q.data, search, group, modifiedOnly]);
  const groups = Object.entries(q.data?.groups ?? {}).filter(([g]) => filtered.some((i) => i.group === g));

  return (
    <PageContainer title="Emails automatiques" content="Tous les e-mails envoyés par Wisal.ma. Le texte par défaut est celui envoyé jusqu’ici ; une modification s’applique aux envois suivants.">
      <QueryState isPending={q.isPending} error={q.error}>
        <Collapse
          size="small"
          style={{ marginBottom: 16 }}
          items={[
            {
              key: 'aide',
              label: 'Comment rédiger un e-mail (variables, passages conditionnels, bouton)',
              children: (
                <Typography>
                  <ul style={{ margin: 0 }}>
                    <li>
                      <Typography.Text code>{'{{nom}}'}</Typography.Text> insère une variable (liste à droite de l’éditeur). Les variables marquées « obligatoire » doivent rester (ex. le code d’un e-mail de code).
                    </li>
                    <li>
                      <Typography.Text code>{'{{#nom}}…{{/nom}}'}</Typography.Text> : passage affiché seulement si la variable a une valeur ; <Typography.Text code>{'{{^nom}}…{{/nom}}'}</Typography.Text> : seulement si elle est vide.
                    </li>
                    <li>
                      <Typography.Text code>{'{{bouton}}'}</Typography.Text> : emplacement du bouton (son texte se règle à part, son lien est fixé par Wisal). Sans <Typography.Text code>{'{{bouton}}'}</Typography.Text>, il est placé à la fin.
                    </li>
                    <li>Mise en page automatique : logo, mobile, mode sombre, pied de page. Un paragraphe qui ne contient qu’un lien devient un bouton ; un paragraphe qui ne contient que le code devient le grand encadré du code ; « Note » donne un petit texte gris.</li>
                    <li>
                      Les modèles « Automatisation : … » se règlent aussi (délais, cloche) dans <Link href="/automatisations">Automatisations</Link>. Les titres des notifications de la cloche sont dans <Link href="/cms/libelles">Libellés et listes → Notifications</Link>.
                    </li>
                  </ul>
                </Typography>
              ),
            },
          ]}
        />
        <Space wrap style={{ marginBottom: 16 }}>
          <Input.Search allowClear placeholder="Rechercher un e-mail" aria-label="Rechercher un e-mail" style={{ width: 280 }} onChange={(e) => setSearch(e.target.value)} />
          <Select allowClear placeholder="Toutes les catégories" aria-label="Catégorie" style={{ width: 240 }} value={group} onChange={setGroup} options={Object.entries(q.data?.groups ?? {}).map(([value, label]) => ({ value, label }))} />
          <Space>
            <Switch checked={modifiedOnly} onChange={setModifiedOnly} aria-label="Modifiés seulement" />
            <span>Modifiés seulement</span>
          </Space>
        </Space>
        {groups.length === 0 && <Empty description="Aucun e-mail ne correspond." />}
        {groups.map(([g, title]) => (
          <Card key={g} size="small" title={title} style={{ marginBottom: 12 }}>
            <List
              dataSource={filtered.filter((i) => i.group === g)}
              renderItem={(i) => (
                <List.Item
                  data-testid={`template-${i.key}`}
                  actions={[
                    <Button key="edit" onClick={() => setEditing(i)}>
                      Modifier
                    </Button>,
                  ]}
                >
                  <List.Item.Meta
                    title={
                      <Space wrap>
                        <span>{i.label}</span>
                        {i.custom ? <Tag color="blue">Modifié</Tag> : <Tag>Texte par défaut</Tag>}
                        {i.audience === 'team' && <Tag color="purple">Équipe</Tag>}
                      </Space>
                    }
                    description={
                      <>
                        <div>{i.when}</div>
                        <Typography.Text type="secondary">Objet : {(i.custom ?? i.default).subject}</Typography.Text>
                      </>
                    }
                  />
                </List.Item>
              )}
            />
          </Card>
        ))}
      </QueryState>
      {editing && <Editor key={editing.key} item={editing} onClose={() => setEditing(null)} />}
    </PageContainer>
  );
}

const partsOf = (i: Item): Parts => {
  const p = i.custom ?? i.default;
  return { subject: p.subject, preheader: p.preheader ?? '', body: p.body, buttonLabel: i.hasButton ? (p.buttonLabel ?? '') : '' };
};

function Editor({ item, onClose }: { item: Item; onClose: () => void }) {
  const [form] = Form.useForm<Parts>();
  const initial = item.custom ?? item.default;
  const [preview, setPreview] = useState<(Preview & { errors?: string[] }) | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const qc = useQueryClient();
  const edit = useWholeEdit(partsOf(item), { subject: 'Objet', preheader: 'Préheader', body: 'Texte', buttonLabel: 'Texte du bouton' }, () => void qc.invalidateQueries({ queryKey: ['email-templates'] }));
  const save = useAction(
    async (v: Parts) => {
      const diff = await edit.merge(v, async () => partsOf(loaded((await api<Data>('/api/admin/cms/email-templates')).items.find((i) => i.key === item.key))));
      return diff && api(`/api/admin/cms/email-templates/${item.key}`, { method: 'PUT', body: diff.merged });
    },
    { success: (r) => (r === null ? NOTHING : 'Modèle enregistré'), invalidate: [['email-templates']], onSuccess: () => { removeDraft(`modele#${item.key}`); onClose(); }, onError: edit.onError },
  );
  const reset = useAction(() => api(`/api/admin/cms/email-templates/${item.key}`, { method: 'DELETE' }), { success: 'Texte par défaut rétabli', invalidate: [['email-templates']], onSuccess: onClose });
  const draft = useAction((v: Parts) => api<Preview & { errors: string[] }>(`/api/admin/emails/previews/template/${item.key}`, { method: 'POST', body: v }), {
    onSuccess: (p) => {
      setErrors(p.errors ?? []);
      setPreview(p);
    },
  });
  /** Fermée après un conflit : la liste est relue. */
  const close = () => {
    edit.onOpenChange(false);
    onClose();
  };
  const values = () => {
    const v = form.getFieldsValue();
    return { subject: v.subject ?? '', preheader: v.preheader ?? '', body: v.body ?? '', buttonLabel: item.hasButton ? (v.buttonLabel ?? '') : '' };
  };
  return (
    <Drawer open width={1040} onClose={close} title={item.label} destroyOnHidden extra={<Typography.Text code>{item.key}</Typography.Text>}>
      <Row gutter={24}>
        <Col xs={24} lg={15}>
          <Typography.Paragraph type="secondary">{item.when}</Typography.Paragraph>
          {errors.length > 0 && <Alert type="error" showIcon style={{ marginBottom: 12 }} title="À corriger avant d’enregistrer" description={<ul style={{ margin: 0 }}>{errors.map((e) => <li key={e}>{e}</li>)}</ul>} />}
          <Form form={form} layout="vertical" initialValues={initial} onFinish={() => save.mutate(values())}>
            <KeepDraft id={`modele#${item.key}`} label={item.label} />
            <Form.Item name="subject" label="Objet" rules={[{ required: true, min: 3, max: 150 }]}>
              <Input />
            </Form.Item>
            <Form.Item name="preheader" label="Préheader" extra="Texte affiché après l’objet dans la boîte de réception. Vide : début du texte." rules={[{ max: 150 }]}>
              <Input placeholder="Déduit du texte" />
            </Form.Item>
            <Form.Item name="body" label="Texte" rules={[{ required: true }]}>
              <RichText variant="email" placeholder="Texte de l’e-mail" />
            </Form.Item>
            {item.hasButton && (
              <Form.Item name="buttonLabel" label="Texte du bouton" extra="Le lien du bouton est fixé par Wisal. Vide : pas de bouton." rules={[{ max: 60 }]}>
                <Input />
              </Form.Item>
            )}
            <Space wrap>
              <Button type="primary" htmlType="submit" loading={save.isPending}>
                Enregistrer
              </Button>
              <Button onClick={() => draft.mutate(values())} loading={draft.isPending} data-testid="template-preview">
                Aperçu
              </Button>
              <Popconfirm title="Revenir au texte par défaut ?" description="Le texte modifié sera supprimé." okText="Oui" cancelText="Non" onConfirm={() => reset.mutateAsync(undefined)} disabled={!item.custom}>
                <Button disabled={!item.custom}>Rétablir le texte par défaut</Button>
              </Popconfirm>
              <Button onClick={() => form.setFieldsValue(item.default)}>Charger le texte par défaut</Button>
              <Button type="link" onClick={close}>
                Annuler
              </Button>
            </Space>
          </Form>
        </Col>
        <Col xs={24} lg={9}>
          <Card size="small" title="Variables disponibles">
            <List
              size="small"
              dataSource={[...item.vars, ...(item.hasButton ? [{ name: 'bouton', label: 'Emplacement du bouton', required: false, sample: '' }] : [])]}
              renderItem={(v) => (
                <List.Item>
                  <Space orientation="vertical" size={0}>
                    <Space>
                      <Typography.Text code copyable={{ text: `{{${v.name}}}`, tooltips: ['Copier', 'Copié'] }}>{`{{${v.name}}}`}</Typography.Text>
                      {v.required && <Tag color="red">obligatoire</Tag>}
                    </Space>
                    <Typography.Text type="secondary">{v.label}</Typography.Text>
                    {v.sample && !v.name.endsWith('Html') && <Typography.Text type="secondary" style={{ fontSize: 12 }}>Exemple : {v.sample}</Typography.Text>}
                  </Space>
                </List.Item>
              )}
            />
          </Card>
        </Col>
      </Row>
      <Modal open={!!preview} onCancel={() => setPreview(null)} footer={null} width={760} title={preview ? `Aperçu : ${preview.subject}` : 'Aperçu'} destroyOnHidden>
        {preview && <EmailFrame html={preview.html} title="Aperçu du modèle" height={640} />}
      </Modal>
    </Drawer>
  );
}
