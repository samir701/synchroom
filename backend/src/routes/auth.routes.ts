import { Router } from 'express';
import { authenticateUser } from '../middleware/auth.middleware';
import { getMe, syncAuthUser } from '../controllers/auth.controller';

const authRouter = Router();

authRouter.post('/sync', authenticateUser, syncAuthUser);
authRouter.get('/me', authenticateUser, getMe);

export default authRouter;
