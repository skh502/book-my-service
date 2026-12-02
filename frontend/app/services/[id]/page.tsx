'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import ProtectedRoute from '@/components/ProtectedRoute';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import { useAuth } from '@/context/AuthContext';
import { ApiRequestError } from '@/lib/api';
import { errorMessage } from '@/lib/hooks';
import { formatDuration, formatPrice, getService } from '@/lib/services';
import type { Service } from '@/lib/types';

type State =
  | { id: string; status: 'ready'; service: Service }
  | { id: string; status: 'not-found' }
  | { id: string; status: 'error'; message: string };

function BackLink() {
  return (
    <Link href="/services" className="text-base text-accent hover:underline">
      &larr; Back to services
    </Link>
  );
}

function ServiceDetails() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [reloads, setReloads] = useState(0);
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    let cancelled = false;
    getService(id)
      .then((service) => {
        if (!cancelled) setState({ id, status: 'ready', service });
      })
      .catch((err) => {
        if (cancelled) return;
        // A bad id (422) is as good as a missing one for the user
        const missing =
          err instanceof ApiRequestError &&
          (err.status === 404 || err.status === 422);
        setState(
          missing
            ? { id, status: 'not-found' }
            : { id, status: 'error', message: errorMessage(err) },
        );
      });
    return () => {
      cancelled = true;
    };
  }, [id, reloads]);

  const retry = useCallback(() => {
    setState(null);
    setReloads((n) => n + 1);
  }, []);

  // Ignore a result that belongs to a previous id
  const current = state && state.id === id ? state : null;

  return (
    <main className="mx-auto w-full max-w-3xl p-4">
      <div className="mb-4">
        <BackLink />
      </div>

      {!current ? (
        <Card className="animate-pulse space-y-3" aria-busy="true">
          <div className="h-5 w-24 rounded-full bg-border" />
          <div className="h-8 w-2/3 rounded bg-border" />
          <div className="h-4 w-full rounded bg-border" />
          <div className="h-4 w-4/5 rounded bg-border" />
        </Card>
      ) : current.status === 'not-found' ? (
        <Card className="flex flex-col items-center gap-3 text-center">
          <h1 className="text-2xl font-semibold">Service not found</h1>
          <p className="text-base text-muted">
            This service does not exist or is no longer available.
          </p>
          <Link
            href="/services"
            className="rounded-md bg-accent px-4 py-2 font-semibold text-accent-text hover:bg-accent-hover"
          >
            Browse services
          </Link>
        </Card>
      ) : current.status === 'error' ? (
        <Card className="flex flex-col items-center gap-3 text-center">
          <p role="alert" className="text-base text-red-600">
            {current.message}
          </p>
          <Button type="button" className="w-auto!" onClick={retry}>
            Try again
          </Button>
        </Card>
      ) : (
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-border px-2 py-0.5 text-sm text-muted">
              {current.service.category}
            </span>
            {!current.service.is_active && (
              <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-sm text-red-700">
                Inactive (hidden from customers)
              </span>
            )}
          </div>
          <h1 className="text-3xl font-semibold">{current.service.name}</h1>
          <p className="whitespace-pre-line text-base text-muted">
            {current.service.description || 'No description provided.'}
          </p>
          <dl className="grid grid-cols-2 gap-4 border-y border-border py-4">
            <div>
              <dt className="text-sm text-muted">Price</dt>
              <dd className="text-2xl font-semibold">
                {formatPrice(current.service.price)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Duration</dt>
              <dd className="text-2xl font-semibold">
                {formatDuration(current.service.duration_minutes)}
              </dd>
            </div>
          </dl>
          {user?.role === 'ADMIN' ? (
            <Link
              href="/admin/services"
              className="w-fit rounded-md border border-border px-4 py-2 hover:bg-surface-hover"
            >
              Manage services
            </Link>
          ) : (
            current.service.is_active && (
              <Link
                href={`/bookings/new?serviceId=${current.service.id}`}
                className="w-fit rounded-md bg-accent px-6 py-3 text-lg font-semibold text-accent-text hover:bg-accent-hover"
              >
                Book now
              </Link>
            )
          )}
        </Card>
      )}
    </main>
  );
}

export default function ServiceDetailsPage() {
  return (
    <ProtectedRoute>
      <ServiceDetails />
    </ProtectedRoute>
  );
}
