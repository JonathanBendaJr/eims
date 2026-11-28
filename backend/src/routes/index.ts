import { Router } from 'express';
import authRoutes from './auth';
import userRoutes from './users';
import resourceRoutes from './resources';
import monitoringRoutes from './monitoring';
import incidentRoutes from './incidents';
import notificationRoutes from './notifications';
import auditRoutes from './audit';
import reportRoutes from './reports';
import settingsRoutes from './settings';
import teamsRoutes from './teams';
import publicRoutes from './public';

const router = Router();

router.use('/public', publicRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/resources', resourceRoutes);
router.use('/monitoring', monitoringRoutes);
router.use('/incidents', incidentRoutes);
router.use('/notifications', notificationRoutes);
router.use('/audit', auditRoutes);
router.use('/reports', reportRoutes);
router.use('/settings', settingsRoutes);
router.use('/teams', teamsRoutes);

export default router;
