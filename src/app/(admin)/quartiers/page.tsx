'use client';

import type { ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, AutoComplete, Button, Col, Drawer, Form, Input, Row, Space, Tag, Typography, Upload } from 'antd';
import { Select } from '@/components/select';
import { useMemo, useRef, useState } from 'react';
import { AreaPreview } from '@/components/rubrics/area-preview';
import { api, errorMessage } from '@/lib/api';
import { fmtDateTime, fmtNumber } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { parseArea, vertexCount, type AreaGeometry } from '@/lib/rubrics';

type Hood = { id: string; city: string; slug: string; nameFr: string; nameAr: string | null; source: 'osm' | 'manuel' | 'import'; updatedAt: string; listingsCount: number; geometry: AreaGeometry };
type HoodDetail = Omit<Hood, 'listingsCount'> & { areaKm2: number };
type F = { city: string; nameFr: string; nameAr?: string; slug?: string; source: Hood['source'] };

const SOURCES: Record<Hood['source'], string> = { osm: 'OpenStreetMap', manuel: 'Tracé manuel', import: 'Import' };
const MAX_VERTICES = 20_000;

function Editor({ id, city, cities, others, onDone }: { id: string | null; city?: string; cities: string[]; others: Hood[]; onDone: () => void }) {
  const { modal } = App.useApp();
  const [form] = Form.useForm<F>();
  const detail = useQuery({ queryKey: ['hood', id], enabled: !!id, queryFn: () => api<HoodDetail>(`/api/admin/geo/neighborhoods/${id}`) });
  const [text, setText] = useState<string | null>(null);
  const parsed = useMemo(() => (text === null ? null : text.trim() ? parseArea(text) : { error: 'Collez ou importez un contour GeoJSON.' }), [text]);
  const geometry = parsed && 'geometry' in parsed ? parsed.geometry : (detail.data?.geometry ?? null);
  const save = useAction(
    (v: F) => {
      const geo = parsed && 'geometry' in parsed ? { geometry: parsed.geometry } : {};
      const body = { city: v.city, nameFr: v.nameFr, source: v.source, ...(v.slug ? { slug: v.slug } : {}), ...geo };
      return id ? api(`/api/admin/geo/neighborhoods/${id}`, { method: 'PATCH', body: { ...body, nameAr: v.nameAr?.trim() || null } }) : api('/api/admin/geo/neighborhoods', { body: { ...body, ...(v.nameAr?.trim() ? { nameAr: v.nameAr.trim() } : {}) } });
    },
    { success: id ? 'Quartier enregistré' : 'Quartier créé — annonces réaffectées', onSuccess: onDone },
  );
  const del = useAction(() => api(`/api/admin/geo/neighborhoods/${id}`, { method: 'DELETE' }), { success: 'Quartier supprimé', onSuccess: onDone });
  const d = detail.data;
  if (id && !d) return detail.error ? <Alert type="error" showIcon title="Chargement impossible" description={errorMessage(detail.error)} /> : null;
  return (
    <Row gutter={24}>
      <Col xs={24} lg={11}>
        <Form<F>
          form={form}
          layout="vertical"
          initialValues={d ? { city: d.city, nameFr: d.nameFr, nameAr: d.nameAr ?? undefined, slug: d.slug, source: d.source } : { city, source: 'manuel' }}
          onFinish={(v) => save.mutate(v)}
        >
          <Form.Item name="city" label="Ville" rules={[{ required: true, min: 2, max: 80 }]}>
            <AutoComplete options={cities.map((c) => ({ value: c }))} filterOption={(i, o) => !!o?.value.toLowerCase().includes(i.toLowerCase())} />
          </Form.Item>
          <Form.Item name="nameFr" label="Nom (français)" rules={[{ required: true, min: 2, max: 120 }]}>
            <Input />
          </Form.Item>
          <Form.Item name="nameAr" label="Nom (arabe)" rules={[{ min: 2, max: 120 }]}>
            <Input dir="rtl" lang="ar" />
          </Form.Item>
          <Form.Item name="slug" label="Adresse (slug)" tooltip="Vide : générée depuis le nom." rules={[{ pattern: /^[a-z0-9-]{2,80}$/, message: 'Minuscules, chiffres et tirets.' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="source" label="Source du contour">
            <Select options={Object.entries(SOURCES).map(([value, label]) => ({ value, label }))} />
          </Form.Item>
          <Form.Item label={id ? 'Nouveau contour GeoJSON (facultatif)' : 'Contour GeoJSON'} required={!id} validateStatus={parsed && 'error' in parsed ? 'error' : undefined} help={parsed && 'error' in parsed ? parsed.error : 'Polygon, MultiPolygon, Feature ou FeatureCollection d’un seul quartier ; coordonnées [longitude, latitude] (WGS 84).'}>
            <Input.TextArea rows={7} value={text ?? ''} onChange={(e) => setText(e.target.value)} placeholder='{"type":"Polygon","coordinates":[[[-7.63,33.58],…]]}' style={{ fontFamily: 'monospace', fontSize: 12 }} />
          </Form.Item>
          <Upload
            accept=".geojson,.json,application/geo+json,application/json"
            showUploadList={false}
            beforeUpload={(f) => {
              if (f.size > 5 * 1024 * 1024) return false;
              void f.text().then(setText);
              return false;
            }}
          >
            <Button>Importer un fichier .geojson</Button>
          </Upload>
          <Space style={{ marginTop: 24 }}>
            <Button type="primary" htmlType="submit" loading={save.isPending} disabled={(!id && !(parsed && 'geometry' in parsed)) || (!!parsed && 'error' in parsed)}>
              Enregistrer
            </Button>
            {id && (
              <Button danger onClick={() => modal.confirm({ title: `Supprimer « ${d?.nameFr} » ?`, content: 'Les annonces de ce quartier seront réaffectées au quartier voisin qui les contient, s’il existe.', okText: 'Supprimer', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => del.mutateAsync() })}>
                Supprimer
              </Button>
            )}
          </Space>
        </Form>
      </Col>
      <Col xs={24} lg={13}>
        <Typography.Title level={5}>Aperçu</Typography.Title>
        <AreaPreview highlight={geometry} others={others.filter((o) => o.id !== id).map((o) => ({ id: o.id, name: o.nameFr, geometry: o.geometry }))} />
        <Space wrap style={{ marginTop: 8 }}>
          {geometry && <Tag>{fmtNumber(vertexCount(geometry))} points</Tag>}
          {geometry && vertexCount(geometry) > MAX_VERTICES && <Tag color="error">Trop de points (20 000 au plus)</Tag>}
          {d && !text && <Tag>{d.areaKm2.toFixed(2)} km²</Tag>}
          {d && <Typography.Text type="secondary">Modifié le {fmtDateTime(d.updatedAt)}</Typography.Text>}
        </Space>
        <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
          En gris : les autres quartiers de la ville, pour repérer un chevauchement. Le contrôle exact (validité, superposition) est fait par PostGIS à l’enregistrement.
        </Typography.Paragraph>
      </Col>
    </Row>
  );
}

/** Quartiers (PostGIS) : contours par ville, aperçu, réaffectation des annonces. */
export default function Neighborhoods() {
  const { modal } = App.useApp();
  const ref = useRef<ActionType>(null);
  const [city, setCity] = useState<string | undefined>();
  const [items, setItems] = useState<Hood[]>([]);
  const [editing, setEditing] = useState<{ id: string | null } | null>(null);
  const all = useQuery({ queryKey: ['hood-cities'], queryFn: async () => (await api<{ items: { city: string }[] }>('/api/geo/neighborhoods')).items });
  const cities = useMemo(() => [...new Set((all.data ?? []).map((h) => h.city))].sort((a, b) => a.localeCompare(b, 'fr')), [all.data]);
  const reassign = useAction(() => api<{ updated: number }>('/api/admin/geo/neighborhoods/reassign', { body: {} }), { success: (r) => `${fmtNumber(r.updated)} annonce(s) réaffectée(s)` });
  const done = () => {
    setEditing(null);
    ref.current?.reload();
    void all.refetch();
  };
  return (
    <PageContainer title="Quartiers">
      <ProTable<Hood>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        params={{ city }}
        headerTitle={city ? <Space>Quartiers de {city}<Tag>{items.length}</Tag></Space> : 'Choisissez une ville'}
        toolBarRender={() => [
          <Select key="c" showSearch allowClear placeholder="Ville" style={{ width: 200 }} value={city} onChange={setCity} loading={all.isPending} options={cities.map((c) => ({ value: c, label: c }))} />,
          <Button key="r" loading={reassign.isPending} onClick={() => modal.confirm({ title: 'Recalculer l’affectation de toutes les annonces ?', content: 'Opération lancée aussi chaque nuit. Utile après un import de contours.', okText: 'Recalculer', cancelText: 'Annuler', onOk: () => reassign.mutateAsync() })}>
            Réaffecter les annonces
          </Button>,
          <Button key="n" type="primary" onClick={() => setEditing({ id: null })}>
            Nouveau quartier
          </Button>,
        ]}
        request={async () => {
          if (!city) {
            setItems([]);
            return { data: [], success: true };
          }
          const r = (await api<{ items: Hood[] }>('/api/admin/geo/neighborhoods', { query: { city } })).items;
          setItems(r);
          return { data: r, success: true };
        }}
        tableRender={(_, dom) => (
          <Row gutter={16}>
            <Col xs={24} xl={14}>{dom}</Col>
            <Col xs={24} xl={10}>
              {city && items.length > 0 ? <AreaPreview others={items.map((h) => ({ id: h.id, name: h.nameFr, geometry: h.geometry }))} label={`Quartiers de ${city}`} /> : <Alert type="info" showIcon title="Sélectionnez une ville pour voir ses quartiers sur l’aperçu." />}
            </Col>
          </Row>
        )}
        pagination={{ pageSize: 50, showSizeChanger: false }}
        onRow={(h) => ({ onClick: () => setEditing({ id: h.id }), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Quartier', dataIndex: 'nameFr', render: (_, h) => <a>{h.nameFr}</a> },
          { title: 'Arabe', dataIndex: 'nameAr', render: (_, h) => <span dir="rtl" lang="ar">{h.nameAr ?? '—'}</span> },
          { title: 'Annonces', dataIndex: 'listingsCount', width: 100 },
          { title: 'Source', dataIndex: 'source', width: 130, render: (_, h) => SOURCES[h.source] ?? h.source },
        ]}
      />
      <Drawer open={!!editing} onClose={() => setEditing(null)} size={1000} title={editing?.id ? 'Modifier le quartier' : 'Nouveau quartier'} destroyOnHidden>
        {editing && <Editor id={editing.id} city={city} cities={cities} others={items} onDone={done} />}
      </Drawer>
    </PageContainer>
  );
}
