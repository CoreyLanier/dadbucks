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

  it('supports Kid Sign In with Google auto-login and 4-Digit PIN', async () => {
    const onKidApproved = vi.fn();
    const onSignInKidGoogle = vi.fn().mockResolvedValue({
      status: 'linked',
      session: { mode: 'firebase', roomId: 'FAM2026', role: 'kid', kidId: 'maya' }
    });
    const onSignInKidPin = vi.fn().mockResolvedValue({
      status: 'signed_in',
      session: { mode: 'firebase', roomId: 'FAM2026', role: 'kid', kidId: 'leo' }
    });

    render(
      <AuthGate
        onStartDemo={vi.fn()}
        onOpenRoomAsParent={vi.fn().mockResolvedValue(undefined)}
        onCreateRoom={vi.fn().mockResolvedValue(undefined)}
        onRequestCoParent={vi.fn().mockResolvedValue(() => {})}
        onParentApproved={vi.fn()}
        onRequestKidDevice={vi.fn().mockResolvedValue(() => {})}
        onSignInKidGoogle={onSignInKidGoogle}
        onSignInKidPin={onSignInKidPin}
        onKidApproved={onKidApproved}
        onWatchParentAuth={(cb) => {
          cb(null);
          return () => {};
        }}
        onSignInGoogle={vi.fn()}
        onSignInEmail={vi.fn()}
        onCreateEmailAccount={vi.fn()}
        onSignOutParent={vi.fn().mockResolvedValue(undefined)}
      />
    );

    // Switch to Kid Sign In tab -> Google is default
    fireEvent.click(screen.getByRole('tab', { name: /kid sign in/i }));
    fireEvent.click(screen.getByRole('button', { name: /continue with google/i }));
    await vi.waitFor(() => {
      expect(onKidApproved).toHaveBeenCalledWith({
        mode: 'firebase',
        roomId: 'FAM2026',
        role: 'kid',
        kidId: 'maya'
      });
    });

    // Switch to 4-Digit PIN sub-tab
    fireEvent.click(screen.getByRole('tab', { name: /4-digit pin/i }));
    fireEvent.change(screen.getByLabelText(/room id/i), { target: { value: 'FAM2026' } });
    fireEvent.change(screen.getByLabelText(/4-digit kid pin/i), { target: { value: '2468' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in with pin/i }));
    await vi.waitFor(() => {
      expect(onSignInKidPin).toHaveBeenCalledWith('FAM2026', '2468');
      expect(onKidApproved).toHaveBeenCalledWith({
        mode: 'firebase',
        roomId: 'FAM2026',
        role: 'kid',
        kidId: 'leo'
      });
    });
  });
});
