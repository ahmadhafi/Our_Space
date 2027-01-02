import { cn } from '../../utils/cn';

export function EmptyState({ icon, title, description, action, className }) {
  return (
    <div
      className={cn(
        'app-card px-6 py-12 text-center flex flex-col items-center justify-center gap-3',
        className
      )}
    >
      {icon && (
        <div className="w-12 h-12 rounded-2xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-2xl">
          {icon}
        </div>
      )}
      <div className="space-y-1 max-w-xs">
        {title && (
          <h3 className="font-semibold text-base tracking-tight text-zinc-100">
            {title}
          </h3>
        )}
        {description && (
          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export default EmptyState;
