import { Router } from 'express';
import { getEmailConfig, saveEmailConfig, testEmail, getNotificationLogs } from '../controllers/notificationController';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/email-config', getEmailConfig);
router.post('/email-config', authorize('settings:update'), saveEmailConfig);
router.post('/test-email', authorize('settings:update'), testEmail);
router.get('/logs', getNotificationLogs);

export default router;
