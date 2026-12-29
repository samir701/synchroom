import { Router } from 'express';
import healthRouter from './health.routes';
import authRouter from './auth.routes';
import userRouter from './user.routes';
import roomRouter from './room.routes';
import youtubeRouter from './youtube.routes';

const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/users', userRouter);
apiRouter.use('/rooms', roomRouter);
apiRouter.use('/youtube', youtubeRouter);

export default apiRouter;
