import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AxiosError, AxiosHeaders } from 'axios';
import { extractApiErrorMessage } from '@/services/apiClient';
import { LandingPage } from '@/pages/LandingPage';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { JoinRoomPage } from '@/pages/JoinRoomPage';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AuthContext, type AuthContextValue } from '@/contexts/AuthContext';

const mockCreateRoom = vi.fn();
const mockJoinRoomByCode = vi.fn();
const mockListMyRooms = vi.fn();

vi.mock('@/services/roomApi', () => ({
  listMyRooms: () => mockListMyRooms(),
  createRoom: (...args: unknown[]) => mockCreateRoom(...args),
  joinRoomByCode: (...args: unknown[]) => mockJoinRoomByCode(...args),
  getRoomByCode: vi.fn(),
  listRoomMembers: vi.fn(),
}));

function makeAuth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    user: null,
    appUser: null,
    session: null,
    loading: false,
    isConfigured: true,
    isAuthenticated: false,
    isPasswordRecovery: false,
    signIn: vi.fn().mockResolvedValue(undefined),
    signUp: vi.fn(),
    signOut: vi.fn(),
    resendVerificationEmail: vi.fn(),
    requestPasswordReset: vi.fn(),
    updatePassword: vi.fn(),
    refreshUser: vi.fn(),
    ...overrides,
  };
}

describe('API Error Extraction (Phase 12)', () => {
  it('extracts backend JSON error messages cleanly', () => {
    const err = new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 403,
      statusText: 'Forbidden',
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: { message: 'You do not have access to this private room.' },
    });

    expect(extractApiErrorMessage(err)).toBe(
      'You do not have access to this private room.',
    );
  });

  it('returns friendly timeout and network error messages', () => {
    const timeoutErr = new AxiosError('timeout', 'ECONNABORTED');
    expect(extractApiErrorMessage(timeoutErr)).toContain('timed out');

    const networkErr = new AxiosError('Network Error', 'ERR_NETWORK');
    expect(extractApiErrorMessage(networkErr)).toContain('Unable to reach the server');
  });
});

describe('End-to-End Frontend Integration Flows (Phase 12)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListMyRooms.mockResolvedValue({ ownedRooms: [], joinedRooms: [] });
  });

  it('LandingPage shows Open Dashboard CTA for authenticated users', () => {
    render(
      <AuthContext.Provider value={makeAuth({ isAuthenticated: true })}>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(screen.getByRole('link', { name: /open dashboard/i })).toHaveAttribute(
      'href',
      '/dashboard',
    );
  });

  it('Login → Dashboard redirect flow', async () => {
    const signIn = vi.fn().mockResolvedValue(undefined);
    render(
      <AuthContext.Provider value={makeAuth({ signIn })}>
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<div>Dashboard Destination</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    fireEvent.change(screen.getByLabelText(/^email$/i), {
      target: { value: 'alex@syncroom.dev' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'ValidPass1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(signIn).toHaveBeenCalledWith('alex@syncroom.dev', 'ValidPass1');
      expect(screen.getByText('Dashboard Destination')).toBeInTheDocument();
    });
  });

  it('Dashboard → Create Room flow navigates to the new room', async () => {
    mockCreateRoom.mockResolvedValue({
      code: 'NEW12345',
      name: 'Friday Beats',
      privacy: 'PRIVATE',
      status: 'ACTIVE',
      maxMembers: 50,
      memberCount: 1,
      isOwner: true,
      isMember: true,
      inviteUrl: 'http://localhost:5173/join/NEW12345',
      owner: { username: 'alex', displayName: 'Alex', avatarUrl: null },
      expiresAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/rooms/:roomCode" element={<div>Room NEW12345 Loaded</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText('Listening Rooms');
    fireEvent.click(screen.getByRole('button', { name: /create room/i }));
    fireEvent.change(screen.getByLabelText(/room name/i), {
      target: { value: 'Friday Beats' },
    });
    fireEvent.click(screen.getByRole('button', { name: /create room/i }));

    await waitFor(() => {
      expect(mockCreateRoom).toHaveBeenCalled();
      expect(screen.getByText('Room NEW12345 Loaded')).toBeInTheDocument();
    });
  });

  it('Join Room invite route joins room and navigates to RoomPage', async () => {
    mockJoinRoomByCode.mockResolvedValue({
      room: { code: 'JOIN7890' },
      alreadyMember: false,
    });

    render(
      <MemoryRouter initialEntries={['/join/JOIN7890']}>
        <Routes>
          <Route path="/join/:roomCode" element={<JoinRoomPage />} />
          <Route path="/rooms/:roomCode" element={<div>Joined Room JOIN7890</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockJoinRoomByCode).toHaveBeenCalledWith('JOIN7890');
      expect(screen.getByText('Joined Room JOIN7890')).toBeInTheDocument();
    });
  });

  it('Logout redirects unauthenticated users away from protected routes', () => {
    render(
      <AuthContext.Provider value={makeAuth({ isAuthenticated: false })}>
        <MemoryRouter initialEntries={['/dashboard']}>
          <Routes>
            <Route path="/login" element={<div>Login Redirected</div>} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <div>Private Dashboard</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(screen.getByText('Login Redirected')).toBeInTheDocument();
  });
});
