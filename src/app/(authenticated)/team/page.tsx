'use client';

import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const ROLES = ['Admin', 'EventCoordinator', 'Coordinator', 'Volunteer', 'Registrant'] as const;
type Role = (typeof ROLES)[number];

export default function TeamPage() {
  const me = useQuery(api.users.getCurrentUser);
  const users = useQuery(api.users.list, me?.role === 'Admin' ? {} : 'skip');
  const updateAccess = useMutation(api.users.updateAccess);

  if (me === undefined) return null;
  if (me?.role !== 'Admin') {
    return <div className="p-6 text-sm text-muted-foreground">Only admins can manage the team.</div>;
  }

  const setRole = (userId: Id<'users'>, role: Role) =>
    updateAccess({ userId, role }).catch((e) => alert(e.message));
  const toggleActive = (userId: Id<'users'>, isActive: boolean) =>
    updateAccess({ userId, isActive }).catch((e) => alert(e.message));

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Team</h1>
        <p className="text-sm text-muted-foreground">
          New sign-ups start as Registrants. Give staff a role here to let them manage events.
        </p>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Access</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(users ?? []).map((u) => {
            const isMe = u._id === me._id;
            const active = u.isActive !== false;
            return (
              <TableRow key={u._id}>
                <TableCell>{[u.firstName, u.lastName].filter(Boolean).join(' ') || u.name || '—'}</TableCell>
                <TableCell>{u.email}</TableCell>
                <TableCell>
                  {isMe ? (
                    u.role
                  ) : (
                    <select
                      className="rounded-md border border-input bg-background px-2 py-1 text-sm"
                      value={u.role}
                      onChange={(e) => setRole(u._id, e.target.value as Role)}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  )}
                </TableCell>
                <TableCell>
                  {isMe ? (
                    'You'
                  ) : (
                    <Button
                      variant={active ? 'outline' : 'default'}
                      size="sm"
                      onClick={() => toggleActive(u._id, !active)}
                    >
                      {active ? 'Deactivate' : 'Activate'}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
