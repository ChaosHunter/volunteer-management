import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getOrgName } from '@/lib/settings';
import { Shell } from '@/components/Shell';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.role === 'volunteer') redirect('/portal');
  const orgName = getOrgName(getDb());
  return <Shell session={session} orgName={orgName}>{children}</Shell>;
}
