import { Router } from 'express';
import {
  getIncidents, getIncidentById, acknowledgeIncident, updateIncidentStatus, addIncidentNote, getIncidentStats,
} from '../controllers/incidentController';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/', getIncidents);
router.get('/stats', getIncidentStats);
router.get('/:id', getIncidentById);
router.post('/:id/acknowledge', authorize('incidents:update'), acknowledgeIncident);
router.put('/:id/status', authorize('incidents:update'), updateIncidentStatus);
router.post('/:id/notes', authorize('incidents:update'), addIncidentNote);

export default router;
