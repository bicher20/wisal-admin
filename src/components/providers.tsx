'use client';

import { App, ConfigProvider } from 'antd';
import frFR from 'antd/locale/fr_FR';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import '@/lib/format';
import { SessionGuard } from '@/components/session-guard';
import { BRAND, TAG_TEXT } from '@/lib/brand';

/**
 * Thème antd = charte Wisal (refonte visuelle du 20/12/2026, mêmes jetons que le site) : fond blanc, titres marine,
 * sarcelle foncé pour les actions, champs arrondis gris très clair à bordure fine, boutons en pilule, ombres douces ; Lexend pour les
 * titres, Inter pour le texte. Plus d'astérisques : les champs facultatifs portent « (facultatif) » (requiredMark).
 */
export const theme = {
  token: {
    colorPrimary: BRAND.accent,
    colorSuccess: BRAND.accent,
    colorInfo: BRAND.accent,
    colorLink: BRAND.accent,
    colorLinkHover: BRAND.accentHover,
    colorError: BRAND.danger,
    colorWarning: BRAND.warning,
    // Fonds clairs donnés : ceux qu'antd déduit d'une couleur foncée sont gris (#aabdb9, texte à 2,6:1)
    colorPrimaryBg: BRAND.accentSoft,
    colorPrimaryBorder: BRAND.accentLine,
    colorSuccessBg: BRAND.accentSoft,
    colorSuccessBorder: BRAND.accentLine,
    colorInfoBg: BRAND.accentSoft,
    colorInfoBorder: BRAND.accentLine,
    colorErrorBg: BRAND.dangerSoft,
    colorErrorBorder: BRAND.dangerLine,
    colorWarningBg: BRAND.warningSoft,
    colorWarningBorder: BRAND.warningLine,
    ...TAG_TEXT,
    colorTextBase: BRAND.ink,
    colorTextHeading: BRAND.navy,
    colorTextSecondary: BRAND.muted,
    colorTextDescription: BRAND.hint,
    colorTextTertiary: BRAND.hint, // liens du bas d'une carte, icônes
    colorTextPlaceholder: BRAND.hint,
    colorBgLayout: BRAND.page,
    colorBorder: BRAND.fieldBorder,
    colorBorderSecondary: BRAND.border,
    borderRadius: 12,
    borderRadiusLG: 20,
    borderRadiusSM: 8,
    controlHeight: 40,
    boxShadow: '0 1px 2px rgb(2 49 95 / 0.05), 0 8px 24px rgb(2 49 95 / 0.06)',
    boxShadowSecondary: '0 18px 40px rgb(2 49 95 / 0.16)',
    fontFamily: 'var(--font-inter), system-ui, -apple-system, Segoe UI, sans-serif',
  },
  components: {
    Typography: { fontFamilyCode: 'ui-monospace, monospace', titleMarginBottom: '0.4em' },
    Button: { borderRadius: 999, borderRadiusLG: 999, borderRadiusSM: 999, fontWeight: 600, primaryShadow: '0 6px 18px rgb(6 124 119 / 0.24)' },
    Input: { colorBgContainer: BRAND.field, activeBg: BRAND.white, activeShadow: '0 0 0 4px rgb(6 168 162 / 0.18)', borderRadius: 14 },
    InputNumber: { colorBgContainer: BRAND.field, activeBg: BRAND.white, activeShadow: '0 0 0 4px rgb(6 168 162 / 0.18)', borderRadius: 14 },
    Select: { colorBgContainer: BRAND.field, activeOutlineColor: 'rgb(6 168 162 / 0.18)', optionSelectedBg: BRAND.accentSoft, borderRadius: 14, optionPadding: '8px 12px' },
    DatePicker: { colorBgContainer: BRAND.field, activeBg: BRAND.white, activeShadow: '0 0 0 4px rgb(6 168 162 / 0.18)', borderRadius: 14 },
    Card: { borderRadiusLG: 24 },
    Modal: { borderRadiusLG: 24 },
    Tag: { borderRadiusSM: 999 },
    Segmented: { borderRadius: 999, borderRadiusSM: 999, itemSelectedBg: BRAND.navy, itemSelectedColor: BRAND.white },
    Tabs: { inkBarColor: BRAND.accent, itemSelectedColor: BRAND.navy },
    Menu: { itemBorderRadius: 999, itemSelectedBg: BRAND.accentSoft, itemSelectedColor: BRAND.navy },
    Table: { headerBg: BRAND.alt, borderColor: BRAND.border, headerBorderRadius: 16 },
    Layout: { bodyBg: BRAND.page, headerBg: BRAND.white, siderBg: BRAND.white },
  },
} as const;

/** « (facultatif) » sur les champs non obligatoires, rien sur les obligatoires (sauf si le libellé le dit déjà). */
function requiredMark(label: React.ReactNode, { required }: { required: boolean }) {
  const text = typeof label === 'string' ? label : '';
  if (required || /facultati/i.test(text)) return label;
  return (
    <>
      {label}
      <span className="optional-mark">&nbsp;(facultatif)</span>
    </>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    // Aucune relecture spontanée (fenêtre, retour du réseau) : elle remplacerait un texte en cours de saisie
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1, networkMode: 'always', refetchOnWindowFocus: false, refetchOnReconnect: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <ConfigProvider locale={frFR} theme={theme} form={{ requiredMark }}>
        <App>
          <SessionGuard>{children}</SessionGuard>
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
}
