'use client';

import {
  AuditOutlined,
  AreaChartOutlined,
  BankOutlined,
  DeleteOutlined,
  BookOutlined,
  BgColorsOutlined,
  CreditCardOutlined,
  EnvironmentOutlined,
  ExperimentOutlined,
  IdcardOutlined,
  ReadOutlined,
  ShoppingCartOutlined,
  CommentOutlined,
  DashboardOutlined,
  FileTextOutlined,
  FundOutlined,
  GiftOutlined,
  HomeOutlined,
  LaptopOutlined,
  LogoutOutlined,
  MailOutlined,
  NotificationOutlined,
  SafetyCertificateOutlined,
  DatabaseOutlined,
  SettingOutlined,
  ShopOutlined,
  SwapOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { ProLayout } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { App, Badge, Button, Dropdown, Result, Spin } from 'antd';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { cloneElement, isValidElement, useEffect, useMemo, useState } from 'react';
import { DraftsBanner } from '@/components/keep-draft';
import { AccessibleDom } from '@/components/accessible-dom';
import { Unreachable } from '@/components/unreachable';
import { api } from '@/lib/api';
import { fullName } from '@/lib/format';
import { canOpen, filterMenu, permissionsOf } from '@/lib/permissions';
import { DevicesModal } from '@/components/devices';
import { mfaMissing, useLogout, useLogoutAll, useMe } from '@/lib/session';
import { BRAND } from '@/lib/brand';

const route = {
  path: '/',
  routes: [
    { path: '/', name: 'Tableau de bord', icon: <DashboardOutlined /> },
    {
      // Clé propre au groupe : son premier élément a le même chemin (/crm), et deux entrées de même clé cassent le menu
      key: 'crm-groupe',
      path: '/crm',
      name: 'CRM',
      icon: <FundOutlined />,
      routes: [
        { path: '/crm', name: 'Pipeline' },
        { path: '/crm/liste', name: 'Toutes les demandes' },
        { path: '/crm/partenaires', name: 'Partenaires' },
        { path: '/crm/configuration', name: 'Configuration' },
      ],
    },
    { path: '/chat', name: 'Messages', icon: <CommentOutlined /> },
    { path: '/statistiques', name: 'Statistiques', icon: <AreaChartOutlined /> },
    {
      path: '/moderation',
      name: 'Modération',
      icon: <SafetyCertificateOutlined />,
      routes: [
        { path: '/moderation/annonces', name: 'Annonces' },
        { path: '/moderation/a-attribuer', name: 'Annonces à attribuer' },
        { path: '/moderation/signalements', name: 'Signalements' },
        { path: '/moderation/a-la-une', name: 'À la une' },
        { path: '/verifications', name: 'Vérifications' },
      ],
    },
    { path: '/immo', name: 'Immobilier', icon: <HomeOutlined /> },
    { path: '/transfer', name: 'Cession de cabinets', icon: <SwapOutlined /> },
    { path: '/finance', name: 'Financement', icon: <BankOutlined /> },
    {
      path: '/equip',
      name: 'Équipement',
      icon: <ShopOutlined />,
      routes: [
        { path: '/equip/produits', name: 'Produits et reventes' },
        { path: '/equip/categories', name: 'Catégories' },
        { path: '/equip/import', name: 'Import du catalogue' },
      ],
    },
    { path: '/career', name: 'Emploi et Campus', icon: <IdcardOutlined /> },
    { path: '/academy', name: 'Formation', icon: <BookOutlined /> },
    { path: '/media', name: 'Actualités', icon: <ReadOutlined /> },
    { path: '/lab', name: 'Laboratoires', icon: <ExperimentOutlined /> },
    { path: '/design-build', name: 'Aménagement et travaux', icon: <BgColorsOutlined /> },
    {
      path: '/supply',
      name: 'Fournitures',
      icon: <ShoppingCartOutlined />,
      routes: [
        { path: '/supply/commandes', name: 'Commandes' },
        { path: '/supply/devis', name: 'Devis' },
        { path: '/supply/produits', name: 'Produits' },
        { path: '/supply/categories', name: 'Catégories' },
        { path: '/supply/promotions', name: 'Promotions' },
        { path: '/supply/avis', name: 'Avis clients' },
        { path: '/supply/reglages', name: 'Livraison, vendeur et TVA' },
      ],
    },
    { path: '/paiements', name: 'Paiements', icon: <CreditCardOutlined /> },
    { path: '/quartiers', name: 'Quartiers', icon: <EnvironmentOutlined /> },
    {
      path: '/cms',
      name: 'Contenus',
      icon: <FileTextOutlined />,
      routes: [
        // admin-21 : noms distincts (les deux entrées « Pages et … » se confondaient)
        { path: '/cms/blocs', name: 'Accueil et pages de rubrique' },
        { path: '/cms/pages', name: 'Articles, guides et pages' },
        { path: '/cms/libelles', name: 'Libellés et listes' },
        { path: '/cms/medias', name: 'Médiathèque' },
        { path: '/cms/menus', name: 'Menus et pied de page' },
        { path: '/cms/referencement', name: 'Référencement' },
        { path: '/cms/categories', name: 'Catégories' },
        { path: '/cms/tags', name: 'Tags' },
      ],
    },
    { path: '/publicites', name: 'Publicités', icon: <NotificationOutlined /> },
    { path: '/credits', name: 'Crédits', icon: <GiftOutlined /> },
    { path: '/utilisateurs', name: 'Utilisateurs', icon: <UserOutlined /> },
    { path: '/equipe', name: 'Équipe et rôles', icon: <TeamOutlined /> },
    {
      // admin-21 : e-mails et notifications réunis (5 entrées dispersées auparavant)
      key: 'communication',
      path: '/communication',
      name: 'Communication',
      icon: <MailOutlined />,
      routes: [
        { path: '/cms/emails', name: 'Modèles d’e-mails' },
        { path: '/automatisations', name: 'Automatisations' },
        { path: '/emails', name: 'Envois et quota d’e-mails' },
        { path: '/notifications', name: 'Notifications de l’équipe' },
      ],
    },
    { path: '/corbeille', name: 'Corbeille', icon: <DeleteOutlined /> },
    { path: '/audit', name: 'Journal d’audit', icon: <AuditOutlined /> },
    { path: '/parametres', name: 'Paramètres', icon: <SettingOutlined /> },
    { path: '/donnees-exemple', name: 'Données d’exemple', icon: <DatabaseOutlined /> },
  ],
};

/** Replier ou déplier le menu : un vrai bouton (rôle, nom français, clavier), là où ProLayout rend un `div` nommé « collapse ». */
function collapseButton(dom: React.ReactNode) {
  if (!isValidElement<React.HTMLAttributes<HTMLElement> & { collapsed?: boolean }>(dom)) return dom;
  const { collapsed, onClick } = dom.props;
  return cloneElement(dom, {
    role: 'button',
    tabIndex: 0,
    'aria-label': collapsed ? 'Déplier le menu' : 'Replier le menu',
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      onClick?.(e as unknown as React.MouseEvent<HTMLElement>);
    },
  });
}

/** Mise en page de l'administration : menu latéral clair, accès réservé à l'équipe avec double authentification. */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const logout = useLogout();
  const logoutAll = useLogoutAll();
  const { modal } = App.useApp();
  const [devices, setDevices] = useState(false);
  // Largeur du menu connue dès le premier affichage : ProLayout l'ouvrirait replié puis le déplierait, en poussant toute la page
  const [narrow] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 991px)').matches);
  const everywhere = () =>
    modal.confirm({
      title: 'Déconnecter tous les appareils ?',
      content: 'Tous les appareils connectés à votre compte sont déconnectés, celui-ci compris. Vous devrez vous reconnecter avec votre mot de passe et votre code.',
      okText: 'Tout déconnecter',
      cancelText: 'Annuler',
      okButtonProps: { danger: true },
      onOk: logoutAll,
    });
  const { data: me, isPending, error, refetch } = useMe();
  const unreachable = me === undefined && !!error;
  const ready = !!me && me.kind === 'staff' && !mfaMissing(me);
  const unread = useQuery({
    queryKey: ['chat-unread-staff'],
    enabled: ready,
    refetchInterval: 30_000,
    queryFn: () => api<{ items: { c: { staffUnread: number } }[] }>('/api/admin/chat', { query: { unread: true, status: 'open', limit: 100 } }),
  });
  const unreadCount = unread.data?.items.reduce((n, i) => n + (i.c.staffUnread ?? 0), 0) ?? 0;
  const feed = useQuery({ queryKey: ['team-feed-count'], enabled: ready, retry: false, refetchInterval: 60_000, queryFn: () => api<{ unread: number }>('/api/admin/team-notifications/feed', { query: { limit: 1 } }) });
  const notifCount = feed.data?.unread ?? 0;
  // admin-02 : menu et écrans selon les droits effectifs (l'API reste seule juge)
  const perms = useMemo(() => permissionsOf(me), [me]);
  const menu = useMemo(() => ({ ...route, routes: filterMenu(route.routes, perms) }), [perms]);
  const allowed = canOpen(pathname, perms);

  useEffect(() => {
    if (isPending || unreachable) return;
    if (!me) router.replace(`/connexion?suite=${encodeURIComponent(pathname)}`);
    else if (me.kind !== 'staff') router.replace('/acces-refuse');
    else if (mfaMissing(me)) router.replace(`/securite?suite=${encodeURIComponent(pathname)}`);
  }, [isPending, unreachable, me, pathname, router]);

  if (unreachable) return <Unreachable error={error} retry={() => void refetch()} />;
  if (!ready) return <Spin fullscreen description="Chargement…" />;

  return (
    <ProLayout
      title={false}
      // eslint-disable-next-line @next/next/no-img-element -- logo SVG officiel (charte du client)
      logo={<img src="/brand/wisal-logo-compact.svg" alt="Wisal.ma — administration" style={{ height: 28, width: 'auto' }} />}
      // Le logo seul, comme l'original (menu, ou en-tête du téléphone : sans `sider`) mais sans le h1 vide qu'il y ajoute : le h1 est le titre de l'écran
      menuHeaderRender={(logo, _, sider) => (sider ? !sider.isMobile && <a>{logo}</a> : logo)}
      layout="side"
      defaultCollapsed={narrow}
      fixSiderbar
      route={menu}
      location={{ pathname }}
      token={{ sider: { colorMenuBackground: BRAND.white, colorTextMenuSelected: BRAND.accent, colorBgMenuItemSelected: BRAND.accentSoft } }}
      collapsedButtonRender={(_, dom) => collapseButton(dom)}
      menuItemRender={(item, dom) => {
        const count = item.path === '/chat' ? unreadCount : item.path === '/notifications' ? notifCount : 0;
        const content = count > 0 ? <Badge count={count} size="small" offset={[10, 0]}>{dom}</Badge> : dom;
        return item.path ? <Link href={item.path}>{content}</Link> : content;
      }}
      subMenuItemRender={(_, dom) => dom}
      avatarProps={{
        title: fullName(me),
        size: 'small',
        icon: <UserOutlined />,
        render: (_, dom) => (
          <Dropdown menu={{ items: [{ key: 'devices', icon: <LaptopOutlined />, label: 'Mes appareils connectés', onClick: () => setDevices(true) }, { key: 'logout-all', icon: <LogoutOutlined />, label: 'Déconnecter tous les appareils', onClick: everywhere }, { key: 'logout', icon: <LogoutOutlined />, label: 'Se déconnecter', onClick: () => void logout() }] }}>{dom}</Dropdown>
        ),
      }}
      menuFooterRender={(props) => (props?.collapsed ? null : <div style={{ fontSize: 12, color: '#64748b', padding: '0 16px 12px', overflowWrap: 'anywhere' }}>Connecté : {me.email}</div>)}
    >
      <AccessibleDom />
      <DevicesModal open={devices} onClose={() => setDevices(false)} />
      <DraftsBanner />
      {allowed ? (
        children
      ) : (
        <Result
          status="403"
          title={<h1 className="page-title">Accès refusé</h1>}
          subTitle="Votre rôle ne donne pas accès à cette section. Demandez l’accès à un super admin si vous en avez besoin."
          extra={<Link href="/"><Button type="primary">Revenir au tableau de bord</Button></Link>}
        />
      )}
    </ProLayout>
  );
}
