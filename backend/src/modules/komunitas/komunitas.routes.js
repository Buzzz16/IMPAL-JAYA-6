import { Router } from 'express';
import {
  getFeedKomunitas,
  createPostKomunitas,
  createLaporanPolusi,
  getDetailPostKomunitas,
  updatePostKomunitas,
  deletePostKomunitas,
  toggleLikePost,
  addCommentToPost,
} from './komunitas.controller.js';
import { optionalToken, verifyToken } from '../../middleware/authMiddleware.js';

const router = Router();

router.get('/feed', optionalToken, getFeedKomunitas);
router.get('/post/:id_post', optionalToken, getDetailPostKomunitas);

// Seluruh aksi tulis & interaksi komunitas wajib login (JWT valid + akun aktif)
router.post('/post', verifyToken, createPostKomunitas);
router.post('/lapor', verifyToken, createLaporanPolusi);
router.put('/post/:id_post', verifyToken, updatePostKomunitas);
router.delete('/post/:id_post', verifyToken, deletePostKomunitas);
router.post('/post/:id_post/like', verifyToken, toggleLikePost);
router.post('/post/:id_post/komentar', verifyToken, addCommentToPost);

export default router;
