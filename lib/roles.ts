import type { Role } from './types';

export function roleLabel(role: Role): string {
  return role === 'admin' ? '管理员' : role === 'organizer' ? '组织者' : '参与者';
}
