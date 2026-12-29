import { apiClient } from '@/services/apiClient';

export type RoomPrivacy = 'PUBLIC' | 'PRIVATE';
export type RoomLifecycleStatus = 'ACTIVE' | 'CLOSED' | 'EXPIRED';

export interface RoomOwnerSummary {
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface RoomSummary {
  code: string;
  name: string;
  description: string | null;
  privacy: RoomPrivacy;
  status: RoomLifecycleStatus;
  maxMembers: number;
  memberCount: number;
  isOwner: boolean;
  isMember: boolean;
  inviteUrl: string;
  owner: RoomOwnerSummary;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RoomMember {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'OWNER' | 'MEMBER';
  joinedAt: string;
  lastActiveAt: string | null;
}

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
  expiresInHours?: number | null;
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

export async function listRoomMembers(roomCode: string): Promise<RoomMember[]> {
  const { data } = await apiClient.get<{
    success: true;
    data: { members: RoomMember[] };
  }>(`/rooms/${encodeURIComponent(roomCode)}/members`);
  return data.data.members;
}

export async function updateRoom(
  roomCode: string,
  payload: {
    name?: string;
    description?: string | null;
    privacy?: RoomPrivacy;
    maxMembers?: number;
  },
): Promise<RoomSummary> {
  const { data } = await apiClient.patch<{ success: true; data: { room: RoomSummary } }>(
    `/rooms/${encodeURIComponent(roomCode)}`,
    payload,
  );
  return data.data.room;
}

export async function removeRoomMember(
  roomCode: string,
  username: string,
): Promise<void> {
  await apiClient.delete(
    `/rooms/${encodeURIComponent(roomCode)}/members/${encodeURIComponent(username)}`,
  );
}

export async function closeRoom(roomCode: string): Promise<void> {
  await apiClient.delete(`/rooms/${encodeURIComponent(roomCode)}`);
}
