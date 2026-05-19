export function SkeletonCard() {
  return (
    <div className="animate-pulse bg-surface rounded-lg p-4 space-y-3">
      <div className="h-3 bg-border rounded w-1/3" />
      <div className="h-6 bg-border rounded w-2/3" />
      <div className="h-3 bg-border rounded w-1/2" />
    </div>
  );
}

export function SkeletonTable({ rows = 5 }) {
  return (
    <div className="animate-pulse space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 bg-surface rounded" />
      ))}
    </div>
  );
}
