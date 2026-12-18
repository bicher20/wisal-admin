'use client';

import { Segmented, Space, theme } from 'antd';
import { useState } from 'react';

/**
 * Aperçu fidèle d'un e-mail : HTML isolé dans un iframe sans script (sandbox vide),
 * largeur bureau (600 px + marges) ou mobile (375 px), clair ou sombre (l'iframe suit le color-scheme demandé).
 */
export function EmailFrame({ html, title, height = 760 }: { html: string; title: string; height?: number }) {
  const { token } = theme.useToken();
  const [width, setWidth] = useState<'desktop' | 'mobile'>('desktop');
  const [scheme, setScheme] = useState<'light' | 'dark'>('light');
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <Space wrap>
        <Segmented
          value={width}
          onChange={(v) => setWidth(v as 'desktop' | 'mobile')}
          options={[
            { value: 'desktop', label: 'Ordinateur (600 px)' },
            { value: 'mobile', label: 'Mobile (375 px)' },
          ]}
        />
        <Segmented
          value={scheme}
          onChange={(v) => setScheme(v as 'light' | 'dark')}
          options={[
            { value: 'light', label: 'Clair' },
            { value: 'dark', label: 'Sombre' },
          ]}
        />
      </Space>
      <div style={{ overflowX: 'auto' }}>
        <iframe
          title={title}
          sandbox=""
          srcDoc={html}
          data-testid="email-frame"
          style={{ width: width === 'desktop' ? 680 : 375, maxWidth: '100%', height, border: `1px solid ${token.colorBorderSecondary}`, borderRadius: token.borderRadius, colorScheme: scheme, display: 'block' }}
        />
      </div>
    </Space>
  );
}
