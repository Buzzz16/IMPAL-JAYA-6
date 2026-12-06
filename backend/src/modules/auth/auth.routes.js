import { Router } from 'express';
import {
  login,
  register,
  forgotPassword,
  sendOtp,
  googleAuth,
  completeGoogleSignup,
} from './auth.controller.js';
import { createRateLimiter } from '../../middleware/securityMiddleware.js';

const router = Router();

const authAttemptLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  devMax: 150,
  keyPrefix: 'auth-attempt',
  message: 'Terlalu banyak percobaan autentikasi. Silakan tunggu beberapa menit.',
});

const otpSendLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 6,
  devMax: 30,
  keyPrefix: 'auth-otp',
  message: 'Terlalu banyak permintaan pengiriman OTP. Silakan coba lagi beberapa menit lagi.',
});

router.post('/login', authAttemptLimiter, login);
router.post('/register', authAttemptLimiter, register);
router.post('/send-otp', otpSendLimiter, sendOtp);
router.post('/google', authAttemptLimiter, googleAuth);
router.post('/google/complete', authAttemptLimiter, completeGoogleSignup);
router.post('/forgot-password', authAttemptLimiter, forgotPassword);
router.post('/reset-password', authAttemptLimiter, forgotPassword);

export default router;
