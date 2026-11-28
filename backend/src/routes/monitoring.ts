import { Router } from 'express';
import {
  getEngineStatusController, triggerCheck, testDatabaseConnection, testServiceConnection,
  testNetworkConnection, getLiveStatus, getAnalytics,
} from '../controllers/monitoringController';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/status', getEngineStatusController);
router.get('/live', getLiveStatus);
router.get('/analytics', getAnalytics);
router.post('/test/database', authorize('monitoring:execute'), testDatabaseConnection);
router.post('/test/service', authorize('monitoring:execute'), testServiceConnection);
router.post('/test/network', authorize('monitoring:execute'), testNetworkConnection);
router.post('/check/:id', authorize('monitoring:execute'), triggerCheck);

export default router;
