import { NextResponse } from 'next/server';
import { getSession } from './auth';
import type { Session } from './types';

export function ok(data: unknown, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, init);
}

export function bad(error: string, status = 400): NextResponse {
  return NextResponse.json({ error }, { status });
}

export async function requireAuth(): Promise<Session | null> {
  return getSession();
}

export function requireRole(session: Session, ...roles: Session['role'][]): boolean {
  return roles.includes(session.role);
}
