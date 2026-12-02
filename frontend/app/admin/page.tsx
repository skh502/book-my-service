'use client';

import Card from '@/components/ui/Card';
import { useAuth } from '@/context/AuthContext';

export default function AdminDashboardPage() {
  const { user } = useAuth();
  return (
    <main className="mx-auto w-full max-w-5xl p-4">
      <Card>
        <h1 className="text-3xl font-semibold">Admin Dashboard</h1>
        <p className="mt-2 text-base text-muted">
          Welcome, {user?.name}. Admin tools will appear here in a later step.
        </p>
      </Card>
    </main>
  );
}
