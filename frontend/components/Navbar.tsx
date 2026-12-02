'use client';

import Link from 'next/link';

import { useAuth } from '@/context/AuthContext';

export default function Navbar() {
  const { user, loading, logout } = useAuth();

  return (
    <header className="border-b border-border bg-surface">
      <nav className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <Link href="/" className="font-semibold">
          Book My Service
        </Link>
        <div className="flex items-center gap-4 text-base">
          {loading ? null : user ? (
            <>
              {user.role === 'ADMIN' ? (
                <Link href="/admin" className="hover:underline">
                  Admin Dashboard
                </Link>
              ) : (
                <Link href="/dashboard" className="hover:underline">
                  My Dashboard
                </Link>
              )}
              <span className="hidden text-muted sm:inline">{user.name}</span>
              <button
                type="button"
                onClick={logout}
                className="rounded-md border border-border px-3 py-1 hover:bg-surface-hover"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="hover:underline">
                Login
              </Link>
              <Link href="/register" className="hover:underline">
                Register
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
