import { apiClient } from '@/services/apiClient';

export interface QueueAddedBy {
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface QueueItem {
  id: string;
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  durationFormatted: string | null;
  position: number;
  addedBy: QueueAddedBy;
  addedAt: string;
  canRemove: boolean;
}

export interface QueueSnapshot {
  roomCode: string;
  items: QueueItem[];
  totalCount: number;
}

export interface AddQueueItemInput {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl?: string | null;
  durationSeconds?: number | null;
}

export async function fetchRoomQueue(roomCode: string): Promise<QueueSnapshot> {
  const { data } = await apiClient.get<{ success: true; data: QueueSnapshot }>(
    `/rooms/${encodeURIComponent(roomCode)}/queue`,
  );
  return data.data;
}

export async function addToRoomQueue(
  roomCode: string,
  payload: AddQueueItemInput,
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

export async function clearRoomQueueApi(roomCode: string): Promise<QueueSnapshot> {
  const { data } = await apiClient.delete<{ success: true; data: QueueSnapshot }>(
    `/rooms/${encodeURIComponent(roomCode)}/queue`,
  );
  return data.data;
}

export async function promoteNextQueueItemApi(
  roomCode: string,
): Promise<{ nextItem: QueueItem | null; queue: QueueSnapshot }> {
  const { data } = await apiClient.post<{
    success: true;
    data: { nextItem: QueueItem | null; queue: QueueSnapshot };
  }>(`/rooms/${encodeURIComponent(roomCode)}/queue/next`);
  return data.data;
}
