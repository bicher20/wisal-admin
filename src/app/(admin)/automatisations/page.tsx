'use client';

import { PageContainer } from '@/components/page-container';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Descriptions, Drawer, Empty, Form, Input, InputNumber, Modal, Popconfirm, Radio, Space, Switch, Table, Tabs, Tag, Tooltip, Typography } from 'antd';
import { Select } from '@/components/select';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import {
  CHANNEL_LABEL,
  GROUPS,
  NEWSLETTER_STATUS,
  SEND_STATUS,
  type BackupStatus,
  type Channel,
  type Guards,
  type NewsletterDraft,
  type ParamField,
  type Rule,
  type RuleDetail,
  type RuleList,
  type RulePreview,
  type WelcomeTip,
} from '@/components/automations/api';
import { RichText } from '@/components/cms/rich-text';
import { EmailFrame } from '@/components/emails/email-frame';
import { PRIORITY } from '@/components/emails/api';
import { QueryState } from '@/components/query-state';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { api, ApiError } from '@/lib/api';
import { ChangedElsewhere, changedFields, differences, mergeChanges, NOTHING, stillThere } from '@/lib/changes';
import { fmtDateTime, fmtNumber } from '@/lib/format';
import { inOrder, saved, useAction } from '@/lib/hooks';
import { KeepDraft } from '@/components/keep-draft';
import { removeDraft } from '@/lib/form-drafts';

const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)} %` : '—');

// ------------------------------------------------------------------ Aperçu (e-mail + cloche)

function PreviewModal({ preview, onClose }: { preview: RulePreview | null; onClose: () => void }) {
  return (
    <Modal open={!!preview} onCancel={onClose} footer={null} width={780} title="Aperçu" destroyOnHidden>
      {preview && (
        <Space orientation="vertical" style={{ width: '100%' }} size="middle">
          {preview.bell && (
            <Card size="small" title="Notification (cloche)" data-testid="preview-bell">
              <Typography.Text strong>{preview.bell.title}</Typography.Text>
              {preview.bell.body && <Typography.Paragraph style={{ margin: 0 }}>{preview.bell.body}</Typography.Paragraph>}
            </Card>
          )}
          {preview.email ? (
            <Card size="small" title={`E-mail : ${preview.email.subject}`} extra={<Tag color={PRIORITY[preview.email.priority as keyof typeof PRIORITY]?.color}>{PRIORITY[preview.email.priority as keyof typeof PRIORITY]?.label ?? preview.email.priority}</Tag>} data-testid="preview-email">
              <EmailFrame html={preview.email.html} title="Aperçu de l’e-mail" height={560} />
            </Card>
          ) : (
            <Typography.Text type="secondary">Cette automatisation n’envoie pas d’e-mail.</Typography.Text>
          )}
        </Space>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ Réglages d'une règle

/** Champ d'un réglage : reçoit de Form.Item value, onChange, checked et id, transmis au contrôle Ant Design. */
function ParamInput({ f, ...rest }: { f: ParamField } & Record<string, unknown>) {
  if (f.type === 'number') return <InputNumber {...rest} min={f.min} max={f.max} precision={0} suffix={f.unit} style={{ width: 200 }} />;
  if (f.type === 'boolean') return <Switch {...rest} />;
  if (f.type === 'select') return <Select {...rest} options={f.options} style={{ width: 280 }} />;
  if (f.type === 'text') return <Input {...rest} maxLength={f.maxLength} showCount />;
  return <Select {...rest} mode="tags" tokenSeparators={[',', ';']} open={false} placeholder="Saisir puis Entrée" style={{ width: '100%' }} maxCount={f.maxItems} />;
}

type FormValues = { enabled: boolean; channel: Channel; params: Record<string, unknown>; bellTitle: string; bellBody: string; subject?: string; body?: string; extra?: Record<string, { subject: string; body: string }> };

const ruleInitial = (r: RuleDetail) => ({ enabled: r.config.enabled, channel: r.config.channel, params: r.config.params, bellTitle: r.config.bellTitle, bellBody: r.config.bellBody, subject: r.template?.subject, body: r.template?.body, extra: Object.fromEntries((r.extraTemplates ?? []).map((e) => [e.key, { subject: e.template.subject, body: e.template.body }])) });

function RuleDrawer({ ruleKey, onClose }: { ruleKey: string; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['automation', ruleKey], queryFn: () => api<RuleDetail>(`/api/admin/automations/${ruleKey}`) });
  const [form] = Form.useForm<FormValues>();
  const [preview, setPreview] = useState<RulePreview | null>(null);
  const r = q.data;
  const kept = useKeptForm(form, ruleKey, r && ruleInitial(r));
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['automations'] });
    void qc.invalidateQueries({ queryKey: ['automation', ruleKey] });
  };
  const save = useAction(
    async (onto: OntoFresh) => {
      const now = await api<RuleDetail>(`/api/admin/automations/${ruleKey}`);
      const before = ruleInitial(now);
      const v = onto(before, () => qc.setQueryData(['automation', ruleKey], now));
      if (!v) return null;
      const steps: (() => Promise<unknown>)[] = [];
      // L'API complète avec ce qu'elle a : seuls les champs changés partent
      const params = changedFields(before.params, v.params ?? {});
      const rule = {
        ...changedFields({ enabled: before.enabled, channel: before.channel }, { enabled: v.enabled, channel: v.channel }),
        ...(Object.keys(params).length ? { params } : {}),
        ...(now.hasBell ? changedFields({ bellTitle: before.bellTitle, bellBody: before.bellBody }, { bellTitle: v.bellTitle, bellBody: v.bellBody }) : {}),
      };
      if (now.cadence !== 'event' && Object.keys(rule).length) steps.push(() => api(`/api/admin/automations/${ruleKey}`, { method: 'PATCH', body: rule }));
      if (now.template && v.subject && v.body && (v.subject !== before.subject || v.body !== before.body)) steps.push(() => api(`/api/admin/automations/${ruleKey}/template`, { method: 'PUT', body: { subject: v.subject, body: v.body } }));
      for (const e of now.extraTemplates ?? []) {
        const x = v.extra[e.key];
        if (x?.subject && x.body && (x.subject !== e.template.subject || x.body !== e.template.body)) steps.push(() => api(`/api/admin/automations/${ruleKey}/template/${e.key}`, { method: 'PUT', body: x }));
      }
      await inOrder(steps);
      return steps.length || null;
    },
    { success: (n) => (n ? 'Automatisation enregistrée' : NOTHING), invalidate: [['automations'], ['automation', ruleKey]] },
  );
  const doPreview = useAction(
    (variant?: string) => {
      const v = form.getFieldsValue();
      const mail = variant ? v.extra?.[variant] : { subject: v.subject, body: v.body };
      return api<RulePreview>(`/api/admin/automations/${ruleKey}/preview`, {
        body: { ...(variant ? { variant } : {}), ...(mail?.subject ? { subject: mail.subject } : {}), ...(mail?.body ? { body: mail.body } : {}), ...(v.bellTitle ? { bellTitle: v.bellTitle } : {}), ...(v.bellBody !== undefined ? { bellBody: v.bellBody } : {}) },
      });
    },
    { onSuccess: (p) => setPreview(p) },
  );
  const reset = useAction(() => kept.replacing(() => api(`/api/admin/automations/${ruleKey}`, { method: 'DELETE' })), { success: 'Réglages par défaut rétablis', onSuccess: refresh });
  // Seul l'e-mail remis à son texte d'origine perd sa saisie : le reste de la fiche est gardé
  const resetTpl = useAction((variant?: string) => kept.replacing(() => api(`/api/admin/automations/${ruleKey}/template${variant ? `/${variant}` : ''}`, { method: 'DELETE' }), variant ? [`extra.${variant}`] : ['subject', 'body']), { success: 'Texte par défaut rétabli', onSuccess: refresh });
  const run = useAction(() => api<{ sent: number; candidates: number; converted: number }>(`/api/admin/automations/${ruleKey}/run`, { body: {} }), {
    success: (x) => `Exécutée : ${x.sent} envoi(s) ou action(s) sur ${x.candidates} sujet(s)`,
    onSuccess: refresh,
  });
  const managed = r?.cadence === 'event';
  return (
    <Drawer open onClose={onClose} size={720} title={r?.label ?? 'Automatisation'} destroyOnHidden>
      <QueryState isPending={q.isPending} error={q.error}>
        {r && (
          <Space orientation="vertical" style={{ width: '100%' }} size="middle">
            <Typography.Paragraph style={{ margin: 0 }}>{r.description}</Typography.Paragraph>
            <Descriptions
              size="small"
              column={1}
              bordered
              items={[
                { key: 't', label: 'Déclencheur', children: r.trigger },
                { key: 'p', label: 'Priorité', children: r.audience === 'team' ? 'Équipe Wisal' : <Tag color={PRIORITY[r.priority].color}>{PRIORITY[r.priority].label}</Tag> },
                ...(r.conversion ? [{ key: 'c', label: 'Converti si', children: r.conversion }] : []),
                ...(r.managedBy ? [{ key: 'm', label: 'Géré par', children: r.managedBy }] : []),
                ...(r.teamCategory ? [{ key: 'd', label: 'Destinataires', children: <Link href="/parametres/notifications">Paramètres → Notifications</Link> }] : []),
                ...(r.key === 'lead_routing' ? [{ key: 'r', label: 'Règles de répartition', children: <Link href="/crm/configuration">CRM → Configuration</Link> }] : []),
              ]}
            />
            {r.priority !== 'business' && !r.proMode && r.audience === 'user' && (
              <Alert type="info" showIcon title="Offre gratuite de Resend" description="Cette automatisation n’envoie que la notification dans la cloche. L’e-mail s’ajoutera automatiquement au passage en mode Pro (E-mails → Plafonds)." />
            )}
            {managed && <Alert type="info" showIcon title={`Déclenchée par le module ${r.managedBy}`} description="Seul le texte de l’e-mail se règle ici." />}
            {kept.notice({ channel: CHANNEL_LABEL, ...Object.fromEntries(r.paramFields.map((f) => [`params.${f.key}`, f.type === 'select' ? Object.fromEntries(f.options.map((o) => [o.value, o.label])) : undefined])) })}
            <Form
              form={form}
              layout="vertical"
              initialValues={ruleInitial(r)}
              onFinish={() => void kept.save(save.mutateAsync(kept.edit()))}
              data-testid="rule-form"
              disabled={save.isPending}
            >
              {!managed && (
                <>
                  <Form.Item name="enabled" label="Active" valuePropName="checked">
                    <Switch data-testid="rule-enabled" />
                  </Form.Item>
                  {r.channels.length > 1 && (
                    <Form.Item name="channel" label="Canal">
                      <Radio.Group options={r.channels.map((c) => ({ value: c, label: CHANNEL_LABEL[c] }))} optionType="button" />
                    </Form.Item>
                  )}
                  {r.paramFields.map((f) => (
                    <div key={f.key} data-testid={`param-${f.key}`}>
                      <Form.Item name={['params', f.key]} label={f.label} extra={f.help} valuePropName={f.type === 'boolean' ? 'checked' : 'value'} rules={f.type === 'number' ? [{ required: true, message: 'Valeur obligatoire' }] : []}>
                        <ParamInput f={f} />
                      </Form.Item>
                    </div>
                  ))}
                  {r.hasBell && (
                    <Card size="small" title="Notification (cloche)" style={{ marginBottom: 16 }}>
                      <Form.Item name="bellTitle" label="Titre" rules={[{ required: true, min: 3, max: 200 }]}>
                        <Input />
                      </Form.Item>
                      <Form.Item name="bellBody" label="Texte" rules={[{ max: 500 }]}>
                        <Input.TextArea autoSize={{ minRows: 1, maxRows: 4 }} />
                      </Form.Item>
                    </Card>
                  )}
                </>
              )}
              {r.template && (
                <Card
                  size="small"
                  title="E-mail"
                  style={{ marginBottom: 16 }}
                  extra={
                    r.template.customized ? (
                      <Popconfirm title="Revenir au texte par défaut ?" okText="Oui" cancelText="Non" onConfirm={() => resetTpl.mutateAsync(undefined)}>
                        <Button size="small" type="link">
                          Texte par défaut
                        </Button>
                      </Popconfirm>
                    ) : (
                      <Tag>Texte par défaut</Tag>
                    )
                  }
                >
                  <Space wrap style={{ marginBottom: 8 }}>
                    {[...new Set([...r.templateVars, 'link'])].map((v) => (
                      <Tag key={v}>{`{{${v}}}`}</Tag>
                    ))}
                  </Space>
                  <Form.Item name="subject" label="Objet" rules={[{ required: true, min: 3, max: 150 }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item name="body" label="Texte" rules={[{ required: true }]}>
                    <RichText />
                  </Form.Item>
                </Card>
              )}
              {(r.extraTemplates ?? []).map((e) => (
                <Card
                  key={e.key}
                  size="small"
                  title={`E-mail : ${e.label}`}
                  style={{ marginBottom: 16 }}
                  data-testid={`extra-${e.key}`}
                  extra={
                    <Space>
                      <Button size="small" onClick={() => doPreview.mutate(e.key)} loading={doPreview.isPending && doPreview.variables === e.key} data-testid={`preview-${e.key}`}>
                        Aperçu
                      </Button>
                      {e.template.customized ? (
                        <Popconfirm title="Revenir au texte par défaut ?" okText="Oui" cancelText="Non" onConfirm={() => resetTpl.mutateAsync(e.key)}>
                          <Button size="small" type="link">
                            Texte par défaut
                          </Button>
                        </Popconfirm>
                      ) : (
                        <Tag>Texte par défaut</Tag>
                      )}
                    </Space>
                  }
                >
                  <Space wrap style={{ marginBottom: 8 }}>
                    {[...new Set([...e.vars, 'link'])].map((v) => (
                      <Tag key={v}>{`{{${v}}}`}</Tag>
                    ))}
                  </Space>
                  <Form.Item name={['extra', e.key, 'subject']} label="Objet" rules={[{ required: true, min: 3, max: 150 }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item name={['extra', e.key, 'body']} label="Texte" rules={[{ required: true }]}>
                    <RichText />
                  </Form.Item>
                </Card>
              ))}
              <Space wrap>
                <Button type="primary" htmlType="submit" loading={save.isPending} data-testid="rule-save">
                  Enregistrer
                </Button>
                <Button onClick={() => doPreview.mutate(undefined)} loading={doPreview.isPending && !doPreview.variables} data-testid="rule-preview">
                  Aperçu
                </Button>
                {!managed && (
                  <Popconfirm title="Exécuter maintenant ?" description="Mêmes garde-fous que la tâche planifiée : aucun sujet n’est relancé deux fois." okText="Exécuter" cancelText="Annuler" onConfirm={() => run.mutateAsync(undefined)}>
                    <Button loading={run.isPending}>Exécuter maintenant</Button>
                  </Popconfirm>
                )}
                {!managed && r.config.customized && (
                  <Popconfirm title="Rétablir les réglages par défaut ?" okText="Oui" cancelText="Non" onConfirm={() => reset.mutateAsync(undefined)}>
                    <Button type="link">Réglages par défaut</Button>
                  </Popconfirm>
                )}
              </Space>
            </Form>
            <Typography.Title level={5} style={{ marginBottom: 0 }}>
              Derniers déclenchements
            </Typography.Title>
            <Table
              size="small"
              rowKey="id"
              dataSource={r.recent}
              pagination={false}
              locale={{ emptyText: <Empty description="Aucun déclenchement pour l’instant" /> }}
              columns={[
                { title: 'Date', dataIndex: 'createdAt', width: 150, render: (v: string) => fmtDateTime(v) },
                { title: 'Sujet', dataIndex: 'subjectKey', ellipsis: true },
                { title: 'Issue', dataIndex: 'status', width: 170, render: (s: string) => <Tag color={SEND_STATUS[s]?.color}>{SEND_STATUS[s]?.label ?? s}</Tag> },
                { title: 'Canaux', key: 'c', width: 120, render: (_: unknown, s) => [s.emailed && 'E-mail', s.belled && 'Cloche'].filter(Boolean).join(' + ') || '—' },
                { title: 'Converti', dataIndex: 'convertedAt', width: 90, render: (v: string | null) => (v ? <Tag color="success">Oui</Tag> : '—') },
              ]}
            />
          </Space>
        )}
      </QueryState>
      <PreviewModal preview={preview} onClose={() => setPreview(null)} />
    </Drawer>
  );
}

// ------------------------------------------------------------------ Liste des règles

function RulesTab({ data, onOpen }: { data: RuleList; onOpen: (k: string) => void }) {
  const qc = useQueryClient();
  const toggle = useAction((v: { key: string; enabled: boolean }) => api(`/api/admin/automations/${v.key}`, { method: 'PATCH', body: { enabled: v.enabled } }), {
    success: (r) => ((r as { enabled: boolean }).enabled ? 'Automatisation activée' : 'Automatisation coupée'),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['automations'] }),
  });
  const groups = Object.entries(GROUPS) as [Rule['group'], (typeof GROUPS)[Rule['group']]][];
  return (
    <Space orientation="vertical" style={{ width: '100%' }} size="large">
      {!data.proMode && (
        <Alert
          type="info"
          showIcon
          title="Offre gratuite de Resend (100 e-mails par jour)"
          description="Les e-mails « engagement » et la newsletter sont en attente du mode Pro : la cloche les remplace. Les e-mails qui rapportent (leads, devis, paiements, candidats) partent normalement."
        />
      )}
      {groups.map(([g, meta]) => (
        <Card key={g} title={meta.title} size="small" extra={<Typography.Text type="secondary">{meta.help}</Typography.Text>}>
          <Table<Rule>
            size="small"
            rowKey="key"
            dataSource={data.items.filter((i) => i.group === g)}
            pagination={false}
            scroll={{ x: 960 }}
            onRow={(r) => ({ 'data-testid': `rule-${r.key}` }) as React.HTMLAttributes<HTMLElement>}
            columns={[
              {
                title: 'Active',
                key: 'on',
                width: 70,
                render: (_, r) =>
                  r.cadence === 'event' ? (
                    <Tooltip title={`Géré par ${r.managedBy}`}>
                      <Tag>Toujours</Tag>
                    </Tooltip>
                  ) : (
                    <Switch size="small" checked={r.config.enabled} loading={toggle.isPending && toggle.variables?.key === r.key} onChange={(enabled) => toggle.mutate({ key: r.key, enabled })} aria-label={`Activer « ${r.label} »`} data-testid={`toggle-${r.key}`} />
                  ),
              },
              {
                title: 'Automatisation',
                key: 'label',
                render: (_, r) => (
                  <Space orientation="vertical" size={0}>
                    <Button type="link" style={{ padding: 0, height: 'auto' }} onClick={() => onOpen(r.key)} data-testid={`open-${r.key}`}>
                      {r.label}
                    </Button>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {r.trigger}
                    </Typography.Text>
                  </Space>
                ),
              },
              {
                title: 'Canal',
                key: 'ch',
                width: 170,
                render: (_, r) => (
                  <Space orientation="vertical" size={2}>
                    <Tag>{CHANNEL_LABEL[r.config.channel]}</Tag>
                    {(r.config.channel === 'email' || r.config.channel === 'both') && !r.effective.email && r.audience === 'user' && (
                      <Tooltip title="E-mail en attente du mode Pro : seule la cloche part.">
                        <Tag color="gold">E-mail en mode Pro</Tag>
                      </Tooltip>
                    )}
                  </Space>
                ),
              },
              { title: 'Déclenchés', key: 't', width: 100, align: 'right', render: (_, r) => fmtNumber(r.stats.triggered) },
              { title: 'E-mails', key: 'e', width: 80, align: 'right', render: (_, r) => fmtNumber(r.stats.emailed) },
              { title: 'Cloches', key: 'b', width: 80, align: 'right', render: (_, r) => fmtNumber(r.stats.belled) },
              {
                title: <Tooltip title="Suivi des ouvertures désactivé chez Resend (délivrabilité des codes).">Ouverts</Tooltip>,
                key: 'o',
                width: 80,
                align: 'right',
                render: (_, r) => (data.openTracking ? fmtNumber(r.stats.opened) : r.stats.emailed ? 'non suivi' : '—'),
              },
              {
                title: 'Convertis',
                key: 'cv',
                width: 110,
                align: 'right',
                render: (_, r) => (r.conversion ? <Tooltip title={r.conversion}>{`${fmtNumber(r.stats.converted)} (${pct(r.stats.converted, r.stats.sent + r.stats.actions)})`}</Tooltip> : '—'),
              },
              { title: 'Dernier', key: 'l', width: 140, render: (_, r) => (r.stats.lastRunAt ? fmtDateTime(r.stats.lastRunAt) : '—') },
            ]}
          />
        </Card>
      ))}
      <Typography.Text type="secondary">Statistiques des 30 derniers jours. « Convertis » : l’action attendue a eu lieu après la relance (fenêtre réglable dans Garde-fous).</Typography.Text>
    </Space>
  );
}

// ------------------------------------------------------------------ Garde-fous, accueil, sauvegardes

function SettingsTab() {
  const qc = useQueryClient();
  const read = () => api<{ guards: Guards; welcomeTips: Record<string, WelcomeTip>; backup: BackupStatus }>('/api/admin/automations/settings');
  const q = useQuery({ queryKey: ['automations-settings'], queryFn: read });
  const [guardsForm] = Form.useForm<Guards>();
  const [tipsForm] = Form.useForm<{ tips: Record<string, WelcomeTip> }>();
  const saveGuards = useAction(
    async (onto: OntoFresh) => {
      const now = await read();
      const body = onto(now.guards, () => qc.setQueryData(['automations-settings'], now));
      return body && api('/api/admin/automations/settings/guards', { method: 'PUT', body });
    },
    { success: (r) => (r === null ? NOTHING : 'Garde-fous enregistrés'), invalidate: [['automations-settings'], ['automations']] },
  );
  const saveTips = useAction(
    async (onto: OntoFresh) => {
      const now = await read();
      const v = onto({ tips: now.welcomeTips }, () => qc.setQueryData(['automations-settings'], now));
      return v && api('/api/admin/automations/settings/welcomeTips', { method: 'PUT', body: v.tips });
    },
    { success: (r) => (r === null ? NOTHING : 'Conseils enregistrés'), invalidate: [['automations-settings']] },
  );
  const keptGuards = useKeptForm(guardsForm, 'garde-fous', q.data?.guards);
  const kept = useKeptForm(tipsForm, 'conseils', q.data && { tips: q.data.welcomeTips });
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {q.data && (
        <Space orientation="vertical" style={{ width: '100%' }} size="large">
          <Card size="small" title="Garde-fous anti-spam">
            {keptGuards.notice()}
            <Form form={guardsForm} layout="vertical" initialValues={q.data.guards} onFinish={() => void keptGuards.save(saveGuards.mutateAsync(keptGuards.edit()))} data-testid="guards-form">
              <Form.Item name="weeklyCapPerUser" label="Relances au plus par utilisateur et par semaine" extra="Concerne les relances non indispensables (panier, devis, brouillon, accueil, avis). Une relance au plus par sujet, toujours.">
                <InputNumber min={1} max={50} precision={0} />
              </Form.Item>
              <Form.Item name="conversionWindowDays" label="Fenêtre de mesure des conversions" extra="Une action réalisée dans ce délai après la relance compte comme convertie.">
                <InputNumber min={1} max={90} precision={0} suffix="jours" />
              </Form.Item>
              <Button type="primary" htmlType="submit" loading={saveGuards.isPending}>
                Enregistrer
              </Button>
            </Form>
          </Card>
          <Card size="small" title="Sauvegardes (fichier témoin du serveur)">
            {!q.data.backup.configured ? (
              <Typography.Text type="secondary">Non configuré sur ce serveur (variable BACKUP_STATUS_FILE, imposée par le déploiement Dokploy).</Typography.Text>
            ) : q.data.backup.lastSuccessAt ? (
              <Typography.Text>
                Dernière sauvegarde réussie : <strong>{fmtDateTime(q.data.backup.lastSuccessAt)}</strong> (il y a {q.data.backup.ageHours} h)
              </Typography.Text>
            ) : (
              <Alert type="error" showIcon title={q.data.backup.error ?? 'Aucune sauvegarde réussie'} />
            )}
          </Card>
          <Card size="small" title="Accueil J+3 et J+7 : conseil par type de compte">
            {kept.notice()}
            <Form form={tipsForm} layout="vertical" onFinish={() => void kept.save(saveTips.mutateAsync(kept.edit()))}>
              {Object.keys(q.data.welcomeTips).map((k) => (
                <Card key={k} size="small" type="inner" title={q.data.welcomeTips[k]!.profil} style={{ marginBottom: 12 }}>
                  <Form.Item name={['tips', k, 'profil']} label="Nom du profil" rules={[{ required: true, min: 2, max: 60 }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item name={['tips', k, 'd3']} label="Conseil J+3" rules={[{ required: true, min: 5, max: 300 }]}>
                    <Input.TextArea autoSize />
                  </Form.Item>
                  <Form.Item name={['tips', k, 'd7']} label="Conseil J+7" rules={[{ required: true, min: 5, max: 300 }]}>
                    <Input.TextArea autoSize />
                  </Form.Item>
                  <Form.Item name={['tips', k, 'link']} label="Lien (chemin du site)" rules={[{ required: true, pattern: /^\/[a-z0-9/_-]*$/, message: 'Chemin commençant par /' }]}>
                    <Input />
                  </Form.Item>
                </Card>
              ))}
              <Button type="primary" htmlType="submit" loading={saveTips.isPending}>
                Enregistrer
              </Button>
            </Form>
          </Card>
        </Space>
      )}
    </QueryState>
  );
}

// ------------------------------------------------------------------ Newsletter

function NewsletterTab({ proMode }: { proMode: boolean }) {
  const q = useQuery({ queryKey: ['automations-newsletter'], queryFn: () => api<{ items: NewsletterDraft[] }>('/api/admin/automations/newsletter') });
  const qc = useQueryClient();
  const [editing, setEditing] = useState<NewsletterDraft | null>(null);
  const [preview, setPreview] = useState<RulePreview | null>(null);
  const [form] = Form.useForm<{ subject: string; body: string }>();
  const save = useAction(
    async (v: { subject: string; body: string }) => {
      const parts = (d: { subject: string; body: string }) => ({ subject: d.subject, body: d.body });
      const now = stillThere((await api<{ items: NewsletterDraft[] }>('/api/admin/automations/newsletter')).items, editing!.id);
      const diff = mergeChanges(parts(editing!), parts(now), parts(v), { subject: 'Objet', body: 'Contenu' });
      return diff && api(`/api/admin/automations/newsletter/${editing!.id}`, { method: 'PUT', body: diff.merged });
    },
    {
      success: (r) => (r === null ? NOTHING : 'Brouillon enregistré'),
      invalidate: [['automations-newsletter']],
      onSuccess: () => {
        removeDraft(`newsletter#${editing?.id}`);
        setEditing(null);
      },
      // Un second enregistrement garde la saisie ; la liste derrière la fenêtre montre déjà la version du collègue
      onError: (e) => {
        sending(e);
        if (!(e instanceof ChangedElsewhere)) return;
        setEditing((d) => d && { ...d, ...(e.seen as { subject: string; body: string }) });
        void qc.invalidateQueries({ queryKey: ['automations-newsletter'] });
      },
    },
  );
  const readDrafts = () => api<{ items: NewsletterDraft[] }>('/api/admin/automations/newsletter');
  /** Envoi commencé entre-temps : la liste relue le montre, et la fenêtre de modification n'a plus d'objet. */
  const sending = (e: unknown) => {
    if (!(e instanceof ApiError) || e.code !== 'NEWSLETTER_SENDING') return;
    setEditing(null);
    void qc.invalidateQueries({ queryKey: ['automations-newsletter'] });
  };
  const decide = useAction(
    async ({ d, decision }: { d: NewsletterDraft; decision: 'approve' | 'discard' | 'send' }) => {
      if (decision !== 'discard') {
        // Ce qui part aux abonnés est le texte affiché, pas celui qu'un collègue vient d'enregistrer
        const now = await readDrafts();
        const names = differences(d, stillThere(now.items, d.id), { subject: 'Objet', body: 'Contenu' });
        if (names.length) {
          qc.setQueryData(['automations-newsletter'], now);
          throw new ApiError(409, 'CHANGED_SINCE', `Rien n’a été validé ni envoyé : ${names.join(' et ').toLowerCase()} modifié par quelqu’un d’autre depuis l’affichage. Relisez l’aperçu, puis recommencez.`);
        }
      }
      return api(`/api/admin/automations/newsletter/${d.id}/${decision}`, { body: {} });
    },
    {
      success: (r) => ((r as NewsletterDraft).status === 'sent' ? 'Newsletter envoyée' : (r as NewsletterDraft).status === 'approved' ? 'Newsletter validée' : 'Brouillon écarté'),
      invalidate: [['automations-newsletter']],
      onError: sending,
    },
  );
  const show = useAction((d: NewsletterDraft) => api<RulePreview>('/api/admin/automations/newsletter_monthly/preview', { body: { subject: d.subject, body: d.body } }), { onSuccess: (p) => setPreview(p) });
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Alert
          type="info"
          showIcon
          title="Brouillon préparé chaque mois, jamais envoyé sans validation"
          description={proMode ? 'Mode Pro actif : « Valider et envoyer » part aux abonnés confirmés.' : 'Offre gratuite : une newsletter validée partira automatiquement au passage en mode Pro (E-mails → Plafonds).'}
        />
        <Table
          size="small"
          rowKey="id"
          dataSource={q.data?.items ?? []}
          pagination={false}
          locale={{ emptyText: <Empty description="Aucun brouillon : le premier sera préparé au début du mois prochain." /> }}
          columns={[
            { title: 'Mois', dataIndex: 'period', width: 90 },
            { title: 'Objet', dataIndex: 'subject', ellipsis: true },
            { title: 'Statut', dataIndex: 'status', width: 130, render: (s: NewsletterDraft['status'], d: NewsletterDraft) => (d.sending ? <Tag color="processing">Envoi en cours</Tag> : <Tag color={NEWSLETTER_STATUS[s].color}>{NEWSLETTER_STATUS[s].label}</Tag>) },
            { title: 'Envoyée', key: 'sent', width: 170, render: (_: unknown, d) => (d.sentAt ? `${fmtDateTime(d.sentAt)} (${fmtNumber(d.recipients)})` : '—') },
            {
              title: '',
              key: 'a',
              width: 360,
              render: (_: unknown, d) =>
                d.sending || d.status === 'sent' || d.status === 'discarded' ? (
                  <Button size="small" onClick={() => show.mutate(d)}>
                    Aperçu
                  </Button>
                ) : (
                  <Space wrap>
                    <Button size="small" onClick={() => show.mutate(d)}>
                      Aperçu
                    </Button>
                    <Button
                      size="small"
                      onClick={() => {
                        form.setFieldsValue({ subject: d.subject, body: d.body });
                        setEditing(d);
                      }}
                    >
                      Modifier
                    </Button>
                    {d.status === 'draft' && (
                      <Button size="small" onClick={() => decide.mutate({ d, decision: 'approve' })}>
                        Valider
                      </Button>
                    )}
                    <Popconfirm title="Envoyer maintenant aux abonnés ?" okText="Envoyer" cancelText="Annuler" onConfirm={() => saved(decide.mutateAsync({ d, decision: 'send' }))} disabled={!proMode}>
                      <Tooltip title={proMode ? '' : 'Disponible en mode Pro'}>
                        <Button size="small" type="primary" disabled={!proMode}>
                          Valider et envoyer
                        </Button>
                      </Tooltip>
                    </Popconfirm>
                    <Popconfirm title="Écarter ce brouillon ?" okText="Écarter" cancelText="Annuler" onConfirm={() => saved(decide.mutateAsync({ d, decision: 'discard' }))}>
                      <Button size="small" type="link" danger>
                        Écarter
                      </Button>
                    </Popconfirm>
                  </Space>
                ),
            },
          ]}
        />
      </Space>
      <Modal open={!!editing} onCancel={() => setEditing(null)} title={`Newsletter ${editing?.period ?? ''}`} width={760} okText="Enregistrer" cancelText="Annuler" onOk={() => form.submit()} confirmLoading={save.isPending} destroyOnHidden>
        <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)}>
          <KeepDraft id={`newsletter#${editing?.id}`} label={`Newsletter ${editing?.period ?? ''}`} />
          <Form.Item name="subject" label="Objet" rules={[{ required: true, min: 3, max: 150 }]}>
            <Input />
          </Form.Item>
          <Form.Item name="body" label="Contenu" rules={[{ required: true }]}>
            <RichText />
          </Form.Item>
        </Form>
      </Modal>
      <PreviewModal preview={preview} onClose={() => setPreview(null)} />
    </QueryState>
  );
}

// ------------------------------------------------------------------ Page

function Automations() {
  const params = useSearchParams();
  const q = useQuery({ queryKey: ['automations'], queryFn: () => api<RuleList>('/api/admin/automations') });
  const [open, setOpen] = useState<string | null>(params.get('regle'));
  const [tab, setTab] = useState(params.get('onglet') ?? 'regles');
  return (
    <PageContainer title="Automatisations" content="Relances, rappels, rapports et contrôles automatiques : activez, réglez les délais, les canaux et les textes, et suivez ce qu’ils rapportent.">
      <QueryState isPending={q.isPending} error={q.error}>
        {q.data && (
          <Tabs
            activeKey={tab}
            onChange={setTab}
            items={[
              { key: 'regles', label: 'Règles', children: <RulesTab data={q.data} onOpen={setOpen} /> },
              { key: 'newsletter', label: 'Newsletter', children: <NewsletterTab proMode={q.data.proMode} /> },
              { key: 'reglages', label: 'Garde-fous et réglages', children: <SettingsTab /> },
            ]}
          />
        )}
      </QueryState>
      {open && <RuleDrawer ruleKey={open} onClose={() => setOpen(null)} />}
    </PageContainer>
  );
}

export default function AutomationsPage() {
  return (
    <Suspense>
      <Automations />
    </Suspense>
  );
}
