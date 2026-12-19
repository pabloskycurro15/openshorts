export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`cp-shimmer rounded-lg bg-ink-800 ${className}`} />
}
