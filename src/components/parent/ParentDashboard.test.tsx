import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ToastProvider } from '../../context/ToastContext';
import { LocalDemoAdapter } from '../../services/localDemoAdapter';
import { ParentDashboard } from './ParentDashboard';

function Harness() {
  const [adapter] = useState(() => new LocalDemoAdapter({ persistToStorage: false }));
  const [data, setData] = useState(() => adapter.getDocSnapshot().data);

  return (
    <ToastProvider>
      <ParentDashboard
        data={data}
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

describe('ParentDashboard', () => {
  it('supports Redo quick-feedback chips, Co-Parent Handoff Note, and Vacation Pause', async () => {
    render(<Harness />);

    // Open Redo modal on seeded pending chore and click a quick feedback chip
    fireEvent.click(screen.getByRole('button', { name: /Redo/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Check the floor' }));
    const textarea = screen.getByRole('textbox');
    expect((textarea as HTMLTextAreaElement).value).toBe('Check the floor');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    // Save a Co-Parent Handoff Note
    fireEvent.click(screen.getByRole('button', { name: 'Add Note' }));
    fireEvent.change(screen.getByPlaceholderText(/Promised Leo ice cream/i), {
      target: { value: 'Ice cream Saturday if room stays clean.' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Note' }));
    await waitFor(() => {
      expect(screen.getByText('Ice cream Saturday if room stays clean.')).toBeInTheDocument();
    });

    // Toggle Vacation Pause on and off
    fireEvent.click(screen.getByRole('button', { name: /Vacation Pause/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Family Vacation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause Streaks Now' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Resume Streaks/i })).toBeInTheDocument();
    });
  });

  it('batch-approves multiple pending chores with one tap', async () => {
    const adapter = new LocalDemoAdapter({ persistToStorage: false });
    await adapter.submitChore('chore_2', 'leo', 'Done!');
    let latestData = adapter.getDocSnapshot().data;

    const { rerender } = render(
      <ToastProvider>
        <ParentDashboard data={latestData} adapter={adapter} />
      </ToastProvider>
    );

    const batchBtn = screen.getByRole('button', { name: /Approve All Chores \(2/i });
    fireEvent.click(batchBtn);

    await waitFor(() => {
      latestData = adapter.getDocSnapshot().data;
      const remaining = Object.values(latestData.choreClaims).filter(
        (c) => c.status === 'pending_approval'
      );
      expect(remaining.length).toBe(0);
    });

    rerender(
      <ToastProvider>
        <ParentDashboard data={latestData} adapter={adapter} />
      </ToastProvider>
    );
    expect(screen.queryByRole('button', { name: /Approve All Chores/i })).not.toBeInTheDocument();
  });
});
