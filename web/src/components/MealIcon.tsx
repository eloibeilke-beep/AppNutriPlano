import {
  Apple,
  Coffee,
  Cookie,
  MoonStar,
  Soup,
  Sunrise,
  Sunset,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import type { SlotKey } from '../types';
import type { PeriodName } from '../lib/format';

export const SLOT_STYLES: Record<SlotKey, { icon: LucideIcon; bubble: string; text: string; dot: string }> = {
  breakfast: { icon: Coffee, bubble: 'bg-amber-100 text-amber-700', text: 'text-amber-700', dot: 'bg-amber-400' },
  morning_snack: { icon: Apple, bubble: 'bg-lime-100 text-lime-700', text: 'text-lime-700', dot: 'bg-lime-500' },
  lunch: { icon: UtensilsCrossed, bubble: 'bg-brand-100 text-brand-700', text: 'text-brand-700', dot: 'bg-brand-500' },
  afternoon_snack: { icon: Cookie, bubble: 'bg-orange-100 text-orange-700', text: 'text-orange-700', dot: 'bg-orange-400' },
  dinner: { icon: Soup, bubble: 'bg-indigo-100 text-indigo-700', text: 'text-indigo-700', dot: 'bg-indigo-400' },
  supper: { icon: MoonStar, bubble: 'bg-violet-100 text-violet-700', text: 'text-violet-700', dot: 'bg-violet-400' },
};

export const PERIOD_STYLES: Record<
  PeriodName,
  { icon: LucideIcon; bubble: string; text: string; labelClass: string; line: string }
> = {
  Matutino: {
    icon: Sunrise,
    bubble: 'bg-amber-100 text-amber-700',
    text: 'text-amber-700',
    labelClass: 'text-amber-700',
    line: 'from-amber-200',
  },
  'Meio-dia': {
    icon: UtensilsCrossed,
    bubble: 'bg-brand-100 text-brand-700',
    text: 'text-brand-700',
    labelClass: 'text-brand-700',
    line: 'from-brand-200',
  },
  Vespertino: {
    icon: Sunset,
    bubble: 'bg-orange-100 text-orange-700',
    text: 'text-orange-700',
    labelClass: 'text-orange-700',
    line: 'from-orange-200',
  },
  Noturno: {
    icon: MoonStar,
    bubble: 'bg-indigo-100 text-indigo-700',
    text: 'text-indigo-700',
    labelClass: 'text-indigo-700',
    line: 'from-indigo-200',
  },
};

export function MealBubble({ slot, size = 'md' }: { slot: SlotKey; size?: 'sm' | 'md' | 'lg' }) {
  const info = SLOT_STYLES[slot] || SLOT_STYLES.breakfast;
  const Icon = info.icon;
  const sizeClass = size === 'sm' ? 'h-8 w-8 rounded-xl' : size === 'lg' ? 'h-12 w-12 rounded-2xl' : 'h-10 w-10 rounded-2xl';
  const iconClass = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-5 w-5' : 'h-[18px] w-[18px]';
  return (
    <span className={`inline-flex shrink-0 items-center justify-center ${sizeClass} ${info.bubble}`}>
      <Icon className={iconClass} />
    </span>
  );
}
