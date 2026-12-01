import { avatarStyle, initial } from '@/lib/format';

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const cls = size === 'sm' ? 'avatar sm' : size === 'lg' ? 'avatar lg' : 'avatar';
  return (
    <span className={cls} style={avatarStyle(name)} aria-hidden="true">
      {initial(name)}
    </span>
  );
}
