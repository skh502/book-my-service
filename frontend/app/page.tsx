'use client';

import Link from 'next/link';

import { dashboardPath, useAuth } from '@/context/AuthContext';

export default function Home() {
  const { user, loading } = useAuth();

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-16 sm:py-24">
      <section className="text-center">
        <h1 className="text-5xl font-bold tracking-tight sm:text-6xl">
          Book My Service
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-xl leading-8 text-muted">
          Every service you need, one easy booking away. Fast, friendly and
          hassle-free.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          {loading ? null : user ? (
            <Link
              href={dashboardPath(user.role)}
              className="rounded-md bg-accent px-6 py-3 text-lg font-semibold text-accent-text transition-colors hover:bg-accent-hover"
            >
              Go to dashboard
            </Link>
          ) : (
            <>
              <Link
                href="/register"
                className="rounded-md bg-accent px-6 py-3 text-lg font-semibold text-accent-text transition-colors hover:bg-accent-hover"
              >
                Get started
              </Link>
              <Link
                href="/login"
                className="rounded-md border border-border px-6 py-3 text-lg font-medium transition-colors hover:bg-surface-hover"
              >
                Login
              </Link>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
