import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ToastProvider } from '../../context/ToastContext';
import { LocalDemoAdapter } from '../../services/localDemoAdapter';
import { KidChoresView } from './KidChoresView';

function KidHarness() {
  const [adapter] = useState(() => new LocalDemoAdapter({ persistToStorage: false }));
  const [data, setData] = useState(() => adapter.getDocSnapshot().data);

  return (
    <ToastProvider>
      <KidChoresView
        data={data}
        kidId="leo"
        adapter={
          new Proxy(adapter, {
            get(target, prop) {
              const value = Reflect.get(target, prop);
              if (typeof value !== 'function') return value;
              return async (...args: unknown[]) => {
                const res = await (value as (...a: unknown[]) => Promise<unknown>).apply(target, args);
                setData(target.getDocSnapshot().data);
                return res;
              };
            }
          })
        }
      />
    </ToastProvider>
  );
}

describe('KidChoresView (Junior Mode + Checklists + Undo)', () => {
  it('shows Routine Runner CTA, gates submit on checklist steps, and supports Undo', async () => {
    localStorage.clear();
    render(<KidHarness />);

    // Routine Runner launch banner appears for Leo's open routines
    expect(screen.getByRole('button', { name: /Start Bedtime Reset/i })).toBeInTheDocument();

    // Check off all 4 steps inside Bedtime Reset checklist group
    const group = screen.getByRole('group', { name: 'Bedtime Reset checklist' });
    const checkboxes = group.querySelectorAll<HTMLButtonElement>('[role="checkbox"]');
    expect(checkboxes.length).toBe(4);
    for (const cb of checkboxes) {
      fireEvent.click(cb);
    }

    // Submit Bedtime Reset
    const card = group.closest('.card')!;
    const submitBtn = card.querySelector<HTMLButtonElement>('button.btn-primary')!;
    expect(submitBtn.disabled).toBe(false);
    fireEvent.click(submitBtn);
    fireEvent.click(screen.getByRole('button', { name: /Confirm Done!/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Undo/i })).toBeInTheDocument();
    });

    // Undo puts Bedtime Reset back into active chores
    fireEvent.click(screen.getByRole('button', { name: /Undo/i }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Undo/i })).not.toBeInTheDocument();
      expect(screen.getByRole('group', { name: 'Bedtime Reset checklist' })).toBeInTheDocument();
    });
  });
});
