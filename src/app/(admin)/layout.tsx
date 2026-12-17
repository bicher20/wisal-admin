import { Suspense } from 'react';
import { AdminShell } from '@/components/admin-shell';

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}
