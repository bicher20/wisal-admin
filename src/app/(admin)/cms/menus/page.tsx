'use client';

import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Col, Form, Input, Row, Space, Tabs } from 'antd';
import { useEffect } from 'react';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';

type MenuItem = { label: string; href: string; children?: { label: string; href: string }[] };
const hrefRule = { pattern: /^(\/|https:\/\/|mailto:|tel:)/, message: 'Lien interne (/…) ou https://' };

function MenuEditor({ menuKey }: { menuKey: 'header' | 'footer' }) {
  const [form] = Form.useForm<{ items: MenuItem[] }>();
  const q = useQuery({ queryKey: ['menu', menuKey], queryFn: () => api<{ items: MenuItem[] }>(`/api/cms/menus/${menuKey}`) });
  useEffect(() => {
    if (q.data) form.setFieldsValue({ items: q.data.items });
  }, [q.data, form]);
  const save = useAction((items: MenuItem[]) => api(`/api/admin/cms/menus/${menuKey}`, { method: 'PUT', body: { items } }), { success: 'Menu enregistré', invalidate: [['menu', menuKey]] });
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      <Form form={form} layout="vertical" onFinish={(v) => save.mutate((v.items ?? []).map((i) => ({ label: i.label.trim(), href: i.href.trim(), children: (i.children ?? []).map((c) => ({ label: c.label.trim(), href: c.href.trim() })) })))}>
        <Form.List name="items">
          {(fields, { add, remove, move }) => (
            <Space orientation="vertical" style={{ width: '100%' }}>
              {fields.map((f, i) => (
                <Card
                  key={f.key}
                  size="small"
                  extra={
                    <Space size={0}>
                      <Button type="text" size="small" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Monter">
                        ↑
                      </Button>
                      <Button type="text" size="small" disabled={i === fields.length - 1} onClick={() => move(i, i + 1)} aria-label="Descendre">
                        ↓
                      </Button>
                      <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => remove(f.name)} aria-label="Supprimer" />
                    </Space>
                  }
                >
                  <Row gutter={8}>
                    <Col md={10} span={24}>
                      <Form.Item name={[f.name, 'label']} label="Libellé" rules={[{ required: true, max: 40 }]}>
                        <Input />
                      </Form.Item>
                    </Col>
                    <Col md={14} span={24}>
                      <Form.Item name={[f.name, 'href']} label="Lien" rules={[{ required: true }, hrefRule]}>
                        <Input placeholder="/immo" />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Form.List name={[f.name, 'children']}>
                    {(subs, sub) => (
                      <div style={{ paddingLeft: 16, borderLeft: '2px solid #e2e8f0' }}>
                        {subs.map((s) => (
                          <Space.Compact key={s.key} style={{ width: '100%', marginBottom: 8 }}>
                            <Form.Item name={[s.name, 'label']} noStyle rules={[{ required: true, max: 40 }]}>
                              <Input placeholder="Sous-lien" style={{ width: '40%' }} />
                            </Form.Item>
                            <Form.Item name={[s.name, 'href']} noStyle rules={[{ required: true }, hrefRule]}>
                              <Input placeholder="/lien" />
                            </Form.Item>
                            <Button danger icon={<DeleteOutlined />} onClick={() => sub.remove(s.name)} aria-label="Retirer" />
                          </Space.Compact>
                        ))}
                        {subs.length < 12 && (
                          <Button size="small" type="link" icon={<PlusOutlined />} onClick={() => sub.add({ label: '', href: '' })}>
                            Ajouter un sous-lien
                          </Button>
                        )}
                      </div>
                    )}
                  </Form.List>
                </Card>
              ))}
              {fields.length < 12 && (
                <Button type="dashed" block icon={<PlusOutlined />} onClick={() => add({ label: '', href: '', children: [] })}>
                  Ajouter un lien
                </Button>
              )}
              <Button type="primary" htmlType="submit" loading={save.isPending}>
                Enregistrer le menu
              </Button>
            </Space>
          )}
        </Form.List>
      </Form>
    </QueryState>
  );
}

export default function Menus() {
  return (
    <PageContainer title="Menus du site">
      <Tabs
        items={[
          { key: 'header', label: 'En-tête', children: <MenuEditor menuKey="header" /> },
          { key: 'footer', label: 'Pied de page', children: <MenuEditor menuKey="footer" /> },
        ]}
      />
    </PageContainer>
  );
}
