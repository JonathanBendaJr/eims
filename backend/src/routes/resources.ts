import { Router } from 'express';
import {
  getResources, getResourceById, createWebService, createDatabaseResource, createNetworkResource,
  updateResource, deleteResource, getMonitoringHistory, getDashboardStats,
} from '../controllers/resourceController';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/dashboard/stats', getDashboardStats);
router.get('/', getResources);
router.get('/:id', getResourceById);
router.get('/:id/history', getMonitoringHistory);
router.post('/web-service', authorize('resources:create'), createWebService);
router.post('/database', authorize('resources:create'), createDatabaseResource);
router.post('/network', authorize('resources:create'), createNetworkResource);
router.put('/:id', authorize('resources:update'), updateResource);
router.delete('/:id', authorize('resources:delete'), deleteResource);

export default router;
