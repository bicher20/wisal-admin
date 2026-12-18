'use client';

import { InboxOutlined } from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, Card, Space, Statistic, Table, Typography, Upload } from 'antd';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { env } from '@/lib/env';

type Report = { dryRun: boolean; total: number; created: number; updated: number; errors: { line: number; reference?: string; message: string }[] };

/** Import du catalogue (CSV ou Excel) : vérification à blanc d'abord, puis import réel. */
export default function ImportPage() {
  const { message } = App.useApp();
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [pending, setPending] = useState(false);
  const run = async (dryRun: boolean) => {
    if (!file) return;
    setPending(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await api<Report>(`/api/admin/equip/import?dryRun=${dryRun}`, { form: fd });
      setReport(r);
      if (!dryRun) void message.success(`Import terminé : ${r.created} créés, ${r.updated} mis à jour`);
    } catch (e) {
      void message.error(errorMessage(e));
    } finally {
      setPending(false);
    }
  };
  return (
    <PageContainer title="Équipement — import du catalogue">
      <Card>
        <Space orientation="vertical" style={{ width: '100%' }} size="large">
          <Typography.Paragraph>
            Téléchargez le{' '}
            <a href={`${env.NEXT_PUBLIC_API_URL}/api/admin/equip/import/template.csv`} target="_blank" rel="noreferrer">
              modèle CSV
            </a>
            , remplissez-le (ou un fichier Excel avec les mêmes colonnes), puis vérifiez-le avant d’importer. Les produits existants sont reconnus par leur référence (SKU).
          </Typography.Paragraph>
          <Upload.Dragger
            accept=".csv,.xlsx"
            maxCount={1}
            beforeUpload={(f) => {
              setFile(f);
              setReport(null);
              return false;
            }}
            onRemove={() => {
              setFile(null);
              setReport(null);
            }}
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined />
            </p>
            <p>Glissez le fichier ici ou cliquez pour le choisir (CSV ou XLSX)</p>
          </Upload.Dragger>
          <Space>
            <Button disabled={!file} loading={pending} onClick={() => void run(true)}>
              Vérifier le fichier
            </Button>
            <Button type="primary" disabled={!report?.dryRun || report.errors.length > 0} loading={pending} onClick={() => void run(false)}>
              Importer pour de vrai
            </Button>
          </Space>
          {report && (
            <>
              <Alert type={report.errors.length ? 'warning' : 'success'} showIcon title={report.dryRun ? 'Vérification à blanc (rien n’a été enregistré)' : 'Import effectué'} />
              <Space size="large">
                <Statistic title="Lignes" value={report.total} />
                <Statistic title={report.dryRun ? 'À créer' : 'Créés'} value={report.created} />
                <Statistic title={report.dryRun ? 'À mettre à jour' : 'Mis à jour'} value={report.updated} />
                <Statistic title="Erreurs" value={report.errors.length} />
              </Space>
              {report.errors.length > 0 && (
                <Table
                  size="small"
                  rowKey={(r) => `${r.line}-${r.message}`}
                  dataSource={report.errors}
                  pagination={{ pageSize: 20 }}
                  columns={[
                    { title: 'Ligne', dataIndex: 'line', width: 80 },
                    { title: 'Référence', dataIndex: 'reference', width: 160 },
                    { title: 'Problème', dataIndex: 'message' },
                  ]}
                />
              )}
            </>
          )}
        </Space>
      </Card>
    </PageContainer>
  );
}
