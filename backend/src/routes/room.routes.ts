import { Router } from 'express';
import { authenticateUser } from '../middleware/auth.middleware';
import {
  closeRoomHandler,
  createRoomHandler,
  getRoomHandler,
  joinRoomHandler,
  leaveRoomHandler,
  listRoomMembersHandler,
  listRoomsHandler,
  removeRoomMemberHandler,
  transferOwnershipHandler,
  updateRoomHandler,
} from '../controllers/room.controller';
import {
  addQueueItemHandler,
  clearQueueHandler,
  getQueueHandler,
  promoteNextQueueItemHandler,
  removeQueueItemHandler,
  reorderQueueHandler,
} from '../controllers/queue.controller';
import {
  getPlaybackStateHandler,
  nextPlaybackHandler,
  pausePlaybackHandler,
  playPlaybackHandler,
  seekPlaybackHandler,
} from '../controllers/playback.controller';

const roomRouter = Router();

roomRouter.use(authenticateUser);

roomRouter.post('/', createRoomHandler);
roomRouter.get('/', listRoomsHandler);
roomRouter.post('/join', joinRoomHandler);
roomRouter.get('/:roomCode', getRoomHandler);
roomRouter.patch('/:roomCode', updateRoomHandler);
roomRouter.delete('/:roomCode', closeRoomHandler);
roomRouter.post('/:roomCode/leave', leaveRoomHandler);
roomRouter.get('/:roomCode/members', listRoomMembersHandler);
roomRouter.delete('/:roomCode/members/:username', removeRoomMemberHandler);
roomRouter.post('/:roomCode/transfer-ownership', transferOwnershipHandler);

// Collaborative queue routes (Phase 09)
roomRouter.get('/:roomCode/queue', getQueueHandler);
roomRouter.post('/:roomCode/queue', addQueueItemHandler);
roomRouter.patch('/:roomCode/queue/reorder', reorderQueueHandler);
roomRouter.post('/:roomCode/queue/next', promoteNextQueueItemHandler);
roomRouter.delete('/:roomCode/queue/:itemId', removeQueueItemHandler);
roomRouter.delete('/:roomCode/queue', clearQueueHandler);

// Authoritative playback routes (Phase 15 Vercel serverless migration)
roomRouter.get('/:roomCode/playback', getPlaybackStateHandler);
roomRouter.post('/:roomCode/playback/play', playPlaybackHandler);
roomRouter.post('/:roomCode/playback/pause', pausePlaybackHandler);
roomRouter.post('/:roomCode/playback/seek', seekPlaybackHandler);
roomRouter.post('/:roomCode/playback/next', nextPlaybackHandler);

export default roomRouter;
