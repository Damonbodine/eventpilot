'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useUser, UserButton } from '@clerk/nextjs';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { AppSidebar } from '@/components/layout/AppSidebar';
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';
function AuthSyncInner({ children }: { children: React.ReactNode }) {
  const { user, isLoaded } = useUser();
  const upsertUser = useMutation(api.users.upsertUser);
  const currentUser = useQuery(api.users.getCurrentUser);

  useEffect(() => {
    if (isLoaded && user) {
      upsertUser({}).catch(console.error);
    }
  }, [isLoaded, user, upsertUser]);

  if (!isLoaded || (user && currentUser === undefined)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-muted-foreground text-sm">Loading...</div>
      </div>
    );
  }

  const isStaff =
    currentUser &&
    currentUser.isActive !== false &&
    currentUser.role !== 'Registrant';

  if (currentUser && !isStaff) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center">
        <h1 className="text-xl font-semibold text-foreground">Waiting for staff access</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          You&apos;re signed in. An admin needs to give your account a staff role before you can manage events.
        </p>
        <div className="flex items-center gap-4">
          <Link href="/browse" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
            Browse public events
          </Link>
          <UserButton />
        </div>
      </div>
    );
  }

  return (
    <SidebarProvider>
      <AppSidebar currentUser={currentUser ?? null} />
      <SidebarInset>
        <main className="flex-1 overflow-auto">
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}

export default function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthSyncInner>{children}</AuthSyncInner>
  );
}
