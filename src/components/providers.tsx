'use client';

import { App, ConfigProvider } from 'antd';
import frFR from 'antd/locale/fr_FR';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import '@/lib/format';

/** Thème = charte du client (logo Wisal.ma) : bleu royal #054A87, marine #02315F, sarcelle #027373 ; titres Lexend, texte Figtree. */
export const theme = {
  token: {
    colorPrimary: '#054a87',
    colorSuccess: '#027373',
    colorInfo: '#054a87',
    colorLink: '#054a87',
    colorTextBase: '#0e2238',
    colorTextHeading: '#02315f',
    colorBgLayout: '#f4f7fb',
    borderRadius: 10,
    fontFamily: 'var(--font-figtree), system-ui, -apple-system, Segoe UI, sans-serif',
  },
  components: {
    Typography: { fontFamilyCode: 'ui-monospace, monospace' },
  },
} as const;

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <ConfigProvider locale={frFR} theme={theme}>
        <App>{children}</App>
      </ConfigProvider>
    </QueryClientProvider>
  );
}
