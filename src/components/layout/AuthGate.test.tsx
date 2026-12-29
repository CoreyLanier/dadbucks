import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AuthGate } from './AuthGate';

describe('AuthGate 3-step Create Room wizard', () => {
  it('advances from Step 1 to Step 2 to Step 3 without prematurely creating the room', async () => {
    const onCreateRoom = vi.fn().mockResolvedValue(undefined);
    const mockUser = { uid: 'parent_1', email: 'parent@example.com' };

    render(
      <AuthGate
        onStartDemo={vi.fn()}
        onOpenRoomAsParent={vi.fn().mockResolvedValue(undefined)}
        onCreateRoom={onCreateRoom}
        onRequestCoParent={vi.fn().mockResolvedValue(() => {})}
        onParentApproved={vi.fn()}
        onRequestKidDevice={vi.fn().mockResolvedValue(() => {})}
        onKidApproved={vi.fn()}
        onWatchParentAuth={(cb) => {
          cb(mockUser);
          return () => {};
        }}
        onSignInGoogle={vi.fn().mockResolvedValue(mockUser)}
        onSignInEmail={vi.fn().mockResolvedValue(mockUser)}
        onCreateEmailAccount={vi.fn().mockResolvedValue(mockUser)}
        onSignOutParent={vi.fn().mockResolvedValue(undefined)}
      />
    );

    // Switch to Create Room tab
    fireEvent.click(screen.getByRole('tab', { name: /create room/i }));

    // Step 1: Room & Theme
    fireEvent.change(screen.getByLabelText(/room id/i), { target: { value: 'TEST2026' } });
    fireEvent.change(screen.getByLabelText(/family name/i), { target: { value: 'Test Family' } });
    fireEvent.click(screen.getByRole('button', { name: /next step/i }));

    // Step 2: Kids & Mode
    expect(screen.getByPlaceholderText(/e\.g\. maya/i)).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. maya/i), { target: { value: 'Maya' } });
    fireEvent.click(screen.getByRole('button', { name: /next step/i }));

    // Step 3: Economy & Go must be shown and onCreateRoom must NOT have fired yet
    expect(screen.getByText(/balanced starter economy pack/i)).toBeInTheDocument();
    expect(screen.getByText(/first-week co-op family quest/i)).toBeInTheDocument();
    expect(onCreateRoom).not.toHaveBeenCalled();

    // Clicking "Create Family Room" submits on Step 3
    fireEvent.click(screen.getByRole('button', { name: /create family room/i }));
    expect(onCreateRoom).toHaveBeenCalledTimes(1);
    expect(onCreateRoom).toHaveBeenCalledWith(
      expect.objectContaining({
        roomId: 'TEST2026',
        familyName: 'Test Family',
        includeStarterPack: true,
        includeStarterQuest: true
      })
    );
  });
});
