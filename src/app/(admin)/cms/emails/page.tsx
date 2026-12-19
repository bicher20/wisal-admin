'use client';

import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Form, Input, List, Modal, Popconfirm, Space, Tag, Typography } from 'antd';
import Link from 'next/link';
import { useState } from 'react';
import type { Preview } from '@/components/emails/api';
import { EmailFrame } from '@/components/emails/email-frame';
import { RichText } from '@/components/cms/rich-text';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';

const NAMES: Record<string, string> = {
  lead_ack: 'Accusé de réception d’une demande (compte inscrit)',
  guest_lead_ack: 'Accusé de réception d’une demande (sans compte)',
  verify_email: 'Code de confirmation d’adresse',
  login_otp: 'Code de connexion (nouvel appareil, après le mot de passe)',
  login_code: 'Code de connexion sans mot de passe (« Recevoir un code par e-mail »)',
  career_application_new: 'Emploi : nouvelle candidature (au recruteur)',
  career_application_status: 'Emploi : statut de candidature (au candidat)',
};

/** Emails automatiques : texte personnalisé avec variables {{nom}}, ou retour au texte par défaut. */
export default function EmailTemplates() {
  const q = useQuery({ queryKey: ['email-templates'], queryFn: () => api<{ templates: Record<string, string[]>; labels?: Record<string, string> }>('/api/admin/cms/email-templates') });
  const [editing, setEditing] = useState<string | null>(null);
  const [form] = Form.useForm<{ subject: string; body: string }>();
  const save = useAction((v: { key: string; subject: string; body: string }) => api(`/api/admin/cms/email-templates/${v.key}`, { method: 'PUT', body: { subject: v.subject, body: v.body } }), {
    success: 'Modèle enregistré',
    onSuccess: () => setEditing(null),
  });
  const reset = useAction((key: string) => api(`/api/admin/cms/email-templates/${key}`, { method: 'DELETE' }), { success: 'Texte par défaut rétabli' });
  const [preview, setPreview] = useState<Preview | null>(null);
  // Aperçu du texte en cours d'édition (non enregistré), dans l'enveloppe commune, avec des données d'exemple
  const draft = useAction((v: { key: string; subject: string; body: string }) => api<Preview>(`/api/admin/emails/previews/template/${v.key}`, { method: 'POST', body: { subject: v.subject, body: v.body } }), {
    onSuccess: (p) => setPreview(p),
  });
  return (
    <PageContainer title="Emails automatiques">
      <QueryState isPending={q.isPending} error={q.error}>
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          title="Variables"
          description="Insérez les variables entre doubles accolades, par exemple {{firstName}}. Les codes de sécurité restent obligatoires dans les emails de code."
        />
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          title="Automatisations"
          description={
            <>
              Les modèles « Automatisation : … » sont aussi modifiables, avec leur texte par défaut pré-rempli et la cloche, depuis <Link href="/automatisations">Automatisations</Link>.
            </>
          }
        />
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          title="Mise en page automatique"
          description="Chaque e-mail reçoit la même enveloppe : logo Wisal.ma, mise en page adaptée au mobile et au mode sombre, pied de page. Un paragraphe qui ne contient qu’un lien devient un bouton ; un paragraphe qui ne contient que {{code}} devient le grand encadré du code. Utilisez « Aperçu » avant d’enregistrer."
        />
        <List
          dataSource={Object.entries(q.data?.templates ?? {})}
          renderItem={([key, vars]) => (
            <Card size="small" style={{ marginBottom: 12 }} title={NAMES[key] ?? q.data?.labels?.[key] ?? key} extra={<Typography.Text code>{key}</Typography.Text>}>
              <Space wrap style={{ marginBottom: 8 }}>
                {vars.map((v) => (
                  <Tag key={v}>{`{{${v}}}`}</Tag>
                ))}
              </Space>
              {editing === key ? (
                <Form form={form} layout="vertical" onFinish={(v) => save.mutate({ key, ...v })}>
                  <Form.Item name="subject" label="Objet" rules={[{ required: true, min: 3, max: 150 }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item name="body" label="Texte" rules={[{ required: true }]}>
                    <RichText />
                  </Form.Item>
                  <Space>
                    <Button type="primary" htmlType="submit" loading={save.isPending}>
                      Enregistrer
                    </Button>
                    <Button onClick={() => draft.mutate({ key, ...form.getFieldsValue() })} loading={draft.isPending}>
                      Aperçu
                    </Button>
                    <Button onClick={() => setEditing(null)}>Annuler</Button>
                  </Space>
                </Form>
              ) : (
                <Space>
                  <Button
                    onClick={() => {
                      form.resetFields();
                      setEditing(key);
                    }}
                  >
                    Personnaliser
                  </Button>
                  <Popconfirm title="Revenir au texte par défaut ?" okText="Oui" cancelText="Non" onConfirm={() => reset.mutateAsync(key)}>
                    <Button type="link">Rétablir le texte par défaut</Button>
                  </Popconfirm>
                </Space>
              )}
            </Card>
          )}
        />
      </QueryState>
      <Modal open={!!preview} onCancel={() => setPreview(null)} footer={null} width={760} title={preview ? `Aperçu : ${preview.subject}` : 'Aperçu'} destroyOnHidden>
        {preview && <EmailFrame html={preview.html} title="Aperçu du modèle" height={640} />}
      </Modal>
    </PageContainer>
  );
}
