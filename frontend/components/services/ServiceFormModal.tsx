'use client';

import { useState, type FormEvent } from 'react';

import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Modal from '@/components/ui/Modal';
import Notice from '@/components/ui/Notice';
import { ApiRequestError } from '@/lib/api';
import { createService, updateService } from '@/lib/services';
import type { Service } from '@/lib/types';

type Field = 'name' | 'category' | 'description' | 'price' | 'duration_minutes';
type Errors = Partial<Record<Field, string>>;

interface Props {
  /** Edit this service, or create a new one when missing. */
  service?: Service;
  categories: string[];
  onClose: () => void;
  onSaved: (service: Service, message: string) => void;
}

export default function ServiceFormModal({
  service,
  categories,
  onClose,
  onSaved,
}: Props) {
  const [name, setName] = useState(service?.name ?? '');
  const [category, setCategory] = useState(service?.category ?? '');
  const [description, setDescription] = useState(service?.description ?? '');
  const [price, setPrice] = useState(service ? String(service.price) : '');
  const [duration, setDuration] = useState(
    service ? String(service.duration_minutes) : '',
  );
  const [isActive, setIsActive] = useState(service?.is_active ?? true);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function validate(): Errors {
    const next: Errors = {};
    if (!name.trim()) next.name = 'Name is required';
    else if (name.trim().length > 150) next.name = 'Name is too long (max 150)';
    if (!category.trim()) next.category = 'Category is required';
    else if (category.trim().length > 100)
      next.category = 'Category is too long (max 100)';
    const priceNumber = Number(price);
    if (!price.trim()) next.price = 'Price is required';
    else if (!Number.isFinite(priceNumber) || priceNumber <= 0)
      next.price = 'Price must be greater than 0';
    else if (!/^\d+(\.\d{1,2})?$/.test(price.trim()))
      next.price = 'Use at most 2 decimal places';
    const durationNumber = Number(duration);
    if (!duration.trim()) next.duration_minutes = 'Duration is required';
    else if (!Number.isInteger(durationNumber) || durationNumber <= 0)
      next.duration_minutes = 'Duration must be a whole number above 0';
    return next;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const input = {
      name: name.trim(),
      category: category.trim(),
      description: description.trim() || null,
      price: Number(price),
      duration_minutes: Number(duration),
      is_active: isActive,
    };
    setSubmitting(true);
    try {
      const res = service
        ? await updateService(service.id, input)
        : await createService(input);
      onSaved(res.data, res.message);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        const fields = err.fieldErrors as Errors;
        if (err.code === 'SERVICE_ALREADY_EXISTS') fields.name = err.message;
        setErrors(fields);
        setFormError(err.message);
      } else {
        setFormError('Something went wrong');
      }
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={service ? 'Edit service' : 'Add service'}
      onClose={onClose}
      busy={submitting}
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && <Notice kind="error">{formError}</Notice>}
        <Input
          label="Name"
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
          autoFocus
        />
        <Input
          label="Category"
          name="category"
          list="service-categories"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          error={errors.category}
        />
        <datalist id="service-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <div className="flex flex-col gap-1">
          <label htmlFor="description" className="text-base font-medium">
            Description (optional)
          </label>
          <textarea
            id="description"
            name="description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="rounded-md border border-border bg-transparent px-3 py-2 text-base outline-none focus:ring-2 focus:ring-accent"
          />
          {errors.description && (
            <p role="alert" className="text-sm text-red-600">
              {errors.description}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Price"
            name="price"
            type="number"
            inputMode="decimal"
            step="0.01"
            min={0}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            error={errors.price}
          />
          <Input
            label="Duration (minutes)"
            name="duration_minutes"
            type="number"
            inputMode="numeric"
            step="1"
            min={1}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            error={errors.duration_minutes}
          />
        </div>
        <label className="flex items-center gap-2 text-base">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-4 w-4 accent-accent"
          />
          Available to customers
        </label>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            className="w-auto!"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" className="w-auto!" loading={submitting}>
            {service ? 'Save changes' : 'Create service'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
