import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DashboardPage } from '@/pages/DashboardPage';
import { RoomPage } from '@/pages/RoomPage';
import { RealtimeContext } from '@/contexts/RealtimeContext';
import { AuthContext, type AuthContextValue } from '@/contexts/AuthContext';

vi.mock('@/services/playbackApi', () => ({
  fetchRoomPlaybackState: vi.fn().mockResolvedValue({
    roomCode: 'K7M2P9XQ',
    videoId: null,
    queueItemId: null,
    title: null,
    channelTitle: null,
    status: 'PAUSED',
    positionSeconds: 0,
    computedPositionSeconds: 0,
    serverTimestamp: 1_000_000,
    serverNow: 1_000_000,
    version: 0,
    lastCommandId: null,
  }),
  playRoomPlaybackApi: vi.fn(),
  pauseRoomPlaybackApi: vi.fn(),
  seekRoomPlaybackApi: vi.fn(),
  nextRoomPlaybackApi: vi.fn(),
}));

vi.mock('@/services/queueApi', () => ({
  fetchRoomQueue: vi.fn().mockResolvedValue({
    roomCode: 'K7M2P9XQ',
    items: [],
    totalCount: 0,
  }),
  addToRoomQueue: vi.fn(),
  removeFromRoomQueue: vi.fn(),
  reorderRoomQueueApi: vi.fn(),
  clearRoomQueueApi: vi.fn(),
  promoteNextQueueItemApi: vi.fn(),
}));

const mockAuthValue: AuthContextValue = {
  user: null,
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

vi.mock('@/services/roomApi', () => ({
  listMyRooms: vi.fn().mockResolvedValue({
    ownedRooms: [
      {
        code: 'K7M2P9XQ',
        name: 'Late Night Synth',
        description: 'Chill electronic session',
        privacy: 'PRIVATE',
        status: 'ACTIVE',
        maxMembers: 20,
        memberCount: 3,
        isOwner: true,
        isMember: true,
        inviteUrl: 'http://localhost:5173/join/K7M2P9XQ',
        owner: { username: 'owner_user', displayName: 'Owner', avatarUrl: null },
        expiresAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    joinedRooms: [],
  }),
  getRoomByCode: vi.fn().mockResolvedValue({
    code: 'K7M2P9XQ',
    name: 'Late Night Synth',
    description: 'Chill electronic session',
    privacy: 'PRIVATE',
    status: 'ACTIVE',
    maxMembers: 20,
    memberCount: 2,
    isOwner: true,
    isMember: true,
    inviteUrl: 'http://localhost:5173/join/K7M2P9XQ',
    owner: { username: 'owner_user', displayName: 'Owner', avatarUrl: null },
    expiresAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }),
  listRoomMembers: vi.fn().mockResolvedValue([
    {
      username: 'owner_user',
      displayName: 'Owner',
      avatarUrl: null,
      role: 'OWNER',
      joinedAt: '2026-01-01T00:00:00.000Z',
      lastActiveAt: null,
    },
    {
      username: 'listener_two',
      displayName: 'Maya',
      avatarUrl: null,
      role: 'MEMBER',
      joinedAt: '2026-01-01T01:00:00.000Z',
      lastActiveAt: null,
    },
  ]),
}));

describe('DashboardPage (Rooms)', () => {
  it('renders owned rooms and join input', async () => {
    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Late Night Synth')).toBeInTheDocument();
    expect(screen.getByText('Code: K7M2P9XQ')).toBeInTheDocument();
    expect(screen.getByText('3 / 20')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Enter room code/i)).toBeInTheDocument();
  });
});

describe('RoomPage', () => {
  it('renders room details, invite link, owner settings, and members', async () => {
    render(
      <AuthContext.Provider value={mockAuthValue}>
        <RealtimeContext.Provider
          value={{
            status: 'connected',
            lastError: null,
            activeRoomCode: 'K7M2P9XQ',
            onlineCount: 2,
            reconnectCount: 0,
            joinRoom: vi.fn(),
            leaveRoom: vi.fn(),
            subscribeEvent: vi.fn(() => vi.fn()),
          }}
        >
          <MemoryRouter initialEntries={['/rooms/K7M2P9XQ']}>
            <Routes>
              <Route path="/rooms/:roomCode" element={<RoomPage />} />
            </Routes>
          </MemoryRouter>
        </RealtimeContext.Provider>
      </AuthContext.Provider>,
    );

    expect(await screen.findByText('Late Night Synth')).toBeInTheDocument();
    expect(screen.getByText('http://localhost:5173/join/K7M2P9XQ')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByText('Settings')).toBeInTheDocument();
    expect(screen.getByText('Close Room')).toBeInTheDocument();
    expect(screen.getByText('Members (2)')).toBeInTheDocument();
    expect(screen.getByText('Maya')).toBeInTheDocument();
  });
});
