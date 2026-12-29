export interface QueueAddedByDTO {
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface QueueItemDTO {
  id: string;
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  durationFormatted: string | null;
  position: number;
  addedBy: QueueAddedByDTO;
  addedAt: Date;
  canRemove: boolean;
}

export interface QueueSnapshotDTO {
  roomCode: string;
  items: QueueItemDTO[];
  totalCount: number;
}

export interface QueueItemAddedResult {
  item: QueueItemDTO;
  queue: QueueSnapshotDTO;
}

export interface QueueItemRemovedResult {
  removedItemId: string;
  queue: QueueSnapshotDTO;
}

export interface QueueNextResult {
  nextItem: QueueItemDTO | null;
  queue: QueueSnapshotDTO;
}
