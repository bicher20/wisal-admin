'use client';

import { ProForm, ProFormDigit, ProFormSelect, ProFormSwitch, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { ProTable } from '@/components/pro-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Col, Drawer, Form, Image, Input, Row, Space, Tabs, Tag, Typography, Upload } from 'antd';
import { useState } from 'react';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { api, ApiError, explain } from '@/lib/api';
import { same } from '@/lib/fields';
import { NOTHING } from '@/lib/changes';
import { useAction } from '@/lib/hooks';
import { ImageOrigin, OriginHelp, type Origin } from '@/components/image-origin';
import { History } from './shared';

type Org = { id: string; name: string; city: string | null; verificationStatus: string };
type Meta = { workCategories: Record<string, string>; workTypes: Record<string, { label: string; category: string }>; materials: Record<string, string> };
type LabProfile = {
  organization: { id: string; name: string; city: string | null; verificationStatus: string };
  profile: { description: string; workTypes: string[]; materials: string[]; citiesServed: string[]; turnaroundDays: number | null; acceptsDigital: boolean; phone: string | null; website: string | null; published: boolean; slug: string } | null;
  photos: { id: string; small: string; large: string; origine?: Origin }[];
};
const VERIF: Record<string, { label: string; color: string }> = { pending: { label: 'À vérifier', color: 'gold' }, approved: { label: 'Vérifié', color: 'success' }, rejected: { label: 'Refusé', color: 'error' } };

const labInitial = (p: LabProfile['profile']) => ({ description: p?.description ?? '', workTypes: p?.workTypes ?? [], materials: p?.materials ?? [], citiesServed: p?.citiesServed ?? [], turnaroundDays: p?.turnaroundDays ?? undefined, acceptsDigital: p?.acceptsDigital ?? true, phone: p?.phone ?? undefined, website: p?.website ?? undefined, published: p?.published ?? false });

export function LabEditor({ orgId, onChanged }: { orgId: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const { modal } = App.useApp();
  const meta = useQuery({ queryKey: ['lab-meta'], staleTime: 3600_000, queryFn: () => api<Meta>('/api/lab/meta') });
  const res = useQuery({ queryKey: ['lab-profile', orgId], queryFn: () => api<LabProfile>(`/api/lab/my-labs/${orgId}/profile`) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['lab-profile', orgId] });
    void qc.invalidateQueries({ queryKey: ['content-history', 'organization', orgId] });
    onChanged();
  };
  const edit = useAction(
    async (onto: OntoFresh) => {
      const now = await api<LabProfile>(`/api/lab/my-labs/${orgId}/profile`);
      const v = onto(labInitial(now.profile), () => qc.setQueryData(['lab-profile', orgId], now));
      // Mise en ligne : ce qu'un collègue a changé depuis l'affichage est montré avant d'être publié
      if (v?.published && !now.profile?.published && res.data && !same(labInitial(now.profile), labInitial(res.data.profile))) {
        qc.setQueryData(['lab-profile', orgId], now);
        throw new ApiError(409, 'CHANGED_SINCE', 'Rien n’a été publié : cette fiche a changé depuis son affichage. La nouvelle version est maintenant à l’écran, votre saisie est gardée : relisez, puis enregistrez.');
      }
      return v && api(`/api/lab/my-labs/${orgId}/profile`, { method: 'PUT', body: { ...v, turnaroundDays: v.turnaroundDays ?? null, phone: v.phone || null, website: v.website || null } });
    },
    { success: (r) => (r === null ? NOTHING : 'Fiche du laboratoire enregistrée'), onSuccess: refresh },
  );
  const upload = useAction(
    (file: File) => {
      const fd = new FormData();
      fd.append('photo', file);
      return api(`/api/lab/my-labs/${orgId}/photos`, { form: fd });
    },
    { success: 'Photo ajoutée', onSuccess: refresh },
  );
  const del = useAction((id: string) => api(`/api/lab/my-labs/${orgId}/photos/${id}`, { method: 'DELETE' }), { success: 'Photo supprimée', onSuccess: refresh });
  const [form] = Form.useForm();
  const kept = useKeptForm(form, orgId, res.data && labInitial(res.data.profile));
  if (res.isPending) return <Typography.Text>Chargement…</Typography.Text>;
  // Relecture en échec après un premier chargement : la fiche et la saisie restent
  if (res.isError && !res.data) return <Alert type="error" title={explain(res.error)} />;
  const p = res.data.profile;
  const m = meta.data;
  const workOptions = m
    ? Object.entries(m.workCategories).map(([cat, label]) => ({ label, options: Object.entries(m.workTypes).filter(([, w]) => w.category === cat).map(([value, w]) => ({ value, label: w.label })) }))
    : [];
  return (
    <Tabs
      items={[
        {
          key: 'fiche',
          label: 'Fiche',
          children: (
            <>
            {kept.notice({ workTypes: Object.fromEntries(Object.entries(m?.workTypes ?? {}).map(([k, w]) => [k, w.label])), materials: m?.materials })}
            <ProForm
              form={form}
              initialValues={labInitial(p)}
              submitter={{ searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false }}
              onFinish={() => kept.save(edit.mutateAsync(kept.edit()))}
            >
              <ProFormSwitch name="published" label="Fiche publiée dans l’annuaire" tooltip="Présentation de 30 caractères et un type de travail au moins pour publier." />
              <ProFormTextArea name="description" label="Présentation" fieldProps={{ rows: 5, maxLength: 4000, showCount: true }} />
              <ProFormSelect name="workTypes" label="Travaux réalisés" mode="multiple" options={workOptions} />
              <ProFormSelect name="materials" label="Matériaux" mode="multiple" options={Object.entries(m?.materials ?? {}).map(([value, label]) => ({ value, label }))} />
              <ProFormSelect name="citiesServed" label="Villes desservies" mode="tags" fieldProps={{ open: false, tokenSeparators: [','] }} />
              <Row gutter={12}>
                <Col xs={24} md={8}>
                  <ProFormDigit name="turnaroundDays" label="Délai habituel (jours)" min={1} max={60} fieldProps={{ precision: 0 }} />
                </Col>
                <Col xs={24} md={8}>
                  <ProFormText name="phone" label="Téléphone" />
                </Col>
                <Col xs={24} md={8}>
                  <ProFormSwitch name="acceptsDigital" label="Empreintes numériques acceptées" />
                </Col>
              </Row>
              <ProFormText name="website" label="Site web" rules={[{ type: 'url', message: 'Adresse http(s) attendue.' }]} />
            </ProForm>
            </>
          ),
        },
        {
          key: 'photos',
          label: `Photos (${res.data.photos.length})`,
          children: (
            <Space orientation="vertical" style={{ width: '100%' }}>
              <Upload
                accept="image/jpeg,image/png,image/webp"
                showUploadList={false}
                customRequest={({ file, onSuccess, onError }) => void upload.mutateAsync(file as File).then(() => onSuccess?.({}), (e: Error) => onError?.(e))}
              >
                <Button loading={upload.isPending}>Ajouter une photo</Button>
              </Upload>
              <OriginHelp />
              <Row gutter={[8, 8]}>
                {res.data.photos.map((ph) => (
                  <Col key={ph.id} xs={12} md={8}>
                    <Image src={ph.small} alt="Photo du laboratoire" style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 8 }} preview={{ src: ph.large }} />
                    <ImageOrigin type="organization" image={ph} label="photo du laboratoire" onChange={refresh} />
                    <Button size="small" danger style={{ marginTop: 4 }} onClick={() => modal.confirm({ title: 'Supprimer cette photo ?', okText: 'Supprimer', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => del.mutateAsync(ph.id) })}>
                      Supprimer
                    </Button>
                  </Col>
                ))}
              </Row>
            </Space>
          ),
        },
        { key: 'historique', label: 'Historique', children: <History targetType="organization" targetId={orgId} /> },
      ]}
    />
  );
}

/** Fiches des laboratoires de l'annuaire, modifiables par l'équipe (présentation, travaux, photos, publication). */
export function LabProfiles() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Org | null>(null);
  return (
    <>
      <ProTable<Org>
        rowKey="id"
        search={false}
        headerTitle="Fiches des laboratoires"
        options={{ reload: true, density: false, setting: false }}
        params={{ q }}
        toolBarRender={() => [<Input.Search key="q" allowClear placeholder="Nom du laboratoire" style={{ width: 240 }} onSearch={(v) => setQ(v.trim())} />]}
        request={async () => ({ data: (await api<{ items: Org[] }>('/api/admin/content/organizations', { query: { type: 'lab', q: q || undefined, limit: 100 } })).items, success: true })}
        pagination={{ pageSize: 20 }}
        onRow={(o) => ({ onClick: () => setOpen(o), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Laboratoire', dataIndex: 'name', render: (_, o) => <a>{o.name}</a> },
          { title: 'Ville', dataIndex: 'city', width: 160 },
          { title: 'Vérification', dataIndex: 'verificationStatus', width: 140, render: (_, o) => <Tag color={VERIF[o.verificationStatus]?.color}>{VERIF[o.verificationStatus]?.label ?? o.verificationStatus}</Tag> },
        ]}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} size={720} title={open?.name} destroyOnHidden>
        {open && <LabEditor orgId={open.id} onChanged={() => undefined} />}
      </Drawer>
    </>
  );
}
