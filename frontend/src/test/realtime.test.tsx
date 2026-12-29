import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { RealtimeProvider } from '@/contexts/RealtimeContext';
import { useRealtime } from '@/hooks/useRealtime';
import { AuthContext, type AuthContextValue } from '@/contexts/AuthContext';
import type { Session, User } from '@supabase/supabase-js';
import type { RealtimeBroadcastEnvelope } from '@/types/realtime.types';

type BroadcastHandler = (msg: { payload: unknown }) => void;
type PresenceHandler = () => void;

const {
  mockChannel,
  mockRemoveChannel,
  mockSetAuth,
  mockRefreshSession,
} = vi.hoisted(() => ({
  mockChannel: vi.fn(),
  mockRemoveChannel: vi.fn().mockResolvedValue('ok'),
  mockSetAuth: vi.fn().mockResolvedValue(undefined),
  mockRefreshSession: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: () => ({
    channel: mockChannel,
    removeChannel: mockRemoveChannel,
    realtime: { setAuth: mockSetAuth },
  }),
  refreshSupabaseSession: mockRefreshSession,
}));

function makeFakeChannel() {
  const broadcastHandlers = new Map<string, BroadcastHandler[]>();
  const presenceHandlers: PresenceHandler[] = [];
  let presenceState: Record<string, unknown[]> = {};
  let subscribeCb: ((status: string) => void) | null = null;

  const channel = {
    on: vi.fn(
      (
        type: string,
        filter: { event?: string },
        cb: BroadcastHandler | PresenceHandler,
      ) => {
        if (type === 'broadcast' && filter.event) {
          const list = broadcastHandlers.get(filter.event) ?? [];
          list.push(cb as BroadcastHandler);
          broadcastHandlers.set(filter.event, list);
        } else if (type === 'presence') {
          presenceHandlers.push(cb as PresenceHandler);
        }
        return channel;
      },
    ),
    subscribe: vi.fn((cb: (status: string) => void) => {
      subscribeCb = cb;
      return channel;
    }),
    track: vi.fn().mockResolvedValue('ok'),
    untrack: vi.fn().mockResolvedValue('ok'),
    presenceState: vi.fn(() => presenceState),
    emitStatus(status: string) {
      subscribeCb?.(status);
    },
    emitBroadcast(event: string, payload: unknown) {
      broadcastHandlers.get(event)?.forEach((fn) => fn({ payload }));
    },
    setPresence(next: Record<string, unknown[]>) {
      presenceState = next;
      presenceHandlers.forEach((fn) => fn());
    },
  };

  return channel;
}

const fakeAuth: AuthContextValue = {
  user: { id: 'supa-user-1' } as User,
  appUser: {
    id: 'app-user-1',
    supabaseId: 'supa-user-1',
    email: 'a@syncroom.dev',
    emailVerified: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    profile: null,
  },
  session: { access_token: 'tok-abc' } as Session,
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

function Probe({ onEvent }: { onEvent: (e: RealtimeBroadcastEnvelope) => void }) {
  const { status, onlineCount, joinRoom, leaveRoom, subscribeEvent } = useRealtime();
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="online">{onlineCount ?? 'none'}</span>
      <button onClick={() => joinRoom('k7m2p9xq')}>Join</button>
      <button onClick={() => leaveRoom('k7m2p9xq')}>Leave</button>
      <button onClick={() => subscribeEvent('playback:started', onEvent)}>Listen</button>
    </div>
  );
}

describe('RealtimeContext (Supabase Realtime Broadcast + Presence)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a private channel, deduplicates multi-tab presence, and cleans up on leave', async () => {
    const channel = makeFakeChannel();
    mockChannel.mockReturnValue(channel);
    const onEvent = vi.fn();

    render(
      <AuthContext.Provider value={fakeAuth}>
        <RealtimeProvider>
          <Probe onEvent={onEvent} />
        </RealtimeProvider>
      </AuthContext.Provider>,
    );

    fireEvent.click(screen.getByText('Listen'));
    fireEvent.click(screen.getByText('Join'));

    expect(mockSetAuth).toHaveBeenCalledWith('tok-abc');
    await waitFor(() => {
      expect(mockChannel).toHaveBeenCalledWith('room:K7M2P9XQ', {
        config: {
          private: true,
          presence: { key: 'app-user-1' },
        },
      });
    });

    act(() => {
      channel.emitStatus('SUBSCRIBED');
    });

    expect(screen.getByTestId('status')).toHaveTextContent('connected');
    expect(channel.track).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'app-user-1' }),
    );

    // 2 users across 3 tabs → onlineCount must be 2
    act(() => {
      channel.setPresence({
        'app-user-1': [{ userId: 'app-user-1' }, { userId: 'app-user-1' }],
        'app-user-2': [{ userId: 'app-user-2' }],
      });
    });

    expect(screen.getByTestId('online')).toHaveTextContent('2');

    // Duplicate eventId and wrong roomCode must both be dropped
    const validEnvelope: RealtimeBroadcastEnvelope = {
      eventId: 'evt-1',
      roomCode: 'K7M2P9XQ',
      type: 'playback:started',
      senderId: 'app-user-1',
      timestamp: Date.now(),
      payload: { version: 1 },
    };

    act(() => {
      channel.emitBroadcast('playback:started', validEnvelope);
      channel.emitBroadcast('playback:started', validEnvelope);
      channel.emitBroadcast('playback:started', {
        ...validEnvelope,
        eventId: 'evt-wrong-room',
        roomCode: 'OTHER999',
      });
    });

    expect(onEvent).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Leave'));
    expect(channel.untrack).toHaveBeenCalled();
    expect(mockRemoveChannel).toHaveBeenCalledWith(channel);
    expect(screen.getByTestId('status')).toHaveTextContent('disconnected');
  });
});
