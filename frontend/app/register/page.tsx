'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import GuestRoute from '@/components/GuestRoute';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import { dashboardPath, useAuth } from '@/context/AuthContext';
import { api, ApiRequestError } from '@/lib/api';
import type { User } from '@/lib/types';
import { EMAIL_RE, MIN_PASSWORD_LENGTH } from '@/lib/validation';

type Field = 'name' | 'email' | 'password' | 'confirmPassword';
type Errors = Partial<Record<Field, string>>;

function RegisterForm() {
  const router = useRouter();
  const { login } = useAuth();
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const set = (field: Field) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  function validate(): Errors {
    const next: Errors = {};
    if (!form.name.trim()) next.name = 'Name is required';
    if (!form.email.trim()) next.email = 'Email is required';
    else if (!EMAIL_RE.test(form.email.trim()))
      next.email = 'Enter a valid email';
    if (!form.password) next.password = 'Password is required';
    else if (form.password.length < MIN_PASSWORD_LENGTH)
      next.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
    if (!form.confirmPassword)
      next.confirmPassword = 'Please confirm your password';
    else if (form.confirmPassword !== form.password)
      next.confirmPassword = 'Passwords do not match';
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
      await api.post<User>('/auth/register', {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      const user = await login(form.email.trim(), form.password);
      router.replace(dashboardPath(user.role));
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrors(err.fieldErrors as Errors);
        setFormError(err.message);
      } else {
        setFormError('Something went wrong');
      }
      setSubmitting(false);
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <Card className="w-full max-w-md">
        <h1 className="mb-4 text-3xl font-semibold">Create account</h1>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {formError && (
            <p role="alert" className="rounded-md bg-red-100 p-2 text-red-700">
              {formError}
            </p>
          )}
          <Input
            label="Name"
            name="name"
            autoComplete="name"
            value={form.name}
            onChange={set('name')}
            error={errors.name}
          />
          <Input
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={set('email')}
            error={errors.email}
          />
          <Input
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            value={form.password}
            onChange={set('password')}
            error={errors.password}
          />
          <Input
            label="Confirm password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            value={form.confirmPassword}
            onChange={set('confirmPassword')}
            error={errors.confirmPassword}
          />
          <Button type="submit" loading={submitting}>
            Register
          </Button>
        </form>
        <p className="mt-4 text-center text-base">
          Already have an account?{' '}
          <Link href="/login" className="text-accent hover:underline">
            Login
          </Link>
        </p>
      </Card>
    </main>
  );
}

export default function RegisterPage() {
  return (
    <GuestRoute>
      <RegisterForm />
    </GuestRoute>
  );
}
