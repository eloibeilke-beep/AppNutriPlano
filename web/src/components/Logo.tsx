interface LogoProps {
  variant?: 'dark' | 'light';
  compact?: boolean;
  className?: string;
}

export function LogoMark({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="np-mark-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#178A67" />
          <stop offset="1" stopColor="#0A4536" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill="url(#np-mark-bg)" />
      <circle cx="49" cy="49" r="13" fill="#F28C4B" />
      <circle cx="31" cy="31" r="18.5" fill="#F8F6EF" />
      <circle cx="31" cy="31" r="14.5" fill="none" stroke="#CFE8DB" strokeWidth="1.6" />
      <path d="M31.5 39 C31.5 29.5, 35.8 22.6, 43 19 C44.4 28, 40.5 37, 31.5 39 Z" fill="#147D5D" />
      <path d="M31.5 39 C29 33.2, 24.5 29.6, 19.5 28.6 C20.5 35, 24.6 38.5, 31.5 39 Z" fill="#45B88B" />
      <path d="M30.8 40 C32.6 34.8, 35.6 29.8, 40.2 24.8" stroke="#F8F6EF" strokeWidth="1.5" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ variant = 'dark', compact = false, className = '' }: LogoProps) {
  const textColor = variant === 'light' ? 'text-white' : 'text-ink';
  const subColor = variant === 'light' ? 'text-white/60' : 'text-muted';
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <LogoMark className="h-10 w-10 shrink-0 drop-shadow-sm" />
      {!compact && (
        <div className="leading-none">
          <div className={`font-display text-[22px] font-semibold tracking-[-0.02em] ${textColor}`}>
            Nutri<span className="text-accent-500">Plano</span>
          </div>
          <div className={`mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] ${subColor}`}>
            Nutrição na rotina
          </div>
        </div>
      )}
    </div>
  );
}
