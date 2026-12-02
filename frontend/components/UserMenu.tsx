'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import ConfirmDialog from '@/components/ui/ConfirmDialog';

import { useAuth } from '@/context/AuthContext';
import { useToggle } from '@/lib/hooks';
import type { User } from '@/lib/types';

export interface NavLink {
  href: string;
  label: string;
  /** Only the exact path counts (for /admin, which is the parent of other pages). */
  exact?: boolean;
}

export function navLinks(user: User): NavLink[] {
  if (user.role === 'ADMIN') {
    return [
      { href: '/admin', label: 'Dashboard', exact: true },
      { href: '/admin/services', label: 'Services' },
      { href: '/admin/bookings', label: 'Bookings' },
    ];
  }
  return [
    { href: '/services', label: 'Services' },
    { href: '/bookings', label: 'My Bookings' },
    { href: '/dashboard', label: 'My Dashboard' },
  ];
}

/** True when the current page is this link's section, e.g. /services/5 for /services. */
export function isActiveLink(pathname: string, link: NavLink): boolean {
  if (pathname === link.href) return true;
  return !link.exact && pathname.startsWith(`${link.href}/`);
}

function UserIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5 shrink-0 text-accent"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
    </svg>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-4 w-4 shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`}
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/**
 * Pill with the user's name that opens a dropdown with their details and Logout.
 * On small screens the page links live in the dropdown too (the navbar hides them).
 */
export default function UserMenu({ user }: { user: User }) {
  const { logout } = useAuth();
  const pathname = usePathname();
  const {
    isOpen: menuOpen,
    close: closeMenu,
    toggle: toggleMenu,
  } = useToggle();
  const confirm = useToggle();
  const [loggingOut, setLoggingOut] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Close on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
    function onMouseDown(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) closeMenu();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        closeMenu();
        buttonRef.current?.focus();
      }
    }
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen, closeMenu]);

  async function onLogout() {
    setLoggingOut(true);
    await logout();
  }

  function askToLogout() {
    closeMenu();
    confirm.open();
  }

  const roleLabel = user.role === 'ADMIN' ? 'Admin' : 'Customer';

  return (
    <div ref={ref} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggleMenu}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={`Account menu for ${user.name}`}
        className="flex items-center gap-2 rounded-full bg-surface-hover px-3 py-1 hover:bg-border focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <UserIcon />
        <span className="hidden max-w-40 truncate sm:inline">{user.name}</span>
        <Chevron open={menuOpen} />
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-surface p-2 shadow-md"
        >
          <div className="border-b border-border px-3 py-2">
            <p className="truncate font-semibold">{user.name}</p>
            <p className="truncate text-sm text-muted">{user.email}</p>
            <span className="mt-1 inline-block rounded-full bg-surface-hover px-2 py-0.5 text-sm">
              {roleLabel}
            </span>
          </div>

          {/* Page links: only here on small screens, in the navbar from md up */}
          <div className="border-b border-border py-1 md:hidden">
            {navLinks(user).map((link) => (
              <Link
                key={link.href}
                href={link.href}
                role="menuitem"
                onClick={closeMenu}
                aria-current={isActiveLink(pathname, link) ? 'page' : undefined}
                className={`block rounded-md px-3 py-2 hover:bg-surface-hover ${
                  isActiveLink(pathname, link)
                    ? 'bg-surface-hover font-semibold'
                    : ''
                }`}
              >
                {link.label}
              </Link>
            ))}
          </div>

          <div className="pt-1">
            <button
              type="button"
              role="menuitem"
              onClick={askToLogout}
              className="block w-full rounded-md px-3 py-2 text-left hover:bg-surface-hover"
            >
              Logout
            </button>
          </div>
        </div>
      )}

      {confirm.isOpen && (
        <ConfirmDialog
          title="Log out?"
          message="Are you sure you want to log out? You will need to log in again to access your account."
          busy={loggingOut}
          onCancel={confirm.close}
          actions={[{ label: 'Logout', onClick: onLogout }]}
        />
      )}
    </div>
  );
}
