import { Router } from 'express';
import {
  getAdminFaq,
  createFaq,
  updateFaq,
  deleteFaq,
} from './faq.controller.js';
import { verifyToken, requireAdmin } from '../../middleware/authMiddleware.js';

const router = Router();

// Seluruh endpoint di bawah wajib menggunakan JWT dengan role ADMIN.
router.use(verifyToken, requireAdmin);

router.get('/', getAdminFaq);
router.post('/', createFaq);
router.put('/:id', updateFaq);
router.delete('/:id', deleteFaq);

export default router;
