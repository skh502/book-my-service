'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';

import ProtectedRoute, { FullPageLoader } from '@/components/ProtectedRoute';
import ServiceCard, {
  ServiceCardSkeleton,
} from '@/components/services/ServiceCard';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Pagination from '@/components/ui/Pagination';
import Select from '@/components/ui/Select';
import { useCategories, useDebouncedValue, useServiceList } from '@/lib/hooks';
import {
  DEFAULT_QUERY,
  SORT_OPTIONS,
  hasActiveFilters,
  parseQuery,
  toQueryString,
} from '@/lib/services';
import type { ServiceQuery } from '@/lib/types';

function ServicesContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // The URL is the source of truth for filters and the page
  const query = useMemo(() => parseQuery(searchParams), [searchParams]);

  const [search, setSearch] = useState(query.search);
  const [minPrice, setMinPrice] = useState(query.min_price);
  const [maxPrice, setMaxPrice] = useState(query.max_price);
  const debouncedSearch = useDebouncedValue(search);
  const debouncedMin = useDebouncedValue(minPrice);
  const debouncedMax = useDebouncedValue(maxPrice);

  const priceError =
    minPrice && maxPrice && Number(minPrice) > Number(maxPrice)
      ? 'Minimum price must not exceed the maximum'
      : '';

  function update(patch: Partial<ServiceQuery>) {
    // Any filter change goes back to the first page
    const next = { ...query, page: 1, ...patch };
    router.replace(`${pathname}${toQueryString(next)}`, { scroll: false });
  }

  // Typed values reach the URL after a short pause
  useEffect(() => {
    if (priceError) return;
    if (
      debouncedSearch !== query.search ||
      debouncedMin !== query.min_price ||
      debouncedMax !== query.max_price
    ) {
      update({
        search: debouncedSearch,
        min_price: debouncedMin,
        max_price: debouncedMax,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, debouncedMin, debouncedMax]);

  // Back/forward or "clear filters" changed the URL: refresh the inputs
  const [synced, setSynced] = useState({
    search: query.search,
    min: query.min_price,
    max: query.max_price,
  });
  if (
    synced.search !== query.search ||
    synced.min !== query.min_price ||
    synced.max !== query.max_price
  ) {
    setSynced({
      search: query.search,
      min: query.min_price,
      max: query.max_price,
    });
    setSearch(query.search);
    setMinPrice(query.min_price);
    setMaxPrice(query.max_price);
  }

  const categories = useCategories();
  const { page, error, loading, reload } = useServiceList(
    toQueryString(query, true),
  );

  function clearFilters() {
    router.replace(
      `${pathname}${toQueryString({ ...DEFAULT_QUERY, sort_by: query.sort_by, sort_order: query.sort_order })}`,
      { scroll: false },
    );
  }

  const items = page?.data ?? [];
  const showSkeleton = loading && !page;
  const sortValue = `${query.sort_by}:${query.sort_order}`;

  return (
    <main className="mx-auto w-full max-w-5xl p-4">
      <h1 className="mb-1 text-3xl font-semibold">Services</h1>
      <p className="mb-4 text-base text-muted">
        Browse our services and book the one you need.
      </p>

      <Card className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label="Search"
          name="search"
          type="search"
          placeholder="Search services"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          label="Category"
          name="category"
          value={query.category}
          onChange={(e) => update({ category: e.target.value })}
          options={[
            { value: '', label: 'All categories' },
            ...categories.map((c) => ({ value: c, label: c })),
            // Keep a category from the URL selectable even if it has no services
            ...(query.category &&
            !categories.some(
              (c) => c.toLowerCase() === query.category.toLowerCase(),
            )
              ? [{ value: query.category, label: query.category }]
              : []),
          ]}
        />
        <Select
          label="Sort by"
          name="sort"
          value={sortValue}
          onChange={(e) => {
            const option = SORT_OPTIONS.find((o) => o.value === e.target.value);
            if (option)
              update({
                sort_by: option.sort_by,
                sort_order: option.sort_order,
              });
          }}
          options={SORT_OPTIONS.map((o) => ({
            value: o.value,
            label: o.label,
          }))}
        />
        <div className="grid grid-cols-2 gap-2">
          <Input
            label="Min price"
            name="min_price"
            type="number"
            min={0}
            inputMode="decimal"
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
          />
          <Input
            label="Max price"
            name="max_price"
            type="number"
            min={0}
            inputMode="decimal"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
          />
        </div>
        {priceError && (
          <p
            role="alert"
            className="text-sm text-red-600 sm:col-span-2 lg:col-span-4"
          >
            {priceError}
          </p>
        )}
      </Card>

      {error ? (
        <Card className="flex flex-col items-center gap-3 text-center">
          <p role="alert" className="text-base text-red-600">
            {error}
          </p>
          <Button type="button" className="w-auto!" onClick={reload}>
            Try again
          </Button>
        </Card>
      ) : showSkeleton ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <ServiceCardSkeleton key={i} />
          ))}
        </div>
      ) : items.length === 0 && !loading ? (
        <Card className="flex flex-col items-center gap-3 text-center">
          <p className="text-lg font-medium">No services found</p>
          <p className="text-base text-muted">
            {hasActiveFilters(query)
              ? 'Try changing or clearing your filters.'
              : 'There are no services available right now.'}
          </p>
          {hasActiveFilters(query) ? (
            <Button type="button" className="w-auto!" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : (
            query.page > 1 && (
              <Button
                type="button"
                className="w-auto!"
                onClick={() => update({ page: 1 })}
              >
                Back to the first page
              </Button>
            )
          )}
        </Card>
      ) : (
        <>
          <div
            aria-busy={loading}
            className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 ${loading ? 'opacity-60' : ''}`}
          >
            {items.map((service) => (
              <ServiceCard key={service.id} service={service} />
            ))}
          </div>
          {page && (
            <Pagination
              page={page.page}
              totalPages={page.total_pages}
              total={page.total}
              disabled={loading}
              onChange={(next) => update({ page: next })}
            />
          )}
        </>
      )}
    </main>
  );
}

export default function ServicesPage() {
  return (
    <ProtectedRoute>
      <Suspense fallback={<FullPageLoader />}>
        <ServicesContent />
      </Suspense>
    </ProtectedRoute>
  );
}
