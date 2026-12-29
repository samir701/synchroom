import { randomUUID } from 'crypto';
import { env } from '../config/env';
import type {
  RealtimeBroadcastEnvelope,
  RealtimeEventType,
} from '../types/realtime.types';

const BROADCAST_TIMEOUT_MS = 3_000;

export function formatRealtimeChannelTopic(roomCode: string): string {
  return `room:${roomCode.trim().toUpperCase()}`;
}

export function createRealtimeEnvelope<TPayload>(params: {
  roomCode: string;
  type: RealtimeEventType;
  senderId: string;
  payload: TPayload;
  version?: number;
}): RealtimeBroadcastEnvelope<TPayload> {
  return {
    eventId: randomUUID(),
    roomCode: params.roomCode.trim().toUpperCase(),
    type: params.type,
    senderId: params.senderId,
    timestamp: Date.now(),
    ...(params.version !== undefined ? { version: params.version } : {}),
    payload: params.payload,
  };
}

/**
 * Publishes an authoritative event to a private Supabase Realtime Broadcast channel
 * using the HTTP Broadcast API (stateless — ideal for Vercel serverless functions).
 *
 * Uses `SUPABASE_SERVICE_ROLE_KEY` exclusively server-side.
 * Never throws on transient delivery errors so committed DB mutations remain consistent;
 * clients recover missed updates via authoritative REST snapshot fetches on reconnect.
 */
export async function broadcastRoomEvent<TPayload>(params: {
  roomCode: string;
  type: RealtimeEventType;
  senderId: string;
  payload: TPayload;
  version?: number;
}): Promise<{ sent: boolean; envelope: RealtimeBroadcastEnvelope<TPayload> }> {
  const envelope = createRealtimeEnvelope(params);

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return { sent: false, envelope };
  }

  const endpoint = `${env.SUPABASE_URL.replace(/\/$/, '')}/realtime/v1/api/broadcast`;
  const topic = formatRealtimeChannelTopic(envelope.roomCode);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BROADCAST_TIMEOUT_MS);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic,
            event: envelope.type,
            payload: envelope,
            private: true,
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      if (env.NODE_ENV !== 'test') {
        console.warn(
          JSON.stringify({
            type: 'realtime.broadcast_failed',
            topic,
            event: envelope.type,
            eventId: envelope.eventId,
            status: response.status,
          }),
        );
      }
      return { sent: false, envelope };
    }

    return { sent: true, envelope };
  } catch (error) {
    if (env.NODE_ENV !== 'test') {
      console.warn(
        JSON.stringify({
          type: 'realtime.broadcast_error',
          topic,
          event: envelope.type,
          eventId: envelope.eventId,
          errorName: error instanceof Error ? error.name : 'UnknownError',
        }),
      );
    }
    return { sent: false, envelope };
  } finally {
    clearTimeout(timer);
  }
}
