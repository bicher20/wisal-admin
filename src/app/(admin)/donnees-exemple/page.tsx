'use client';

import { PageContainer } from '@/components/page-container';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Descriptions, Input, Modal, Space, Typography } from 'antd';
import { useState } from 'react';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';

type Counts = {
  users: number;
  organizations: number;
  listings: Record<string, number>;
  equipProducts: number;
  academyCourses: number;
  campusEvents: number;
  cmsPages: number;
  labProfiles: number;
  proProfiles: number;
  inspirations: number;
  supplyProducts: number;
  supplyCategories: number;
  supplyPromoCodes: number;
  leads: number;
  promotions: number;
};
const CONFIRM = 'SUPPRIMER LES EXEMPLES';
const RUBRICS: Record<string, string> = { immo: 'Annonces Immobilier', transfer: 'Annonces Cession', career: 'Offres Emploi et stages' };

/**
 * Données d'exemple (démo client) : décompte et suppression définitive en un clic (super-admin).
 * L'API ne supprime que les données marquées « Exemple » et les comptes @exemple.wisal.ma ; l'action est journalisée.
 */
export default function DonneesExemple() {
  const q = useQuery({ queryKey: ['demo-data'], queryFn: () => api<{ counts: Counts; total: number }>('/api/admin/demo-data') });
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const purge = useAction(() => api<{ total: number; files: number }>('/api/admin/demo-data/purge', { method: 'POST', body: { confirm: CONFIRM } }), {
    success: (r) => `${r.total} donnée(s) d’exemple supprimée(s), ${r.files} fichier(s) retiré(s).`,
    invalidate: [['demo-data']],
    onSuccess: () => {
      setOpen(false);
      setTyped('');
    },
  });
  const c = q.data?.counts;
  return (
    <PageContainer title="Données d’exemple" content="Annonces, produits, formations et comptes chargés pour la démonstration (badge « Exemple » sur le site et dans l’admin).">
      <QueryState isPending={q.isPending} error={q.error}>
        {c && (
          <Card>
            {q.data!.total === 0 ? (
              <Alert type="success" showIcon title="Aucune donnée d’exemple en base." />
            ) : (
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <Descriptions bordered size="small" column={{ xs: 1, md: 2 }}>
                  {Object.entries(RUBRICS).map(([k, label]) => (
                    <Descriptions.Item key={k} label={label}>
                      {c.listings[k] ?? 0}
                    </Descriptions.Item>
                  ))}
                  <Descriptions.Item label="Produits Équipement">{c.equipProducts}</Descriptions.Item>
                  <Descriptions.Item label="Produits Fournitures">{c.supplyProducts}</Descriptions.Item>
                  <Descriptions.Item label="Formations">{c.academyCourses}</Descriptions.Item>
                  <Descriptions.Item label="Événements Campus">{c.campusEvents}</Descriptions.Item>
                  <Descriptions.Item label="Articles et guides">{c.cmsPages}</Descriptions.Item>
                  <Descriptions.Item label="Laboratoires">{c.labProfiles}</Descriptions.Item>
                  <Descriptions.Item label="Professionnels Aménagement">{c.proProfiles}</Descriptions.Item>
                  <Descriptions.Item label="Inspirations">{c.inspirations}</Descriptions.Item>
                  <Descriptions.Item label="Demandes (CRM)">{c.leads}</Descriptions.Item>
                  <Descriptions.Item label="Mises en avant">{c.promotions}</Descriptions.Item>
                  <Descriptions.Item label="Comptes">{c.users}</Descriptions.Item>
                  <Descriptions.Item label="Structures">{c.organizations}</Descriptions.Item>
                </Descriptions>
                <Alert type="warning" showIcon title="Suppression définitive" description="Toutes les données d’exemple, leurs photos et les comptes @exemple.wisal.ma sont supprimés. Les vraies données ne sont pas touchées. L’action est inscrite au journal d’audit." />
                <Button danger type="primary" onClick={() => setOpen(true)}>
                  Supprimer les exemples
                </Button>
              </Space>
            )}
          </Card>
        )}
      </QueryState>
      <Modal
        title="Supprimer toutes les données d’exemple ?"
        open={open}
        okText="Supprimer"
        cancelText="Annuler"
        okButtonProps={{ danger: true, disabled: typed !== CONFIRM, loading: purge.isPending }}
        onOk={() => purge.mutate(undefined)}
        onCancel={() => {
          setOpen(false);
          setTyped('');
        }}
      >
        <Typography.Paragraph>
          Pour confirmer, saisissez <Typography.Text code>{CONFIRM}</Typography.Text>.
        </Typography.Paragraph>
        <Input aria-label="Confirmation" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={CONFIRM} />
      </Modal>
    </PageContainer>
  );
}
