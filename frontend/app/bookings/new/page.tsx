'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';

import ProtectedRoute, { FullPageLoader } from '@/components/ProtectedRoute';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Notice from '@/components/ui/Notice';
import { ApiRequestError } from '@/lib/api';
import {
  combineDateTime,
  createBooking,
  toOffsetISO,
  todayLocal,
} from '@/lib/bookings';
import { errorMessage } from '@/lib/hooks';
import { formatDuration, formatPrice, getService } from '@/lib/services';
import type { Service } from '@/lib/types';

type Field = 'date' | 'time' | 'address' | 'contact_phone' | 'notes';
type Errors = Partial<Record<Field, string>>;

type Loaded =
  | { id: string; status: 'ready'; service: Service }
  | { id: string; status: 'not-found' }
  | { id: string; status: 'error'; message: string };

const PHONE_CHARS = /^\+?[\d\s\-()]+$/;

function NotFoundCard({ message }: { message: string }) {
  return (
    <Card className="flex flex-col items-center gap-3 text-center">
      <h1 className="text-2xl font-semibold">Service not available</h1>
      <p className="text-base text-muted">{message}</p>
      <Link
        href="/services"
        className="rounded-md bg-accent px-4 py-2 font-semibold text-accent-text hover:bg-accent-hover"
      >
        Browse services
      </Link>
    </Card>
  );
}

function BookingForm({ service }: { service: Service }) {
  const router = useRouter();
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function validate(): Errors {
    const next: Errors = {};
    if (!date) next.date = 'Date is required';
    if (!time) next.time = 'Time is required';
    if (date && time) {
      const when = combineDateTime(date, time);
      if (Number.isNaN(when.getTime()))
        next.time = 'Enter a valid date and time';
      else if (when.getTime() <= Date.now())
        next.time = 'Pick a date and time in the future';
    }
    const addressValue = address.trim();
    if (!addressValue) next.address = 'Address is required';
    else if (addressValue.length < 5)
      next.address = 'Address must be at least 5 characters';
    else if (addressValue.length > 255)
      next.address = 'Address is too long (max 255)';
    const phoneValue = phone.trim();
    if (phoneValue) {
      const digits = phoneValue.replace(/\D/g, '').length;
      if (!PHONE_CHARS.test(phoneValue) || digits < 7 || digits > 15)
        next.contact_phone = 'Enter a valid phone number';
    }
    if (notes.length > 1000) next.notes = 'Notes are too long (max 1000)';
    return next;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      await createBooking({
        service_id: service.id,
        scheduled_at: toOffsetISO(combineDateTime(date, time)),
        address: address.trim(),
        contact_phone: phone.trim() || null,
        notes: notes.trim() || null,
      });
      router.replace('/bookings?created=1');
    } catch (err) {
      if (err instanceof ApiRequestError) {
        // Keep everything the customer typed so they can just pick another time
        const fields = err.fieldErrors;
        const next: Errors = {
          address: fields.address,
          contact_phone: fields.contact_phone,
          notes: fields.notes,
          time: fields.scheduled_at,
        };
        if (err.code === 'SLOT_ALREADY_BOOKED') {
          next.time = 'This slot is taken. Choose another time.';
        } else if (err.code === 'BOOKING_TIME_IN_PAST') {
          next.time = err.message;
        }
        setErrors(next);
        setFormError(err.message);
      } else {
        setFormError(errorMessage(err));
      }
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {formError && <Notice kind="error">{formError}</Notice>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Date"
          name="date"
          type="date"
          min={todayLocal()}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          error={errors.date}
        />
        <Input
          label="Time"
          name="time"
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          error={errors.time}
        />
      </div>
      <Input
        label="Address"
        name="address"
        autoComplete="street-address"
        placeholder="Where should we come?"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        error={errors.address}
      />
      <Input
        label="Contact phone (optional)"
        name="contact_phone"
        type="tel"
        autoComplete="tel"
        placeholder="9800000000"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        error={errors.contact_phone}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor="notes" className="text-base font-medium">
          Notes (optional)
        </label>
        <textarea
          id="notes"
          name="notes"
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          aria-invalid={!!errors.notes}
          className={`rounded-md border bg-transparent px-3 py-2 text-base outline-none focus:ring-2 focus:ring-accent ${
            errors.notes ? 'border-red-500' : 'border-border'
          }`}
        />
        <p className="text-right text-sm text-muted">{notes.length} / 1000</p>
        {errors.notes && (
          <p role="alert" className="text-sm text-red-600">
            {errors.notes}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-border pt-4">
        <span className="text-base text-muted">Total to pay</span>
        <span className="text-2xl font-semibold">
          {formatPrice(service.price)}
        </span>
      </div>
      <Button type="submit" loading={submitting}>
        Confirm booking
      </Button>
    </form>
  );
}

function NewBookingContent() {
  const searchParams = useSearchParams();
  const serviceId = searchParams.get('serviceId');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    if (!serviceId) return;
    let cancelled = false;
    getService(serviceId)
      .then((service) => {
        if (!cancelled) setLoaded({ id: serviceId, status: 'ready', service });
      })
      .catch((err) => {
        if (cancelled) return;
        // A customer gets 404 for an inactive service, and 422 for a bad id
        const missing =
          err instanceof ApiRequestError &&
          (err.status === 404 || err.status === 422);
        setLoaded(
          missing
            ? { id: serviceId, status: 'not-found' }
            : { id: serviceId, status: 'error', message: errorMessage(err) },
        );
      });
    return () => {
      cancelled = true;
    };
  }, [serviceId, reloads]);

  // Ignore a result that belongs to a different service id
  const current = loaded && loaded.id === serviceId ? loaded : null;

  return (
    <main className="mx-auto w-full max-w-3xl p-4">
      <div className="mb-4">
        <Link
          href="/services"
          className="text-base text-accent hover:underline"
        >
          &larr; Back to services
        </Link>
      </div>
      <h1 className="mb-4 text-3xl font-semibold">Book a service</h1>

      {!serviceId ? (
        <NotFoundCard message="Choose a service first, then press Book now." />
      ) : !current ? (
        <Card className="animate-pulse space-y-3" aria-busy="true">
          <div className="h-6 w-1/2 rounded bg-border" />
          <div className="h-4 w-full rounded bg-border" />
          <div className="h-4 w-2/3 rounded bg-border" />
        </Card>
      ) : current.status === 'not-found' ? (
        <NotFoundCard message="This service does not exist or is no longer available." />
      ) : current.status === 'error' ? (
        <Card className="flex flex-col items-center gap-3 text-center">
          <p role="alert" className="text-base text-red-600">
            {current.message}
          </p>
          <Button
            type="button"
            className="sm:w-auto"
            onClick={() => {
              setLoaded(null);
              setReloads((n) => n + 1);
            }}
          >
            Try again
          </Button>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-2">
            <span className="w-fit rounded-full border border-border px-2 py-0.5 text-sm text-muted">
              {current.service.category}
            </span>
            <h2 className="text-xl font-semibold">{current.service.name}</h2>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-base">
              <span>
                <span className="text-muted">Price: </span>
                <strong>{formatPrice(current.service.price)}</strong>
              </span>
              <span>
                <span className="text-muted">Duration: </span>
                <strong>
                  {formatDuration(current.service.duration_minutes)}
                </strong>
              </span>
            </div>
          </Card>
          <Card>
            <BookingForm service={current.service} />
          </Card>
        </div>
      )}
    </main>
  );
}

export default function NewBookingPage() {
  return (
    // Customers only: an admin is sent to the admin dashboard
    <ProtectedRoute roles={['CUSTOMER']}>
      <Suspense fallback={<FullPageLoader />}>
        <NewBookingContent />
      </Suspense>
    </ProtectedRoute>
  );
}
