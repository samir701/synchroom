import { apiClient } from '@/services/apiClient';
import type { AuthoritativePlaybackState } from '@/types/playback.types';

export interface PlaybackCommandResult {
  conflict: boolean;
  state: AuthoritativePlaybackState;
  message?: string;
}

export interface PlayCommandInput {
  videoId?: string;
  title?: string | null;
  channelTitle?: string | null;
  queueItemId?: string | null;
  positionSeconds?: number;
  commandId?: string;
  expectedVersion?: number;
}

export interface PauseCommandInput {
  positionSeconds?: number;
  commandId?: string;
  expectedVersion?: number;
}

export interface SeekCommandInput {
  positionSeconds: number;
  commandId?: string;
  expectedVersion?: number;
}

export interface NextCommandInput {
  reason: 'manual' | 'ended';
  commandId?: string;
  expectedVersion?: number;
}

const acceptConflictStatus = (status: number): boolean =>
  (status >= 200 && status < 300) || status === 409;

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
  payload: PlayCommandInput,
): Promise<PlaybackCommandResult> {
  const response = await apiClient.post<{
    success: boolean;
    message?: string;
    data: AuthoritativePlaybackState;
  }>(`/rooms/${encodeURIComponent(roomCode)}/playback/play`, payload, {
    validateStatus: acceptConflictStatus,
  });

  return {
    conflict: response.status === 409,
    state: response.data.data,
    message: response.data.message,
  };
}

export async function pauseRoomPlaybackApi(
  roomCode: string,
  payload: PauseCommandInput,
): Promise<PlaybackCommandResult> {
  const response = await apiClient.post<{
    success: boolean;
    message?: string;
    data: AuthoritativePlaybackState;
  }>(`/rooms/${encodeURIComponent(roomCode)}/playback/pause`, payload, {
    validateStatus: acceptConflictStatus,
  });

  return {
    conflict: response.status === 409,
    state: response.data.data,
    message: response.data.message,
  };
}

export async function seekRoomPlaybackApi(
  roomCode: string,
  payload: SeekCommandInput,
): Promise<PlaybackCommandResult> {
  const response = await apiClient.post<{
    success: boolean;
    message?: string;
    data: AuthoritativePlaybackState;
  }>(`/rooms/${encodeURIComponent(roomCode)}/playback/seek`, payload, {
    validateStatus: acceptConflictStatus,
  });

  return {
    conflict: response.status === 409,
    state: response.data.data,
    message: response.data.message,
  };
}

export async function nextRoomPlaybackApi(
  roomCode: string,
  payload: NextCommandInput,
): Promise<PlaybackCommandResult> {
  const response = await apiClient.post<{
    success: boolean;
    message?: string;
    data: AuthoritativePlaybackState;
  }>(`/rooms/${encodeURIComponent(roomCode)}/playback/next`, payload, {
    validateStatus: acceptConflictStatus,
  });

  return {
    conflict: response.status === 409,
    state: response.data.data,
    message: response.data.message,
  };
}
