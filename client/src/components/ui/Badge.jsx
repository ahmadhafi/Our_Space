import { cn } from '../../utils/cn';

const VARIANTS = {
  default: 'bg-white/[0.07] text-zinc-200 border-white/[0.08]',
  accent: 'border-[var(--color-accent-border)] text-[var(--color-accent)]',
  success: 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25',
  warning: 'bg-amber-500/12 text-amber-300 border-amber-500/25',
  destructive: 'bg-rose-500/12 text-rose-300 border-rose-500/25',
  outline: 'bg-transparent text-zinc-300 border-white/[0.12]'
};

export function Badge({ className, variant = 'default', style, children, ...props }) {
  const mergedStyle =
    variant === 'accent'
      ? { background: 'var(--color-accent-light)', ...style }
      : style;

  return (
    <span
      style={mergedStyle}
      className={cn(
        'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium border tabular-nums whitespace-nowrap',
        VARIANTS[variant] || VARIANTS.default,
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export default Badge;
