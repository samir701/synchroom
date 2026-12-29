import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { validateAvatarFile } from '@/lib/avatarStorage';
import { ProfilePage } from '@/pages/ProfilePage';
import { AuthContext, type AuthContextValue } from '@/contexts/AuthContext';

vi.mock('@/services/userApi', () => ({
  getMyAccount: vi.fn().mockResolvedValue({
    id: 'app-1',
    supabaseId: 'supa-1',
    email: 'alex@syncroom.dev',
    emailVerified: true,
    accountStatus: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    presence: {
      status: 'ONLINE',
      lastSeenAt: '2026-01-02T00:00:00.000Z',
    },
    profile: {
      id: 'prof-1',
      username: 'alex_beats',
      displayName: 'Alex Rivera',
      avatarUrl: null,
      bio: 'Late night synth listener',
      preferences: {
        theme: 'dark',
        notificationsEnabled: true,
        profileVisibility: 'PUBLIC',
        compactMode: false,
      },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    },
  }),
}));

const mockAuth: AuthContextValue = {
  user: {
    id: 'supa-1',
    email: 'alex@syncroom.dev',
    email_confirmed_at: '2026-01-01T00:00:00.000Z',
  } as AuthContextValue['user'],
  appUser: null,
  session: null,
  loading: false,
  isConfigured: true,
  isAuthenticated: true,
  isPasswordRecovery: false,
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  resendVerificationEmail: vi.fn(),
  requestPasswordReset: vi.fn(),
  updatePassword: vi.fn(),
  refreshUser: vi.fn(),
};

describe('Avatar File Validation', () => {
  it('accepts valid JPEG, PNG, and WebP files under 5 MB', () => {
    const valid = new File(['abc'], 'avatar.png', { type: 'image/png' });
    expect(validateAvatarFile(valid)).toBeNull();
  });

  it('rejects unsupported MIME types', () => {
    const invalid = new File(['abc'], 'script.svg', { type: 'image/svg+xml' });
    expect(validateAvatarFile(invalid)).toContain('JPEG, PNG, and WebP');
  });

  it('rejects files larger than 5 MB', () => {
    const largeBuffer = new Uint8Array(5 * 1024 * 1024 + 10);
    const largeFile = new File([largeBuffer], 'big.jpg', { type: 'image/jpeg' });
    expect(validateAvatarFile(largeFile)).toContain('5 MB');
  });
});

describe('ProfilePage', () => {
  it('renders loaded profile details and verification badge', async () => {
    render(
      <AuthContext.Provider value={mockAuth}>
        <MemoryRouter>
          <ProfilePage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(await screen.findByText('Alex Rivera')).toBeInTheDocument();
    expect(screen.getByText('@alex_beats')).toBeInTheDocument();
    expect(screen.getByText('Late night synth listener')).toBeInTheDocument();
    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(screen.getByText('Edit Profile & Settings')).toBeInTheDocument();
  });
});
