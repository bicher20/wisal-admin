'use client';

import { SendOutlined } from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, Col, Empty, Input, List, Popconfirm, Row, Segmented, Select, Space, Tag, Typography } from 'antd';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { fmtDateTime, fromNow } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { ACCOUNT_TYPES } from '@/lib/labels';
import { useStaff } from '@/lib/staff';
import type { Conversation, Message } from '@/lib/types';
import { BRAND } from '@/lib/brand';
import { DraftOffer } from '@/components/keep-draft';
import { readDraft, registerCapture, removeDraft } from '@/lib/form-drafts';

type Row = { c: Conversation; user: { id: string; firstName: string; lastName: string; email: string; accountType: string } };
type Filter = 'open' | 'unread' | 'mine' | 'unassigned' | 'closed';

function Thread({ row, onChanged }: { row: Row; onChanged: () => void }) {
  const staff = useStaff();
  const [body, setBody] = useState('');
  const draftId = `reponse#${row.c.id}`;
  const typed = useRef(body);
  useEffect(() => {
    typed.current = body;
  }, [body]);
  const [found, setFound] = useState(() => readDraft(draftId));
  useEffect(() => registerCapture(() => [{ id: draftId, values: { body: typed.current }, base: { body: '' }, label: `Réponse à ${row.user.firstName} ${row.user.lastName}` }]), [draftId, row.user.firstName, row.user.lastName]);
  const dropFound = () => {
    removeDraft(draftId);
    setFound(null);
  };
  const end = useRef<HTMLDivElement>(null);
  const q = useQuery({ queryKey: ['admin-chat', row.c.id], refetchInterval: 10_000, queryFn: () => api<{ conversation: Conversation; messages: Message[] }>(`/api/admin/chat/${row.c.id}`) });
  const send = useAction((text: string) => api(`/api/admin/chat/${row.c.id}/messages`, { body: { body: text } }), {
    invalidate: [['admin-chat', row.c.id], ['chat-unread-staff']],
    onSuccess: (_r, text) => {
      setBody((typed) => (typed.trim() === text ? '' : typed));
      onChanged();
    },
  });
  const assign = useAction((assigneeId: string | null) => api(`/api/admin/chat/${row.c.id}/assign`, { body: { assigneeId } }), { success: 'Conversation attribuée', onSuccess: onChanged });
  const close = useAction(() => api(`/api/admin/chat/${row.c.id}/close`, { method: 'POST' }), { success: 'Conversation clôturée', onSuccess: onChanged });
  const count = q.data?.messages.length ?? 0;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [count]);
  const conv = q.data?.conversation ?? row.c;
  return (
    <Card
      title={
        <Space orientation="vertical" size={0}>
          <span>{conv.subject}</span>
          <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
            {row.user.firstName} {row.user.lastName} · {row.user.email} · {ACCOUNT_TYPES[row.user.accountType] ?? row.user.accountType}
          </Typography.Text>
        </Space>
      }
      extra={
        <Space wrap>
          {conv.leadId && <Link href={`/crm/${conv.leadId}`}>Demande liée</Link>}
          <Select size="small" style={{ width: 180 }} allowClear placeholder="Attribuer" value={conv.assigneeId ?? undefined} options={staff.options} disabled={staff.isError} onChange={(v) => assign.mutate(v ?? null)} />
          {conv.status === 'open' && (
            <Popconfirm title="Clôturer la conversation ?" okText="Clôturer" cancelText="Annuler" onConfirm={() => close.mutateAsync(undefined)}>
              <Button size="small">Clôturer</Button>
            </Popconfirm>
          )}
        </Space>
      }
      styles={{ body: { display: 'flex', flexDirection: 'column', gap: 12 } }}
    >
      <div style={{ maxHeight: '55dvh', minHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }} aria-live="polite">
        {(q.data?.messages ?? []).map((m) => (
          <div key={m.id} className="chat-bubble" style={{ alignSelf: m.fromStaff ? 'flex-end' : 'flex-start', background: m.fromStaff ? BRAND.accent : BRAND.field, color: m.fromStaff ? BRAND.white : BRAND.ink }}>
            <div style={{ fontSize: 11, opacity: 0.8, marginBottom: 2 }}>
              {m.fromStaff ? staff.name(m.authorId) : `${row.user.firstName}`} · {fmtDateTime(m.createdAt)}
            </div>
            {m.body}
          </div>
        ))}
        <div ref={end} />
      </div>
      {found && conv.status === 'open' && <DraftOffer draft={found} onTake={() => { setBody(String(found.values.body ?? '')); dropFound(); }} onDrop={dropFound} />}
      {conv.status === 'open' ? (
        <Space.Compact style={{ width: '100%' }}>
          <Input.TextArea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            autoSize={{ minRows: 2, maxRows: 6 }}
            maxLength={4000}
            placeholder="Répondre (Entrée pour envoyer, Maj+Entrée pour aller à la ligne)"
            aria-label="Réponse"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (body.trim()) send.mutate(body.trim());
              }
            }}
          />
          <Button type="primary" icon={<SendOutlined />} loading={send.isPending} disabled={!body.trim()} onClick={() => send.mutate(body.trim())} aria-label="Envoyer" style={{ height: 'auto' }} />
        </Space.Compact>
      ) : (
        <Typography.Text type="secondary">Conversation clôturée.</Typography.Text>
      )}
    </Card>
  );
}

/** Messagerie avec les utilisateurs : boîte de réception de l'équipe, attribution, réponse, clôture. */
export default function ChatInbox() {
  const [filter, setFilter] = useState<Filter>('open');
  // Conversation ouverte depuis un lien de notification (?conversation=<id>) ; l'espace n'est rendu que dans le navigateur
  const [selected, setSelected] = useState<string | null>(() => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('conversation')));
  const query =
    filter === 'closed' ? { status: 'closed' } : filter === 'unread' ? { status: 'open', unread: true } : filter === 'mine' ? { status: 'open', mine: true } : filter === 'unassigned' ? { status: 'open', unassigned: true } : { status: 'open' };
  const list = useQuery({ queryKey: ['admin-chat-list', filter], refetchInterval: 15_000, queryFn: async () => (await api<{ items: Row[] }>('/api/admin/chat', { query: { ...query, limit: 100 } })).items });
  const row = list.data?.find((r) => r.c.id === selected) ?? null;
  return (
    <PageContainer title="Messages">
      <Row gutter={16}>
        <Col xs={24} lg={9}>
          <Card styles={{ body: { padding: 0 } }} title={<Segmented size="small" value={filter} onChange={(v) => setFilter(v as Filter)} options={[{ value: 'open', label: 'Ouvertes' }, { value: 'unread', label: 'Non lues' }, { value: 'mine', label: 'Les miennes' }, { value: 'unassigned', label: 'Non attribuées' }, { value: 'closed', label: 'Clôturées' }]} />}>
            <List
              loading={list.isPending}
              dataSource={list.data ?? []}
              locale={{ emptyText: <Empty description="Aucune conversation" /> }}
              renderItem={(r) => (
                <List.Item onClick={() => setSelected(r.c.id)} style={{ cursor: 'pointer', padding: '12px 16px', background: r.c.id === selected ? BRAND.accentSoft : undefined }}>
                  <List.Item.Meta
                    title={
                      <Space>
                        <span style={{ fontWeight: r.c.staffUnread ? 700 : 500 }}>{r.c.subject}</span>
                        {r.c.staffUnread > 0 && <Badge count={r.c.staffUnread} />}
                      </Space>
                    }
                    description={
                      <>
                        {r.user.firstName} {r.user.lastName} · {fromNow(r.c.lastMessageAt)} {r.c.status === 'closed' && <Tag>Clôturée</Tag>}
                      </>
                    }
                  />
                </List.Item>
              )}
            />
          </Card>
        </Col>
        <Col xs={24} lg={15}>
          {row ? <Thread key={row.c.id} row={row} onChanged={() => void list.refetch()} /> : <Card><Empty description="Choisissez une conversation" /></Card>}
        </Col>
      </Row>
    </PageContainer>
  );
}
