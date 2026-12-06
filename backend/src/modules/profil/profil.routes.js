import { Router } from 'express';
import { getProfil, updateProfil, getMyReports } from './profil.controller.js';
import { optionalToken, verifyToken } from '../../middleware/authMiddleware.js';

const router = Router();

router.get('/', optionalToken, getProfil);
router.put('/', verifyToken, updateProfil);
router.get('/laporan', verifyToken, getMyReports);

export default router;
