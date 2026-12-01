import { getSession } from '@/lib/auth';
import { ok } from '@/lib/api-helpers';

export async function GET() {
  const session = await getSession();
  return ok({ session });
}
