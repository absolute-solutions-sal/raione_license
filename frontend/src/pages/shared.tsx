import { RefreshCw, ServerCrash } from 'lucide-react';
import { ApiError } from '../lib/api';
import { Card, EmptyState } from '../components/ui';

export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="skeleton mb-2 h-8 w-48" />
      <div className="skeleton mb-8 h-4 w-72" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="skeleton h-40 md:col-span-2" />
        <div className="skeleton h-40" />
        <div className="skeleton h-40" />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div className="skeleton h-80 xl:col-span-2" />
        <div className="skeleton h-80" />
      </div>
    </div>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const message = error instanceof ApiError ? error.message : 'Something went wrong while loading.';
  return (
    <Card className="mx-auto mt-10 max-w-lg">
      <EmptyState icon={ServerCrash} title="Could not load data">
        <p>{message}</p>
        <button className="btn btn-ghost mt-4" onClick={onRetry}>
          <RefreshCw className="size-4" /> Try again
        </button>
      </EmptyState>
    </Card>
  );
}
