'use client';

import { useCallback, useEffect, useState } from 'react';

import { ApiRequestError } from '@/lib/api';
import { listMyBookings } from '@/lib/bookings';
import { listCategories, listServices } from '@/lib/services';
import type { Booking, PaginatedResponse, Service } from '@/lib/types';

export function useDebouncedValue<T>(value: T, delay = 400): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Open/closed state for menus, dialogs and similar. The functions are stable. */
export function useToggle(initial = false) {
  const [isOpen, setIsOpen] = useState(initial);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  const toggle = useCallback(() => setIsOpen((value) => !value), []);
  return { isOpen, open, close, toggle };
}

export function errorMessage(err: unknown): string {
  return err instanceof ApiRequestError ? err.message : 'Something went wrong';
}

interface Result<T> {
  key: string;
  data?: T;
  error?: string;
}

/**
 * Load the service list for an API query string.
 * Keeps showing the previous page while the next one loads.
 */
export function useServiceList(queryString: string) {
  const [reloads, setReloads] = useState(0);
  const key = `${queryString}#${reloads}`;
  const [result, setResult] = useState<Result<PaginatedResponse<Service>>>({
    key: '',
  });

  useEffect(() => {
    let cancelled = false;
    listServices(queryString)
      .then((data) => {
        if (!cancelled) setResult({ key, data });
      })
      .catch((err) => {
        if (!cancelled) setResult({ key, error: errorMessage(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [queryString, key]);

  const current = result.key === key;
  const reload = useCallback(() => setReloads((n) => n + 1), []);

  /** Swap one row in place, for an instant update after an edit. */
  const replaceItem = useCallback((service: Service) => {
    setResult((prev) =>
      prev.data
        ? {
            ...prev,
            data: {
              ...prev.data,
              data: prev.data.data.map((s) =>
                s.id === service.id ? service : s,
              ),
            },
          }
        : prev,
    );
  }, []);

  return {
    page: result.data,
    // An error only counts for the request that failed
    error: current ? result.error : undefined,
    loading: !current,
    reload,
    replaceItem,
  };
}

/** Category names for the filter dropdowns. Fails quietly (empty list). */
export function useCategories(refreshKey = 0) {
  const [categories, setCategories] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    listCategories()
      .then((list) => {
        if (!cancelled) setCategories(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);
  return categories;
}

/**
 * Load the customer's bookings for an API query string.
 * Keeps showing the previous page while the next one loads.
 */
export function useBookingList(queryString: string) {
  const [reloads, setReloads] = useState(0);
  const key = `${queryString}#${reloads}`;
  const [result, setResult] = useState<Result<PaginatedResponse<Booking>>>({
    key: '',
  });

  useEffect(() => {
    let cancelled = false;
    listMyBookings(queryString)
      .then((data) => {
        if (!cancelled) setResult({ key, data });
      })
      .catch((err) => {
        if (!cancelled) setResult({ key, error: errorMessage(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [queryString, key]);

  const current = result.key === key;
  const reload = useCallback(() => setReloads((n) => n + 1), []);

  /** Swap one row in place, for an instant update after a cancel. */
  const replaceItem = useCallback((booking: Booking) => {
    setResult((prev) =>
      prev.data
        ? {
            ...prev,
            data: {
              ...prev.data,
              data: prev.data.data.map((b) =>
                b.id === booking.id ? booking : b,
              ),
            },
          }
        : prev,
    );
  }, []);

  return {
    page: result.data,
    // An error only counts for the request that failed
    error: current ? result.error : undefined,
    loading: !current,
    reload,
    replaceItem,
  };
}

/**
 * Load any paginated list for an API query string.
 * Keeps showing the previous page while the next one loads.
 */
export function usePagedList<T extends { id: number }>(
  fetcher: (queryString: string) => Promise<PaginatedResponse<T>>,
  queryString: string,
) {
  const [reloads, setReloads] = useState(0);
  const key = `${queryString}#${reloads}`;
  const [result, setResult] = useState<Result<PaginatedResponse<T>>>({
    key: '',
  });

  useEffect(() => {
    let cancelled = false;
    fetcher(queryString)
      .then((data) => {
        if (!cancelled) setResult({ key, data });
      })
      .catch((err) => {
        if (!cancelled) setResult({ key, error: errorMessage(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [fetcher, queryString, key]);

  const current = result.key === key;
  const reload = useCallback(() => setReloads((n) => n + 1), []);

  /** Swap one row in place, for an instant update after a change. */
  const replaceItem = useCallback((item: T) => {
    setResult((prev) =>
      prev.data
        ? {
            ...prev,
            data: {
              ...prev.data,
              data: prev.data.data.map((i) => (i.id === item.id ? item : i)),
            },
          }
        : prev,
    );
  }, []);

  return {
    page: result.data,
    // An error only counts for the request that failed
    error: current ? result.error : undefined,
    loading: !current,
    reload,
    replaceItem,
  };
}

/** Load one thing once, with a way to try again. `fetcher` must be a stable function. */
export function useFetch<T>(fetcher: () => Promise<T>) {
  const [reloads, setReloads] = useState(0);
  const [result, setResult] = useState<Result<T>>({ key: '' });
  const key = String(reloads);

  useEffect(() => {
    let cancelled = false;
    fetcher()
      .then((data) => {
        if (!cancelled) setResult({ key, data });
      })
      .catch((err) => {
        if (!cancelled) setResult({ key, error: errorMessage(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [fetcher, key]);

  const reload = useCallback(() => setReloads((n) => n + 1), []);
  const current = result.key === key;
  return {
    data: result.data,
    error: current ? result.error : undefined,
    loading: !current,
    reload,
  };
}
