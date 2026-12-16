import { Skeleton } from '@montaro/ui';

/** The shape of a post card while the posts load; the caller says what is loading. */
export function PostCardSkeleton({ label }: { label?: string }) {
  return (
    <div
      aria-hidden={label ? undefined : 'true'}
      className="community-shimmer flex flex-col gap-3 border-y border-border bg-surface py-3 shadow-card sm:rounded-card sm:border"
    >
      <div className="flex items-center gap-3 px-4">
        <Skeleton className="size-10 rounded-full" />
        <div className="flex flex-1 flex-col gap-1.5">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-3 w-20" />
        </div>
      </div>
      <Skeleton className="aspect-square w-full rounded-none sm:aspect-[4/3]" label={label} />
      <div className="flex gap-3 px-4">
        <Skeleton className="size-8 rounded-full" />
        <Skeleton className="size-8 rounded-full" />
        <Skeleton className="size-8 rounded-full" />
        <Skeleton className="ml-auto size-8 rounded-full" />
      </div>
      <div className="flex flex-col gap-1.5 px-4">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-2/3" />
      </div>
    </div>
  );
}
