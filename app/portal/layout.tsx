import { getSession } from '@/lib/auth';
import { PortalShell } from '@/components/PortalShell';

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  return <PortalShell session={session}>{children}</PortalShell>;
}
