import { AVATAR_CLASSES, AVATAR_SOLID_CLASSES, initials } from '../lib/format';

interface AvatarProps {
  name: string;
  color?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  solid?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[10px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-20 w-20 text-xl',
};

export function Avatar({ name, color = 'emerald', size = 'md', solid = false, className = '' }: AvatarProps) {
  const palette = solid
    ? AVATAR_SOLID_CLASSES[color] || AVATAR_SOLID_CLASSES.emerald
    : AVATAR_CLASSES[color] || AVATAR_CLASSES.emerald;
  const textColor = solid ? 'text-white' : '';
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold tracking-tight ${palette} ${textColor} ${SIZE_CLASSES[size]} ${className}`}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
