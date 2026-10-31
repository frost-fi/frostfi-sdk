'use client';

import { HydrationBoundary, type HydrationBoundaryProps } from '@tanstack/react-query';

/** Passes data prefetched in a Server Component to the hooks below it. */
export function Hydrate(props: HydrationBoundaryProps) {
  return <HydrationBoundary {...props} />;
}
