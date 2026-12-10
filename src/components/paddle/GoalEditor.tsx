'use client';

import { useState } from 'react';
import { useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/errors';

export function GoalEditor({ eventId, goal }: { eventId: Id<'events'>; goal: number | null }) {
  const setGoal = useMutation(api.pledges.setGoal);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  if (!open) {
    return (
      <Button
        variant="outline"
        onClick={() => {
          setValue(goal ? String(goal) : '');
          setError('');
          setOpen(true);
        }}
      >
        <Target /> {goal ? 'Change goal' : 'Set a goal'}
      </Button>
    );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = value.trim() === '' ? null : Number(value.replace(/[$,\s]/g, ''));
    try {
      await setGoal({ eventId, goal: n });
      setOpen(false);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <form onSubmit={save} className="flex flex-wrap items-center gap-2">
      <Input
        autoFocus
        inputMode="numeric"
        placeholder="Goal in dollars (blank for none)"
        aria-label="Paddle raise goal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="w-56"
      />
      <Button type="submit">Save</Button>
      <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
        Cancel
      </Button>
      {error && <p className="w-full text-sm text-destructive">{error}</p>}
    </form>
  );
}
