'use client';

import { DeleteOutlined, SwapOutlined, UploadOutlined } from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Descriptions, Drawer, Empty, Form, Input, List, Modal, Pagination, Popconfirm, Space, Spin, Switch, Tabs, Tag, Typography, Upload } from 'antd';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ACCEPT, fmtBytes, KindFilter, MediaThumb, uploadToLibrary, useMediaList, type MediaItem, type MediaKind } from '@/components/cms/media-library';
import { StudioVisuel } from '@/components/cms/studio-visuel';
import { publicPath } from '@/components/cms/types';
import { QueryState } from '@/components/query-state';
import { api, errorMessage } from '@/lib/api';
import { env } from '@/lib/env';
import { fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { BRAND } from '@/lib/brand';

type Lieu = 'en_ligne' | 'brouillon' | 'version';
/** `lieux` et `publicites` : absents d'une API plus ancienne, qui ne regardait que les pages et les réglages. */
type Usages = { pages: { id: string; type: string; slug: string; locale: string; title: string; status: string; lieux?: Lieu[] }[]; settings: string[]; publicites?: { id: string; title: string }[]; count: number };
type Detail = Omit<MediaItem, 'usages'> & { usages: Usages };
const LIEUX: Record<Lieu, { label: string; color: string; title: string }> = {
  en_ligne: { label: 'Page', color: 'success', title: 'Contenu actuel de la page' },
  brouillon: { label: 'Brouillon', color: 'warning', title: 'Brouillon enregistré, pas encore publié' },
  version: { label: 'Ancienne version', color: 'default', title: 'Version de l’historique, encore restaurable' },
};

/**
 * Médiathèque : toutes les images et vidéos du site. Un média se règle une fois (texte alternatif, point focal) et
 * se réutilise partout ; « Remplacer » change le fichier sur toutes les pages qui l'utilisent ; un média utilisé ne
 * peut pas être supprimé ; « Ménage » retire les fichiers envoyés mais jamais utilisés. L'onglet « Studio visuel »
 * génère des illustrations par IA, publiées dans la médiathèque seulement après validation humaine.
 */
export default function Mediatheque() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [kind, setKind] = useState<MediaKind | 'all'>('all');
  const [q, setQ] = useState('');
  const [unused, setUnused] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [cleanup, setCleanup] = useState<{ count: number; bytes: number } | null>(null);
  const [tab, setTab] = useState<'bibliotheque' | 'studio'>('bibliotheque');
  const list = useMediaList({ q, kind: kind === 'all' ? undefined : kind, unused: unused || undefined, page, perPage: 36 });
  const runCleanup = useAction((dryRun: boolean) => api<{ count: number; bytes: number }>('/api/admin/mediatheque/cleanup', { body: { dryRun } }), {
    invalidate: [['mediatheque']],
    onSuccess: (r, dryRun) => (dryRun ? setCleanup(r) : (setCleanup(null), void message.success(`${r.count} fichier(s) supprimé(s), ${fmtBytes(r.bytes)} libérés`))),
  });
  const bibliotheque = (
    <Card>
      <Space orientation="vertical" style={{ width: '100%' }} size="middle">
        <Space wrap>
          <KindFilter value={kind} onChange={(v) => { setKind(v); setPage(1); }} />
          <Input.Search allowClear placeholder="Chercher par titre ou texte alternatif" onSearch={(v) => { setQ(v); setPage(1); }} style={{ width: 340 }} />
          <Space>
            <Switch checked={unused} onChange={(v) => { setUnused(v); setPage(1); }} aria-label="Non utilisés seulement" />
            <span>Non utilisés seulement</span>
          </Space>
        </Space>
        <Typography.Text type="secondary">Images : JPEG, PNG, WebP, AVIF (converties en WebP, 2 tailles). Vidéos : 30 secondes et 20 Mo au plus après compression, son conservé (jamais lancé sans clic sur le site), avec une affiche ; sous-titres WebVTT facultatifs.</Typography.Text>
        <QueryState isPending={list.isPending} error={list.error}>
          {list.data?.items.length ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
              {list.data.items.map((m) => (
                <Card key={m.id} size="small" hoverable onClick={() => setOpen(m.id)} styles={{ body: { padding: 8 } }}>
                  <MediaThumb m={m} size={0} />
                  <Typography.Text ellipsis style={{ display: 'block', marginTop: 6 }}>{m.title || 'Sans titre'}</Typography.Text>
                  <Space size={4} wrap>
                    {m.usages ? <Tag color="processing">{m.usages} utilisation{m.usages > 1 ? 's' : ''}</Tag> : <Tag>Non utilisé</Tag>}
                    {!m.alt && m.kind === 'image' && <Tag color="warning">Texte alternatif manquant</Tag>}
                  </Space>
                </Card>
              ))}
            </div>
          ) : (
            <Empty description="Aucun média ne correspond." />
          )}
        </QueryState>
        {(list.data?.total ?? 0) > 36 && <Pagination current={page} pageSize={36} total={list.data?.total} onChange={setPage} showSizeChanger={false} />}
      </Space>
    </Card>
  );
  return (
    <PageContainer
      title="Médiathèque"
      content="Images et vidéos du site. Le texte alternatif (lu par les lecteurs d’écran et Google) et le point focal (partie toujours visible quand l’image est recadrée) se règlent ici et suivent partout."
      extra={tab === 'studio' ? [] : [
        <Button key="clean" onClick={() => runCleanup.mutate(true)} loading={runCleanup.isPending}>
          Ménage des fichiers inutilisés
        </Button>,
        <Upload
          key="up"
          accept={`${ACCEPT.image},${ACCEPT.video}`}
          showUploadList={false}
          beforeUpload={async (file) => {
            setUploading(true);
            try {
              const m = await uploadToLibrary(file, { title: file.name.replace(/\.[^.]+$/, '') });
              void qc.invalidateQueries({ queryKey: ['mediatheque'] });
              void message.success(m.kind === 'video' ? 'Vidéo compressée et ajoutée' : 'Image ajoutée : complétez son texte alternatif');
              setOpen(m.id);
            } catch (e) {
              void message.error(errorMessage(e));
            } finally {
              setUploading(false);
            }
            return false;
          }}
        >
          <Button type="primary" icon={<UploadOutlined />} loading={uploading}>
            Envoyer une image ou une vidéo
          </Button>
        </Upload>,
      ]}
    >
      <Tabs
        activeKey={tab}
        onChange={(k) => setTab(k as 'bibliotheque' | 'studio')}
        items={[
          { key: 'bibliotheque', label: 'Bibliothèque', children: bibliotheque },
          { key: 'studio', label: 'Studio visuel', children: <StudioVisuel /> },
        ]}
      />
      {open && <MediaDrawer id={open} onClose={() => setOpen(null)} />}
      <Modal
        open={Boolean(cleanup)}
        title="Ménage des fichiers inutilisés"
        onCancel={() => setCleanup(null)}
        okText="Supprimer"
        cancelText="Annuler"
        okButtonProps={{ danger: true, disabled: !cleanup?.count, loading: runCleanup.isPending }}
        onOk={() => runCleanup.mutate(false)}
      >
        {cleanup?.count ? (
          <Typography.Paragraph>
            {cleanup.count} fichier(s) envoyé(s) il y a plus de 24 heures et utilisé(s) nulle part ({fmtBytes(cleanup.bytes)}). La suppression est définitive.
          </Typography.Paragraph>
        ) : (
          <Typography.Paragraph>Aucun fichier inutilisé depuis plus de 24 heures.</Typography.Paragraph>
        )}
      </Modal>
    </PageContainer>
  );
}

/** Point focal : clic sur l'image (le repère montre la partie qui restera visible quand l'image est recadrée). */
function FocalPicker({ m, value, onChange }: { m: Pick<MediaItem, 'large' | 'poster'>; value: { x: number; y: number }; onChange: (v: { x: number; y: number }) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const src = m.large ?? m.poster;
  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      aria-label="Choisir le point focal"
      onClick={(e) => {
        const r = ref.current!.getBoundingClientRect();
        onChange({ x: Math.round(((e.clientX - r.left) / r.width) * 100), y: Math.round(((e.clientY - r.top) / r.height) * 100) });
      }}
      onKeyDown={(e) => {
        const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
        if (!step) return;
        e.preventDefault();
        onChange({ x: Math.min(100, Math.max(0, value.x + step[0]!)), y: Math.min(100, Math.max(0, value.y + step[1]!)) });
      }}
      style={{ position: 'relative', cursor: 'crosshair', borderRadius: 8, overflow: 'hidden', lineHeight: 0 }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- aperçu servi par le stockage des médias */}
      {src && <img src={src} alt="" style={{ width: '100%', height: 'auto' }} />}
      <span style={{ position: 'absolute', left: `${value.x}%`, top: `${value.y}%`, width: 28, height: 28, marginLeft: -14, marginTop: -14, borderRadius: '50%', border: '3px solid #fff', boxShadow: `0 0 0 2px ${BRAND.accent}` }} />
    </div>
  );
}

/**
 * Sous-titres WebVTT d'une vidéo (voix off des vidéos de marque) : affichés par le lecteur du site (piste « Français »,
 * activée par défaut). Un nouvel envoi remplace le fichier sur toutes les pages qui utilisent la vidéo.
 */
function CaptionsField({ id, m, usages, onDone }: { id: string; m: Pick<MediaItem, 'captions'>; usages: number; onDone: () => void }) {
  const { message } = App.useApp();
  const [sending, setSending] = useState(false);
  const remove = useAction(() => api(`/api/admin/mediatheque/${id}/captions`, { method: 'DELETE' }), { success: 'Sous-titres retirés', onSuccess: onDone });
  return (
    <div>
      <Typography.Text strong>Sous-titres</Typography.Text>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
        Fichier WebVTT (.vtt, UTF-8, 100 Ko au plus) qui reprend la voix off : utile sans le son et pour les personnes sourdes ou malentendantes.
      </Typography.Paragraph>
      <Space wrap>
        {m.captions ? (
          <Tag color="success">
            <a href={m.captions} target="_blank" rel="noreferrer">Sous-titres en place</a>
          </Tag>
        ) : (
          <Tag>Aucun sous-titre</Tag>
        )}
        <Upload
          accept=".vtt,text/vtt"
          showUploadList={false}
          beforeUpload={async (file) => {
            setSending(true);
            try {
              const fd = new FormData();
              fd.append('file', file);
              await api(`/api/admin/mediatheque/${id}/captions`, { method: 'PUT', form: fd });
              onDone();
              void message.success(usages ? `Sous-titres enregistrés dans ${usages} endroit(s)` : 'Sous-titres enregistrés');
            } catch (e) {
              void message.error(errorMessage(e));
            } finally {
              setSending(false);
            }
            return false;
          }}
        >
          <Button icon={<UploadOutlined />} loading={sending}>
            {m.captions ? 'Remplacer les sous-titres' : 'Ajouter des sous-titres'}
          </Button>
        </Upload>
        {m.captions && (
          <Popconfirm title="Retirer les sous-titres de cette vidéo ?" okText="Retirer" cancelText="Annuler" onConfirm={() => remove.mutateAsync()}>
            <Button danger loading={remove.isPending}>Retirer</Button>
          </Popconfirm>
        )}
      </Space>
    </div>
  );
}

function MediaDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm<{ title: string; alt: string }>();
  const [focalEdit, setFocal] = useState<{ x: number; y: number } | null>(null);
  const [replacing, setReplacing] = useState(false);
  const q = useQuery({ queryKey: ['mediatheque-item', id], queryFn: () => api<Detail>(`/api/admin/mediatheque/${id}`) });
  const m = q.data;
  // Point focal : valeur enregistrée tant que l'éditeur n'a pas cliqué sur l'image
  const focal = focalEdit ?? { x: m?.focalX ?? 50, y: m?.focalY ?? 50 };
  useEffect(() => {
    if (m) form.setFieldsValue({ title: m.title, alt: m.alt });
  }, [m, form]);
  const inv = [['mediatheque'], ['mediatheque-item', id], ['mediatheque-key']];
  const save = useAction((v: { title: string; alt: string }) => api(`/api/admin/mediatheque/${id}`, { method: 'PATCH', body: { title: v.title.trim(), alt: v.alt.trim(), focalX: focal.x, focalY: focal.y } }), { success: 'Enregistré : pages mises à jour', invalidate: inv });
  const remove = useAction(() => api(`/api/admin/mediatheque/${id}`, { method: 'DELETE' }), { success: 'Média supprimé', invalidate: [['mediatheque']], onSuccess: onClose });
  return (
    <Drawer
      open
      size={640}
      onClose={onClose}
      title={m?.title || 'Média'}
      footer={
        <Space style={{ justifyContent: 'space-between', width: '100%' }}>
          <Popconfirm title="Supprimer définitivement ce fichier ?" okText="Supprimer" cancelText="Annuler" disabled={Boolean(m?.usages.count)} onConfirm={() => remove.mutateAsync()}>
            <Button danger icon={<DeleteOutlined />} disabled={Boolean(m?.usages.count)} title={m?.usages.count ? 'Utilisé : retirez-le des endroits indiqués, ou remplacez-le' : undefined}>
              Supprimer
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
        {m && (
          <Spin spinning={replacing} tip={m.kind === 'video' ? 'Compression de la vidéo…' : 'Envoi…'}>
            <Space orientation="vertical" style={{ width: '100%' }} size="middle">
              {m.kind === 'video' ? (
                <>
                  <video src={m.video} poster={m.poster} controls muted style={{ width: '100%', borderRadius: 8 }} />
                  <CaptionsField id={id} m={m} usages={m.usages.count} onDone={() => inv.forEach((k) => void qc.invalidateQueries({ queryKey: k }))} />
                </>
              ) : null}
              <div>
                <Typography.Text strong>Point focal</Typography.Text>
                <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
                  Cliquez sur la partie à garder visible (visage, fauteuil…) quand l’image est recadrée sur mobile ou dans une vignette.
                </Typography.Paragraph>
                <FocalPicker m={m} value={focal} onChange={setFocal} />
                <Space style={{ marginTop: 8 }}>
                  {['4 / 3', '1 / 1', '16 / 9'].map((ratio) => (
                    <div key={ratio} style={{ width: 96, aspectRatio: ratio, borderRadius: 6, overflow: 'hidden', background: '#f1f5f9' }}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- aperçu des recadrages */}
                      <img src={m.small ?? m.poster} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${focal.x}% ${focal.y}%` }} />
                    </div>
                  ))}
                </Space>
              </div>
              <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)}>
                <Form.Item name="title" label="Titre (pour retrouver le fichier)" rules={[{ max: 120 }]}>
                  <Input maxLength={120} />
                </Form.Item>
                <Form.Item
                  name="alt"
                  label="Texte alternatif"
                  extra="Décrivez ce que montre l’image en une phrase (lecteurs d’écran, Google). Laissez vide seulement pour une image purement décorative."
                  rules={[{ max: 200 }]}
                >
                  <Input.TextArea rows={2} maxLength={200} showCount />
                </Form.Item>
              </Form>
              <Upload
                accept={ACCEPT[m.kind]}
                showUploadList={false}
                beforeUpload={async (file) => {
                  setReplacing(true);
                  try {
                    const fd = new FormData();
                    fd.append('file', file);
                    await api(`/api/admin/mediatheque/${id}/replace`, { form: fd });
                    inv.forEach((k) => void qc.invalidateQueries({ queryKey: k }));
                    void message.success(`Fichier remplacé dans ${m.usages.count} endroit(s)`);
                  } catch (e) {
                    void message.error(errorMessage(e));
                  } finally {
                    setReplacing(false);
                  }
                  return false;
                }}
              >
                <Button icon={<SwapOutlined />}>Remplacer le fichier partout</Button>
              </Upload>
              <Descriptions size="small" column={1} bordered>
                <Descriptions.Item label="Type">{m.kind === 'video' ? `Vidéo · ${m.durationS ?? '?'} s` : 'Image'}</Descriptions.Item>
                <Descriptions.Item label="Dimensions">{m.width && m.height ? `${m.width} × ${m.height} px` : '—'}</Descriptions.Item>
                <Descriptions.Item label="Poids">{m.bytes ? fmtBytes(m.bytes) : '—'}</Descriptions.Item>
                <Descriptions.Item label="Envoyé le">{fmtDateTime(m.createdAt)}</Descriptions.Item>
                {m.origine === 'ia' && <Descriptions.Item label="Origine"><Tag color="purple">IA</Tag> Illustration générée dans le Studio visuel</Descriptions.Item>}
                <Descriptions.Item label="Version">{m.version}</Descriptions.Item>
              </Descriptions>
              <div>
                <Typography.Text strong>Utilisé dans</Typography.Text>
                {m.usages.count ? (
                  <List
                    size="small"
                    dataSource={m.usages.pages}
                    locale={{ emptyText: 'Aucune page' }}
                    renderItem={(p) => (
                      <List.Item actions={p.status === 'published' ? [<a key="v" href={`${env.NEXT_PUBLIC_SITE_URL}${publicPath(p)}`} target="_blank" rel="noreferrer">Voir</a>] : []}>
                        <Space wrap size={4}>
                          <Link href={`/cms/pages/${p.id}`}>{p.title}</Link>
                          {(p.lieux ?? []).map((x) => <Tag key={x} color={LIEUX[x]?.color} title={LIEUX[x]?.title}>{LIEUX[x]?.label ?? x}</Tag>)}
                        </Space>
                      </List.Item>
                    )}
                    footer={
                      m.usages.settings.length || m.usages.publicites?.length ? (
                        <Space orientation="vertical" size={4}>
                          {m.usages.publicites?.length ? <Typography.Text>Publicités : {m.usages.publicites.map((a) => a.title).join(', ')} · <Link href="/publicites">Ouvrir</Link></Typography.Text> : null}
                          {m.usages.settings.length ? <Typography.Text type="secondary">Réglages : {m.usages.settings.join(', ')}</Typography.Text> : null}
                        </Space>
                      ) : undefined
                    }
                  />
                ) : (
                  <Alert type="info" showIcon title="Utilisé nulle part : vous pouvez le supprimer." style={{ marginTop: 8 }} />
                )}
              </div>
            </Space>
          </Spin>
        )}
      </QueryState>
    </Drawer>
  );
}
