import Link from 'next/link';

import Card from '@/components/ui/Card';
import { formatDuration, formatPrice } from '@/lib/services';
import type { Service } from '@/lib/types';

export default function ServiceCard({ service }: { service: Service }) {
  return (
    <Link
      href={`/services/${service.id}`}
      className="block rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <Card className="flex h-full flex-col gap-2 transition-colors hover:bg-surface-hover">
        <span className="w-fit rounded-full border border-border px-2 py-0.5 text-sm text-muted">
          {service.category}
        </span>
        <h2 className="text-xl font-semibold">{service.name}</h2>
        {service.description && (
          <p className="line-clamp-3 text-base text-muted">
            {service.description}
          </p>
        )}
        <div className="mt-auto flex items-baseline justify-between pt-2">
          <span className="text-lg font-semibold">
            {formatPrice(service.price)}
          </span>
          <span className="text-sm text-muted">
            {formatDuration(service.duration_minutes)}
          </span>
        </div>
      </Card>
    </Link>
  );
}

export function ServiceCardSkeleton() {
  return (
    <Card className="flex h-44 animate-pulse flex-col gap-3" aria-hidden="true">
      <div className="h-5 w-20 rounded-full bg-border" />
      <div className="h-6 w-2/3 rounded bg-border" />
      <div className="h-4 w-full rounded bg-border" />
      <div className="h-4 w-1/2 rounded bg-border" />
    </Card>
  );
}
