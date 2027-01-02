import { cn } from '../../utils/cn';

export function Skeleton({ className, ...props }) {
  return (
    <div
      aria-hidden="true"
      className={cn('rounded-xl skeleton-shimmer', className)}
      {...props}
    />
  );
}

export function FeedPostSkeleton() {
  return (
    <div className="app-card p-5 space-y-4">
      <div className="flex items-center gap-3">
        <Skeleton className="w-10 h-10 rounded-full shrink-0" />
        <div className="space-y-2 flex-1 max-w-[180px]">
          <Skeleton className="h-3.5 w-28 rounded-md" />
          <Skeleton className="h-2.5 w-20 rounded-md" />
        </div>
      </div>
      <div className="space-y-2">
        <Skeleton className="h-3.5 w-full rounded-md" />
        <Skeleton className="h-3.5 w-4/5 rounded-md" />
      </div>
      <Skeleton className="h-52 w-full rounded-2xl" />
      <div className="flex items-center gap-4 pt-1">
        <Skeleton className="h-7 w-16 rounded-full" />
        <Skeleton className="h-7 w-16 rounded-full" />
      </div>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="px-4 py-4 space-y-4 max-w-2xl mx-auto animate-fade-in">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-5 w-36 rounded-lg" />
          <Skeleton className="h-3 w-52 rounded-md" />
        </div>
        <Skeleton className="h-9 w-24 rounded-xl" />
      </div>
      <Skeleton className="h-28 w-full rounded-3xl" />
      <FeedPostSkeleton />
    </div>
  );
}

export default Skeleton;
