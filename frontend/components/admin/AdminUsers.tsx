'use client';

import { useState } from 'react';

import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Pagination from '@/components/ui/Pagination';
import Select from '@/components/ui/Select';
import { listUsers } from '@/lib/admin';
import { formatDateTime } from '@/lib/bookings';
import { useDebouncedValue, usePagedList } from '@/lib/hooks';

const SORT_OPTIONS = [
  { value: 'created_at:desc', label: 'Newest first' },
  { value: 'created_at:asc', label: 'Oldest first' },
  { value: 'name:asc', label: 'Name (A to Z)' },
  { value: 'name:desc', label: 'Name (Z to A)' },
  { value: 'email:asc', label: 'Email (A to Z)' },
  { value: 'email:desc', label: 'Email (Z to A)' },
];

export default function AdminUsers() {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [role, setRole] = useState('');
  const [active, setActive] = useState('');
  const [sort, setSort] = useState('created_at:desc');
  const [pageNo, setPageNo] = useState(1);

  // Any filter change goes back to the first page
  function change(setter: (value: string) => void) {
    return (value: string) => {
      setter(value);
      setPageNo(1);
    };
  }

  const [sortBy, sortOrder] = sort.split(':');
  const params = new URLSearchParams({
    page: String(pageNo),
    limit: '10',
    sort_by: sortBy,
    sort_order: sortOrder,
  });
  if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
  if (role) params.set('role', role);
  if (active) params.set('is_active', active);

  const { page, error, loading, reload } = usePagedList(
    listUsers,
    `?${params.toString()}`,
  );
  const items = page?.data ?? [];
  const hasFilters = !!(debouncedSearch.trim() || role || active);

  return (
    <main className="mx-auto w-full max-w-6xl p-4">
      <div className="mb-4">
        <h1 className="text-3xl font-semibold">Users</h1>
        <p className="text-base text-muted">
          All registered users (read only).
        </p>
      </div>

      <Card className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label="Search"
          name="search"
          type="search"
          placeholder="Name or email"
          value={search}
          onChange={(e) => change(setSearch)(e.target.value)}
        />
        <Select
          label="Role"
          name="role"
          value={role}
          onChange={(e) => change(setRole)(e.target.value)}
          options={[
            { value: '', label: 'All roles' },
            { value: 'CUSTOMER', label: 'Customer' },
            { value: 'ADMIN', label: 'Admin' },
          ]}
        />
        <Select
          label="Status"
          name="is_active"
          value={active}
          onChange={(e) => change(setActive)(e.target.value)}
          options={[
            { value: '', label: 'All' },
            { value: 'true', label: 'Active' },
            { value: 'false', label: 'Inactive' },
          ]}
        />
        <Select
          label="Sort by"
          name="sort"
          value={sort}
          onChange={(e) => change(setSort)(e.target.value)}
          options={SORT_OPTIONS}
        />
      </Card>

      {error ? (
        <Card className="flex flex-col items-center gap-3 text-center">
          <p role="alert" className="text-base text-red-600">
            {error}
          </p>
          <Button type="button" className="sm:w-auto" onClick={reload}>
            Try again
          </Button>
        </Card>
      ) : loading && !page ? (
        <Card className="animate-pulse space-y-3" aria-busy="true">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="h-10 rounded bg-border" />
          ))}
        </Card>
      ) : items.length === 0 && !loading ? (
        <Card className="flex flex-col items-center gap-3 text-center">
          <p className="text-lg font-medium">No users found</p>
          {hasFilters && (
            <Button
              type="button"
              className="sm:w-auto"
              onClick={() => {
                setSearch('');
                setRole('');
                setActive('');
                setPageNo(1);
              }}
            >
              Clear filters
            </Button>
          )}
        </Card>
      ) : (
        <>
          <Card
            aria-busy={loading}
            className={`overflow-x-auto p-0 ${loading ? 'opacity-60' : ''}`}
          >
            <table className="w-full text-left text-base">
              <thead className="border-b border-border text-sm text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Bookings</th>
                  <th className="px-4 py-3 font-medium">Joined</th>
                </tr>
              </thead>
              <tbody>
                {items.map((u) => (
                  <tr
                    key={u.id}
                    className="border-b border-border last:border-0"
                  >
                    <td className="px-4 py-3 font-medium">{u.name}</td>
                    <td className="px-4 py-3 break-all">{u.email}</td>
                    <td className="px-4 py-3">
                      {u.role === 'ADMIN' ? 'Admin' : 'Customer'}
                    </td>
                    <td className="px-4 py-3">
                      {u.is_active ? 'Active' : 'Inactive'}
                    </td>
                    <td className="px-4 py-3">{u.bookings_count}</td>
                    <td className="px-4 py-3">
                      {formatDateTime(u.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {page && (
            <Pagination
              page={page.page}
              totalPages={page.total_pages}
              total={page.total}
              disabled={loading}
              onChange={setPageNo}
            />
          )}
        </>
      )}
    </main>
  );
}
