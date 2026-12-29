import { Router } from 'express';
import {
  authenticateUser,
  optionalAuthenticateUser,
} from '../middleware/auth.middleware';
import {
  checkUsername,
  deleteCurrentUserAccount,
  getCurrentUserPreferences,
  getCurrentUserProfile,
  getUserProfileByUsername,
  patchCurrentUserPreferences,
  patchCurrentUserProfile,
} from '../controllers/user.controller';

const userRouter = Router();

userRouter.get('/me', authenticateUser, getCurrentUserProfile);
userRouter.patch('/me', authenticateUser, patchCurrentUserProfile);
userRouter.delete('/me', authenticateUser, deleteCurrentUserAccount);

userRouter.get('/me/preferences', authenticateUser, getCurrentUserPreferences);
userRouter.patch('/me/preferences', authenticateUser, patchCurrentUserPreferences);

userRouter.get('/check-username', optionalAuthenticateUser, checkUsername);
userRouter.get('/:username', optionalAuthenticateUser, getUserProfileByUsername);

export default userRouter;
