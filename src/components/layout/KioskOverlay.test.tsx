import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LocalDemoAdapter } from '../../services/localDemoAdapter';
import { hashKioskPin } from '../../utils/pin';
import { KioskOverlay } from './KioskOverlay';

describe('KioskOverlay', () => {
  it('selects a kid directly and guards Parent Mode behind the 4-digit PIN', async () => {
    const adapter = new LocalDemoAdapter({ persistToStorage: false });
    const data = adapter.getDocSnapshot().data;
    data.settings.kioskPinHash = await hashKioskPin('1234', 'DEMO');

    const onSelectKid = vi.fn();
    const onUnlockParent = vi.fn();
    const onExitKiosk = vi.fn();

    render(
      <KioskOverlay
        roomId="DEMO"
        data={data}
        onSelectKid={onSelectKid}
        onUnlockParent={onUnlockParent}
        onExitKiosk={onExitKiosk}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Maya/i }));
    expect(onSelectKid).toHaveBeenCalledWith('maya');

    // Open Parent PIN modal
    fireEvent.click(screen.getByRole('button', { name: 'Parent' }));
    for (const d of ['9', '9', '9', '9']) {
      fireEvent.click(screen.getByRole('button', { name: d }));
    }
    await waitFor(() => {
      expect(screen.getByText(/Wrong PIN/i)).toBeInTheDocument();
    });
    expect(onUnlockParent).not.toHaveBeenCalled();

    for (const d of ['1', '2', '3', '4']) {
      fireEvent.click(screen.getByRole('button', { name: d }));
    }
    await waitFor(() => {
      expect(onUnlockParent).toHaveBeenCalledTimes(1);
    });
  });
});
