import { Card, Typography } from 'antd';

/** Cadre centré des écrans de connexion. */
export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 16 }}>
      <Card style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- logo SVG officiel (charte du client) */}
          <img src="/brand/wisal-logo-compact.svg" alt="Wisal.ma" style={{ height: 30, width: 'auto' }} />
          <span style={{ fontSize: 14, fontWeight: 500, color: '#5b6b80' }}>Administration</span>
        </div>
        <Typography.Title level={1} style={{ marginTop: 8, fontSize: 20, lineHeight: 1.4 }}>
          {title}
        </Typography.Title>
        {children}
      </Card>
    </main>
  );
}
