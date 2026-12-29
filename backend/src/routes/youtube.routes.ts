import { Router } from 'express';
import { authenticateUser } from '../middleware/auth.middleware';
import { searchYouTubeHandler } from '../controllers/youtube.controller';

const youtubeRouter = Router();

youtubeRouter.use(authenticateUser);
youtubeRouter.get('/search', searchYouTubeHandler);

export default youtubeRouter;
