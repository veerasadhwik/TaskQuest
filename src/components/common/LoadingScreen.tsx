import { BrandMark } from './BrandMark';

export function LoadingScreen({ label = 'Loading TaskQuest...' }: { label?: string }) {
  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center gap-4 bg-bg-base px-4 text-text-secondary"
      role="status"
      aria-live="polite"
    >
      <BrandMark size={44} />
      <div className="h-1.5 w-32 overflow-hidden rounded-full bg-bg-elevated">
        <div className="h-full w-1/2 animate-pulse rounded-full bg-accent-purple" />
      </div>
      <p className="text-sm">{label}</p>
    </div>
  );
}
