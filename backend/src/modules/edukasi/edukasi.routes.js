import { Router } from 'express';
import {
  getDaftarEdukasi,
  getDetailEdukasi,
  tambahUlasanEdukasi,
  editUlasanEdukasi,
} from './edukasi.controller.js';
import { optionalToken, verifyToken } from '../../middleware/authMiddleware.js';

const router = Router();

router.get('/', optionalToken, getDaftarEdukasi);
router.get('/:id_konten', optionalToken, getDetailEdukasi);
router.post('/:id_konten/ulasan', verifyToken, tambahUlasanEdukasi);
router.put('/ulasan/:id_ulasan', verifyToken, editUlasanEdukasi);

export default router;
