'use client';

import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Form, Input, List, Popconfirm, Space, Tag, Typography } from 'antd';
import { useState } from 'react';
import { RichText } from '@/components/cms/rich-text';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';

const NAMES: Record<string, string> = {
  lead_ack: 'Accusé de réception d’une demande (compte inscrit)',
  guest_lead_ack: 'Accusé de réception d’une demande (sans compte)',
  listing_expiry: 'Rappel d’expiration d’annonce',
  verify_email: 'Code de confirmation d’adresse',
  login_otp: 'Code de connexion (nouvel appareil, après le mot de passe)',
  login_code: 'Code de connexion sans mot de passe (« Recevoir un code par e-mail »)',
};

/** Emails automatiques : texte personnalisé avec variables {{nom}}, ou retour au texte par défaut. */
export default function EmailTemplates() {
  const q = useQuery({ queryKey: ['email-templates'], queryFn: () => api<{ templates: Record<string, string[]> }>('/api/admin/cms/email-templates') });
  const [editing, setEditing] = useState<string | null>(null);
  const [form] = Form.useForm<{ subject: string; body: string }>();
  const save = useAction((v: { key: string; subject: string; body: string }) => api(`/api/admin/cms/email-templates/${v.key}`, { method: 'PUT', body: { subject: v.subject, body: v.body } }), {
    success: 'Modèle enregistré',
    onSuccess: () => setEditing(null),
  });
  const reset = useAction((key: string) => api(`/api/admin/cms/email-templates/${key}`, { method: 'DELETE' }), { success: 'Texte par défaut rétabli' });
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
        <List
          dataSource={Object.entries(q.data?.templates ?? {})}
          renderItem={([key, vars]) => (
            <Card size="small" style={{ marginBottom: 12 }} title={NAMES[key] ?? key} extra={<Typography.Text code>{key}</Typography.Text>}>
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
    </PageContainer>
  );
}
