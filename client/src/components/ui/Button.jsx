import { forwardRef } from 'react';
import { cn } from '../../utils/cn';

const VARIANT_CLASSES = {
  primary:
    'text-[#0b0a0e] font-semibold shadow-sm hover:brightness-105',
  secondary:
    'bg-[#1e1b26] text-zinc-100 border border-white/[0.08] hover:bg-white/[0.09] hover:border-white/[0.15]',
  outline:
    'bg-transparent text-zinc-200 border border-white/[0.12] hover:bg-white/[0.06] hover:text-white',
  ghost:
    'bg-transparent text-zinc-300 hover:bg-white/[0.07] hover:text-zinc-100',
  destructive:
    'bg-rose-500/15 text-rose-300 border border-rose-500/25 hover:bg-rose-500/25 hover:text-rose-200'
};

const SIZE_CLASSES = {
  sm: 'h-8 px-3 rounded-lg text-xs gap-1.5',
  md: 'h-10 px-4 rounded-xl text-sm gap-2',
  lg: 'h-11 px-5 rounded-xl text-sm gap-2',
  icon: 'h-9 w-9 rounded-full p-0'
};

export const Button = forwardRef(function Button(
  {
    className,
    variant = 'primary',
    size = 'md',
    loading = false,
    disabled,
    type = 'button',
    style,
    children,
    ...props
  },
  ref
) {
  const isDisabled = disabled || loading;
  const mergedStyle =
    variant === 'primary'
      ? { background: 'var(--color-accent)', ...style }
      : style;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      style={mergedStyle}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-all duration-150 select-none',
        'active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0a0e]',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
        SIZE_CLASSES[size] || SIZE_CLASSES.md,
        className
      )}
      {...props}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="inline-block w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0"
        />
      )}
      {children}
    </button>
  );
});

export default Button;
