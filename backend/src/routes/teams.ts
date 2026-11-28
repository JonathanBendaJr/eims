import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth';
import {
  getTeams,
  getTeamById,
  createTeam,
  updateTeam,
  deleteTeam,
  addTeamMember,
  updateTeamMember,
  removeTeamMember,
} from '../controllers/teamController';

const router = Router();

router.use(authenticate);

router.get('/', getTeams);
router.get('/:id', getTeamById);
router.post('/', authorize('settings:update'), createTeam);
router.put('/:id', authorize('settings:update'), updateTeam);
router.delete('/:id', authorize('settings:update'), deleteTeam);

router.post('/:id/members', authorize('settings:update'), addTeamMember);
router.put('/:id/members/:userId', authorize('settings:update'), updateTeamMember);
router.delete('/:id/members/:userId', authorize('settings:update'), removeTeamMember);

export default router;
