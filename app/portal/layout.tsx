import { getSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getOrgName } from '@/lib/settings';
import { PortalShell } from '@/components/PortalShell';

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  const orgName = getOrgName(getDb());
  return <PortalShell session={session} orgName={orgName}>{children}</PortalShell>;
}
