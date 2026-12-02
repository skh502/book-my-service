'use client';

import { useState } from 'react';

import ServiceFormModal from '@/components/services/ServiceFormModal';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Input from '@/components/ui/Input';
import Notice from '@/components/ui/Notice';
import Pagination from '@/components/ui/Pagination';
import Select from '@/components/ui/Select';
import {
  errorMessage,
  useCategories,
  useDebouncedValue,
  useServiceList,
} from '@/lib/hooks';
import {
  DEFAULT_QUERY,
  deleteService,
  formatDuration,
  formatPrice,
  toQueryString,
  updateService,
} from '@/lib/services';
import type { Service, ServiceStatusFilter } from '@/lib/types';

type Dialog =
  | { kind: 'form'; service?: Service }
  | { kind: 'toggle'; service: Service }
  | { kind: 'delete'; service: Service };

const STATUS_OPTIONS: { value: ServiceStatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-sm ${
        active ? 'bg-accent/10 text-accent-hover' : 'bg-red-500/10 text-red-700'
      }`}
    >
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

export default function AdminServicesPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState<ServiceStatusFilter>('all');
  const [pageNumber, setPageNumber] = useState(1);
  const debouncedSearch = useDebouncedValue(search);

  const [categoryRefresh, setCategoryRefresh] = useState(0);
  const categories = useCategories(categoryRefresh);

  const query = {
    ...DEFAULT_QUERY,
    limit: 10,
    search: debouncedSearch,
    category,
    status,
    page: pageNumber,
  };
  const { page, error, loading, reload, replaceItem } = useServiceList(
    toQueryString(query, true),
  );

  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [dialogError, setDialogError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  function changeFilter(apply: () => void) {
    apply();
    setPageNumber(1);
  }

  function closeDialog() {
    setDialog(null);
    setDialogError('');
  }

  /** Run a dialog action. `removesRow`: the row leaves the current filter. */
  async function run(
    action: () => Promise<{ message: string; data: Service | null }>,
    removesRow: boolean,
  ) {
    setBusy(true);
    setDialogError('');
    try {
      const res = await action();
      if (res.data) replaceItem(res.data);
      setNotice({ kind: 'success', text: res.message });
      closeDialog();
      setCategoryRefresh((n) => n + 1);
      // Removing the only row of a later page: go back one page (this reloads)
      if (removesRow && items.length === 1 && pageNumber > 1) {
        setPageNumber((n) => n - 1);
      } else {
        reload();
      }
    } catch (err) {
      setDialogError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const items = page?.data ?? [];
  const showSkeleton = loading && !page;
  const filtered = !!(debouncedSearch.trim() || category || status !== 'all');

  return (
    <main className="mx-auto w-full max-w-5xl p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Manage services</h1>
          <p className="text-base text-muted">
            Add, edit and deactivate the services customers can book.
          </p>
        </div>
        <Button
          type="button"
          className="w-auto!"
          onClick={() => setDialog({ kind: 'form' })}
        >
          Add service
        </Button>
      </div>

      {notice && (
        <div className="mb-4">
          <Notice kind={notice.kind} onDismiss={() => setNotice(null)}>
            {notice.text}
          </Notice>
        </div>
      )}

      <Card className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Input
          label="Search"
          name="search"
          type="search"
          placeholder="Search services"
          value={search}
          onChange={(e) => changeFilter(() => setSearch(e.target.value))}
        />
        <Select
          label="Category"
          name="category"
          value={category}
          onChange={(e) => changeFilter(() => setCategory(e.target.value))}
          options={[
            { value: '', label: 'All categories' },
            ...categories.map((c) => ({ value: c, label: c })),
          ]}
        />
        <Select
          label="Status"
          name="status"
          value={status}
          onChange={(e) =>
            changeFilter(() => setStatus(e.target.value as ServiceStatusFilter))
          }
          options={STATUS_OPTIONS}
        />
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
        <Card className="animate-pulse space-y-3" aria-busy="true">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="h-8 rounded bg-border" />
          ))}
        </Card>
      ) : items.length === 0 && !loading ? (
        <Card className="flex flex-col items-center gap-3 text-center">
          <p className="text-lg font-medium">No services found</p>
          <p className="text-base text-muted">
            {filtered
              ? 'Try changing your filters.'
              : 'Add your first service to get started.'}
          </p>
          {filtered ? (
            <Button
              type="button"
              className="w-auto!"
              onClick={() => {
                setSearch('');
                setCategory('');
                setStatus('all');
                setPageNumber(1);
              }}
            >
              Clear filters
            </Button>
          ) : (
            <Button
              type="button"
              className="w-auto!"
              onClick={() => setDialog({ kind: 'form' })}
            >
              Add service
            </Button>
          )}
        </Card>
      ) : (
        <>
          <Card
            aria-busy={loading}
            className={`overflow-x-auto p-0 ${loading ? 'opacity-60' : ''}`}
          >
            <table className="w-full min-w-[40rem] text-left text-base">
              <thead className="border-b border-border text-sm text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Price</th>
                  <th className="px-4 py-3 font-medium">Duration</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((service) => (
                  <tr
                    key={service.id}
                    className="border-b border-border last:border-0"
                  >
                    <td className="px-4 py-3 font-medium">{service.name}</td>
                    <td className="px-4 py-3">{service.category}</td>
                    <td className="px-4 py-3">{formatPrice(service.price)}</td>
                    <td className="px-4 py-3">
                      {formatDuration(service.duration_minutes)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge active={service.is_active} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-auto! px-3! py-1!"
                          disabled={busy}
                          onClick={() => setDialog({ kind: 'form', service })}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-auto! px-3! py-1!"
                          disabled={busy}
                          onClick={() => setDialog({ kind: 'toggle', service })}
                        >
                          {service.is_active ? 'Deactivate' : 'Activate'}
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-auto! px-3! py-1! text-red-700!"
                          disabled={busy}
                          onClick={() => setDialog({ kind: 'delete', service })}
                        >
                          Delete
                        </Button>
                      </div>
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
              onChange={setPageNumber}
            />
          )}
        </>
      )}

      {dialog?.kind === 'form' && (
        <ServiceFormModal
          service={dialog.service}
          categories={categories}
          onClose={closeDialog}
          onSaved={(service, message) => {
            replaceItem(service);
            setNotice({ kind: 'success', text: message });
            closeDialog();
            reload();
            setCategoryRefresh((n) => n + 1);
          }}
        />
      )}

      {dialog?.kind === 'toggle' && (
        <ConfirmDialog
          title={
            dialog.service.is_active
              ? 'Deactivate service?'
              : 'Activate service?'
          }
          message={
            dialog.service.is_active
              ? `"${dialog.service.name}" will be hidden from customers. Existing bookings are not affected.`
              : `"${dialog.service.name}" will be visible to customers again.`
          }
          error={dialogError}
          busy={busy}
          onCancel={closeDialog}
          actions={[
            {
              label: dialog.service.is_active ? 'Deactivate' : 'Activate',
              onClick: () =>
                run(
                  () =>
                    updateService(dialog.service.id, {
                      is_active: !dialog.service.is_active,
                    }),
                  status !== 'all',
                ),
            },
          ]}
        />
      )}

      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title="Delete service?"
          message={`Deactivating "${dialog.service.name}" hides it from customers and keeps booking history. Deleting permanently removes it and only works if it was never booked.`}
          error={dialogError}
          busy={busy}
          onCancel={closeDialog}
          actions={[
            {
              label: 'Delete permanently',
              variant: 'secondary',
              onClick: () =>
                run(() => deleteService(dialog.service.id, true), true),
            },
            {
              label: 'Deactivate',
              onClick: () =>
                run(
                  () => deleteService(dialog.service.id),
                  status === 'active',
                ),
            },
          ]}
        />
      )}
    </main>
  );
}
