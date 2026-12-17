'use client';

import { FileOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { App, Button, List, Typography } from 'antd';
import { api, errorMessage } from '@/lib/api';
import { env } from '@/lib/env';
import { fmtDateTime } from '@/lib/format';

type Doc = { id: string; filename: string; mime: string; sizeBytes: number; createdAt: string };

/** Pièces d'une demande de financement : ouverture par lien signé valable 5 minutes (accès journalisé). */
export function FinanceDocuments({ leadId }: { leadId: string }) {
  const { message } = App.useApp();
  const q = useQuery({ queryKey: ['finance-docs', leadId], queryFn: async () => (await api<{ items: Doc[] }>(`/api/finance/requests/${leadId}/documents`)).items });
  const open = async (d: Doc) => {
    try {
      const r = await api<{ url: string }>(`/api/finance/documents/${d.id}/link`);
      window.open(`${env.NEXT_PUBLIC_API_URL}${r.url}`, '_blank', 'noopener');
    } catch (e) {
      void message.error(errorMessage(e));
    }
  };
  return (
    <List
      loading={q.isPending}
      dataSource={q.data ?? []}
      locale={{ emptyText: q.error ? errorMessage(q.error) : 'Aucune pièce déposée' }}
      renderItem={(d) => (
        <List.Item actions={[<Button key="o" size="small" onClick={() => void open(d)}>Ouvrir</Button>]}>
          <List.Item.Meta avatar={<FileOutlined />} title={d.filename} description={<Typography.Text type="secondary">{(d.sizeBytes / 1024).toFixed(0)} Ko · {fmtDateTime(d.createdAt)}</Typography.Text>} />
        </List.Item>
      )}
    />
  );
}
