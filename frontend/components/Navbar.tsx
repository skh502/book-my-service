'use client';

import Link from 'next/link';

import UserMenu, { navLinks } from '@/components/UserMenu';
import { useAuth } from '@/context/AuthContext';

export default function Navbar() {
  const { user, loading } = useAuth();

  return (
    <header className="border-b border-border bg-surface">
      <nav className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="truncate font-semibold">
          Book My Service
        </Link>
        <div className="flex items-center gap-3 text-base md:gap-5">
          {loading ? null : user ? (
            <>
              {/* From md up the page links sit in the bar; below that they move into the menu */}
              <div className="hidden items-center gap-5 md:flex">
                {navLinks(user).map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="hover:underline"
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
              <UserMenu user={user} />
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
