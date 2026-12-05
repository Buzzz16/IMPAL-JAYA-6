import { Router } from 'express';
import { getPublicFaq } from './faq.controller.js';

const router = Router();

// Endpoint publik: GET /api/faq
router.get('/', getPublicFaq);

export default router;
