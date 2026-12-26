/**
 * Rate Limiting — Endpoint protection against brute-force & abuse
 */

const rateLimit = require('express-rate-limit');

const keyGenerator = (req) => {
  // Use X-Forwarded-For when behind LiteSpeed / Nginx proxy
  return req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip;
};

const skipInTest = () => process.env.NODE_ENV === 'test';

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: { error: 'Too many login attempts. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator
});

const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 6,
  skip: skipInTest,
  message: { error: 'Too many password reset requests. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator
});

const aiChatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  skip: skipInTest,
  message: { error: 'Too many AI requests. Please pause for a few minutes and try again.' },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator
});

const backupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skip: skipInTest,
  message: { error: 'Too many backup/restore requests. Please wait a few minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator
});

const publicRsvpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skip: skipInTest,
  message: { error: 'Too many RSVP requests. Please try again in a few minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator
});

module.exports = { loginLimiter, passwordResetLimiter, aiChatLimiter, backupLimiter, publicRsvpLimiter };
