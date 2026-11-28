import { Router } from 'express';
import { getUsers, getUserById, createUser, updateUser, deleteUser, resetUserPassword, getRoles, getPermissions } from '../controllers/userController';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/', authorize('users:read'), getUsers);
router.get('/roles', getRoles);
router.get('/permissions', getPermissions);
router.get('/:id', authorize('users:read'), getUserById);
router.post('/', authorize('users:create'), createUser);
router.put('/:id', authorize('users:update'), updateUser);
router.delete('/:id', authorize('users:delete'), deleteUser);
router.post('/:id/reset-password', authorize('users:update'), resetUserPassword);

export default router;
