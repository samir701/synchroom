import { apiClient } from './apiClient';
import type {
  AppUser,
  AuthoritativePlaybackState,
  QueueItem,
  QueueSnapshot,
  RoomMember,
  RoomPrivacy,
  RoomSummary,
  YouTubeSearchResponse,
} from '../types';

// Auth
export async function syncAuthenticatedUser(payload?: {
  displayName?: string;
  username?: string;
}): Promise<AppUser> {
  const { data } = await apiClient.post<{ success: true; data: { user: AppUser } }>(
    '/auth/sync',
    payload ?? {},
  );
  return data.data.user;
}

export async function fetchCurrentUser(): Promise<{ user: AppUser | null }> {
  const { data } = await apiClient.get<{
    success: true;
    data: { user: AppUser | null };
  }>('/auth/me');
  return { user: data.data.user };
}

// Rooms
export async function listMyRooms(): Promise<{
  ownedRooms: RoomSummary[];
  joinedRooms: RoomSummary[];
}> {
  const { data } = await apiClient.get<{
    success: true;
    data: { ownedRooms: RoomSummary[]; joinedRooms: RoomSummary[] };
  }>('/rooms');
  return data.data;
}

export async function createRoom(payload: {
  name: string;
  description?: string | null;
  privacy: RoomPrivacy;
  maxMembers: number;
}): Promise<RoomSummary> {
  const { data } = await apiClient.post<{ success: true; data: { room: RoomSummary } }>(
    '/rooms',
    payload,
  );
  return data.data.room;
}

export async function getRoomByCode(roomCode: string): Promise<RoomSummary> {
  const { data } = await apiClient.get<{ success: true; data: { room: RoomSummary } }>(
    `/rooms/${encodeURIComponent(roomCode)}`,
  );
  return data.data.room;
}

export async function joinRoomByCode(
  code: string,
): Promise<{ room: RoomSummary; alreadyMember: boolean }> {
  const { data } = await apiClient.post<{
    success: true;
    data: { room: RoomSummary; alreadyMember: boolean };
  }>('/rooms/join', { code });
  return data.data;
}

export async function leaveRoomByCode(roomCode: string): Promise<void> {
  await apiClient.post(`/rooms/${encodeURIComponent(roomCode)}/leave`);
}

export async function closeRoom(roomCode: string): Promise<void> {
  await apiClient.delete(`/rooms/${encodeURIComponent(roomCode)}`);
}

export async function listRoomMembers(roomCode: string): Promise<RoomMember[]> {
  const { data } = await apiClient.get<{
    success: true;
    data: { members: RoomMember[] };
  }>(`/rooms/${encodeURIComponent(roomCode)}/members`);
  return data.data.members;
}

// YouTube Search
export async function searchYouTube(
  query: string,
  pageToken?: string,
): Promise<YouTubeSearchResponse> {
  const { data } = await apiClient.get<{
    success: true;
    data: YouTubeSearchResponse;
  }>('/youtube/search', {
    params: { q: query, ...(pageToken ? { pageToken } : {}) },
  });
  return data.data;
}

// Queue
export async function fetchRoomQueue(roomCode: string): Promise<QueueSnapshot> {
  const { data } = await apiClient.get<{ success: true; data: QueueSnapshot }>(
    `/rooms/${encodeURIComponent(roomCode)}/queue`,
  );
  return data.data;
}

export async function addToRoomQueue(
  roomCode: string,
  payload: {
    videoId: string;
    title: string;
    channelTitle: string;
    thumbnailUrl?: string | null;
    durationSeconds?: number | null;
  },
): Promise<{ item: QueueItem; queue: QueueSnapshot }> {
  const { data } = await apiClient.post<{
    success: true;
    data: { item: QueueItem; queue: QueueSnapshot };
  }>(`/rooms/${encodeURIComponent(roomCode)}/queue`, payload);
  return data.data;
}

export async function removeFromRoomQueue(
  roomCode: string,
  itemId: string,
): Promise<{ removedItemId: string; queue: QueueSnapshot }> {
  const { data } = await apiClient.delete<{
    success: true;
    data: { removedItemId: string; queue: QueueSnapshot };
  }>(`/rooms/${encodeURIComponent(roomCode)}/queue/${encodeURIComponent(itemId)}`);
  return data.data;
}

export async function clearRoomQueueApi(roomCode: string): Promise<QueueSnapshot> {
  const { data } = await apiClient.delete<{ success: true; data: QueueSnapshot }>(
    `/rooms/${encodeURIComponent(roomCode)}/queue`,
  );
  return data.data;
}

export async function reorderRoomQueueApi(
  roomCode: string,
  orderedItemIds: string[],
): Promise<QueueSnapshot> {
  const { data } = await apiClient.patch<{ success: true; data: QueueSnapshot }>(
    `/rooms/${encodeURIComponent(roomCode)}/queue/reorder`,
    { orderedItemIds },
  );
  return data.data;
}

// Playback (accept HTTP 409 to preserve authoritative latestState)
export interface PlaybackCommandResult {
  conflict: boolean;
  state: AuthoritativePlaybackState;
  message?: string;
}

const acceptConflict = (status: number) => (status >= 200 && status < 300) || status === 409;

export async function fetchRoomPlaybackState(
  roomCode: string,
): Promise<AuthoritativePlaybackState> {
  const { data } = await apiClient.get<{
    success: true;
    data: AuthoritativePlaybackState;
  }>(`/rooms/${encodeURIComponent(roomCode)}/playback`);
  return data.data;
}

export async function playRoomPlaybackApi(
  roomCode: string,
  payload: {
    videoId?: string;
    title?: string | null;
    channelTitle?: string | null;
    positionSeconds?: number;
    commandId?: string;
    expectedVersion?: number;
  },
): Promise<PlaybackCommandResult> {
  const res = await apiClient.post<{
    success: boolean;
    message?: string;
    data: AuthoritativePlaybackState;
  }>(`/rooms/${encodeURIComponent(roomCode)}/playback/play`, payload, {
    validateStatus: acceptConflict,
  });
  return { conflict: res.status === 409, state: res.data.data, message: res.data.message };
}

export async function pauseRoomPlaybackApi(
  roomCode: string,
  payload: { positionSeconds?: number; commandId?: string; expectedVersion?: number },
): Promise<PlaybackCommandResult> {
  const res = await apiClient.post<{
    success: boolean;
    message?: string;
    data: AuthoritativePlaybackState;
  }>(`/rooms/${encodeURIComponent(roomCode)}/playback/pause`, payload, {
    validateStatus: acceptConflict,
  });
  return { conflict: res.status === 409, state: res.data.data, message: res.data.message };
}

export async function seekRoomPlaybackApi(
  roomCode: string,
  payload: { positionSeconds: number; commandId?: string; expectedVersion?: number },
): Promise<PlaybackCommandResult> {
  const res = await apiClient.post<{
    success: boolean;
    message?: string;
    data: AuthoritativePlaybackState;
  }>(`/rooms/${encodeURIComponent(roomCode)}/playback/seek`, payload, {
    validateStatus: acceptConflict,
  });
  return { conflict: res.status === 409, state: res.data.data, message: res.data.message };
}

export async function nextRoomPlaybackApi(
  roomCode: string,
  payload: { reason: 'manual' | 'ended'; commandId?: string; expectedVersion?: number },
): Promise<PlaybackCommandResult> {
  const res = await apiClient.post<{
    success: boolean;
    message?: string;
    data: AuthoritativePlaybackState;
  }>(`/rooms/${encodeURIComponent(roomCode)}/playback/next`, payload, {
    validateStatus: acceptConflict,
  });
  return { conflict: res.status === 409, state: res.data.data, message: res.data.message };
}

export function generateCommandId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatTimeSeconds(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function calculateExpectedPosition(
  state: AuthoritativePlaybackState,
  nowMs: number,
  clockOffsetMs = 0,
): number {
  if (state.status !== 'PLAYING') {
    return Math.max(0, state.positionSeconds);
  }
  const estimatedServerNow = nowMs + clockOffsetMs;
  const elapsedSeconds = Math.max(0, (estimatedServerNow - state.serverTimestamp) / 1000);
  return Math.max(0, state.positionSeconds + elapsedSeconds);
}
