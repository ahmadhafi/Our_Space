/**
 * Auth Routes — Login, Refresh, Logout, Me
 * JWT access token (15min) + refresh token (7d) via httpOnly cookies
 * Refresh token rotation: each refresh invalidates old token
 */

const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { body, validationResult } = require('express-validator');
const { getDb } = require('../db/connection');
const { authenticateToken } = require('../middleware/auth');
const { loginLimiter, passwordResetLimiter } = require('../middleware/rateLimit');

const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_EXPIRY_DAYS = 7;

function generateAccessToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, is_admin: Boolean(user.is_admin) },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_EXPIRY }
  );
}

function generateRefreshToken() {
  return crypto.randomBytes(64).toString('hex');
}

function setCookies(res, accessToken, refreshToken) {
  const isProduction = process.env.NODE_ENV === 'production';
  
  res.cookie('access_token', accessToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    maxAge: 15 * 60 * 1000 // 15 minutes
  });

  res.cookie('refresh_token', refreshToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000 // 7 days
  });
}

function clearCookies(res) {
  const isProduction = process.env.NODE_ENV === 'production';
  res.clearCookie('access_token', { httpOnly: true, secure: isProduction, sameSite: 'lax' });
  res.clearCookie('refresh_token', { httpOnly: true, secure: isProduction, sameSite: 'lax', path: '/api/auth' });
}

const { sendPasswordResetEmail } = require('../services/emailService');

function maskEmail(email) {
  if (!email || !email.includes('@')) return '';
  const [local, domain] = email.split('@');
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

// POST /api/auth/login
router.post('/login',
  loginLimiter,
  [
    body('username').trim().notEmpty().withMessage('Username is required'),
    body('password').notEmpty().withMessage('Password is required')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { username, password } = req.body;

      // Allow login by username OR email
      const { rows: users } = await db.query(
        'SELECT id, username, email, password_hash, display_name, avatar, is_admin, language FROM users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($1)',
        [username]
      );
      const user = users[0];
      
      if (!user) {
        return res.status(401).json({ error: 'Invalid username or password' });
      }

      const validPassword = await bcrypt.compare(password, user.password_hash);
      if (!validPassword) {
        return res.status(401).json({ error: 'Invalid username or password' });
      }

      const accessToken = generateAccessToken(user);
      const refreshToken = generateRefreshToken();
      const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();

      // Clean up old refresh tokens for this user
      await db.query('DELETE FROM refresh_tokens WHERE user_id = $1', [user.id]);
      
      // Store new refresh token
      await db.query('INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)', [user.id, refreshToken, expiresAt]);
      
      // Log activity
      await db.query(
        'INSERT INTO activity_logs (user_id, action_type, description, metadata, created_at) VALUES ($1, $2, $3, $4, $5)',
        [user.id, 'USER_LOGIN', `${user.username} logged in`, '{}', new Date().toISOString()]
      );

      setCookies(res, accessToken, refreshToken);

      res.json({
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          display_name: user.display_name,
          avatar: user.avatar,
          is_admin: Boolean(user.is_admin),
          language: user.language || 'en'
        }
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// POST /api/auth/refresh
router.post('/refresh', async (req, res) => {
  const token = req.cookies?.refresh_token;
  if (!token) {
    return res.status(401).json({ error: 'No refresh token' });
  }

  try {
    const db = getDb();
    const { rows: tokens } = await db.query('SELECT * FROM refresh_tokens WHERE token = $1', [token]);
    const stored = tokens[0];

    if (!stored) {
      clearCookies(res);
      return res.status(401).json({ error: 'Invalid refresh token' });
    }

    if (new Date(stored.expires_at) < new Date()) {
      await db.query('DELETE FROM refresh_tokens WHERE id = $1', [stored.id]);
      clearCookies(res);
      return res.status(401).json({ error: 'Refresh token expired' });
    }

    const { rows: users } = await db.query('SELECT id, username, email, display_name, avatar, is_admin, language FROM users WHERE id = $1', [stored.user_id]);
    const user = users[0];
    
    if (!user) {
      clearCookies(res);
      return res.status(401).json({ error: 'User not found' });
    }

    // Rotate refresh token
    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();

    await db.query('DELETE FROM refresh_tokens WHERE id = $1', [stored.id]);
    await db.query('INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)', [user.id, newRefreshToken, expiresAt]);

    setCookies(res, newAccessToken, newRefreshToken);

    res.json({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        display_name: user.display_name,
        avatar: user.avatar,
        is_admin: Boolean(user.is_admin),
        language: user.language || 'en'
      }
    });
  } catch (err) {
    console.error('Refresh error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/auth/logout
router.post('/logout', authenticateToken, async (req, res) => {
  try {
    const db = getDb();
    const refreshToken = req.cookies?.refresh_token;

    if (refreshToken) {
      await db.query('DELETE FROM refresh_tokens WHERE token = $1', [refreshToken]);
    }
    await db.query('DELETE FROM refresh_tokens WHERE user_id = $1', [req.user.id]);

    await db.query(
      'INSERT INTO activity_logs (user_id, action_type, description, metadata, created_at) VALUES ($1, $2, $3, $4, $5)',
      [req.user.id, 'USER_LOGOUT', `${req.user.username} logged out`, '{}', new Date().toISOString()]
    );

    clearCookies(res);
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/auth/me
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query(
      'SELECT id, username, email, display_name, avatar, bio, join_date, theme_preset, accent_color, bg_color, split_ratio_percent, is_admin, language FROM users WHERE id = $1',
      [req.user.id]
    );
    const user = rows[0];

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ user });
  } catch (err) {
    console.error('Me error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/auth/password
router.put('/password',
  authenticateToken,
  [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    body('newPassword').isLength({ min: 6 }).withMessage('New password must be at least 6 characters')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { currentPassword, newPassword } = req.body;

      const { rows } = await db.query('SELECT id, password_hash FROM users WHERE id = $1', [req.user.id]);
      const user = rows[0];
      
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const validPassword = await bcrypt.compare(currentPassword, user.password_hash);
      if (!validPassword) {
        return res.status(400).json({ error: 'Incorrect current password' });
      }

      const newPasswordHash = await bcrypt.hash(newPassword, 10);
      await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [newPasswordHash, req.user.id]);

      // Revoke all previously issued refresh tokens and rotate a clean session for current device
      await db.query('DELETE FROM refresh_tokens WHERE user_id = $1', [req.user.id]);
      const freshAccessToken = generateAccessToken({
        id: req.user.id,
        username: req.user.username,
        is_admin: req.user.is_admin
      });
      const freshRefreshToken = generateRefreshToken();
      const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();
      await db.query(
        'INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)',
        [req.user.id, freshRefreshToken, expiresAt]
      );
      setCookies(res, freshAccessToken, freshRefreshToken);

      await db.query(
        'INSERT INTO activity_logs (user_id, action_type, description, metadata, created_at) VALUES ($1, $2, $3, $4, $5)',
        [req.user.id, 'PROFILE_UPDATED', `User changed their password`, '{}', new Date().toISOString()]
      );

      res.json({ message: 'Password updated successfully' });
    } catch (err) {
      console.error('Change password error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// POST /api/auth/forgot-password — Request 6-digit password reset code sent to user's email
router.post('/forgot-password',
  passwordResetLimiter,
  [
    body('identifier').trim().notEmpty().withMessage('Masukkan username atau email Anda')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const identifier = req.body.identifier.trim();

      const { rows } = await db.query(
        'SELECT id, username, display_name, email FROM users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($1)',
        [identifier]
      );
      const user = rows[0];

      if (!user) {
        return res.status(404).json({ error: 'Akun dengan username atau email tersebut tidak ditemukan.' });
      }

      if (!user.email) {
        return res.status(400).json({
          error: `Akun @${user.username} belum memiliki email terdaftar. Mintalah pasangan Anda untuk login dan mengatur email/password Anda di halaman Profile, atau gunakan perintah CLI di terminal cPanel.`
        });
      }

      // Generate full 6-digit OTP code (100000..999999) and store SHA-256 hash only
      const code = String(crypto.randomInt(100000, 1000000));
      const codeHash = crypto.createHash('sha256').update(`${user.id}:${code}`).digest('hex');
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 minutes

      // Invalidate old codes for this user
      await db.query('DELETE FROM password_resets WHERE user_id = $1', [user.id]);

      // Save hashed reset code
      await db.query(
        'INSERT INTO password_resets (user_id, code, expires_at) VALUES ($1, $2, $3)',
        [user.id, codeHash, expiresAt]
      );

      try {
        const emailResult = await sendPasswordResetEmail({
          to: user.email,
          username: user.username,
          displayName: user.display_name,
          code
        });

        return res.json({
          message: `Kode verifikasi 6 digit telah dikirim ke email ${maskEmail(user.email)}`,
          maskedEmail: maskEmail(user.email),
          username: user.username,
          delivery: emailResult.method || 'email'
        });
      } catch (emailErr) {
        console.warn('Email delivery failed, attempting partner push fallback:', emailErr.message);

        // Automatic fallback: send OTP via Push Notification to partner's device
        try {
          const { sendPushToPartner } = require('../services/pushService');
          const partnerPush = await sendPushToPartner(user.id, {
            title: `Reset Password @${user.username}`,
            body: `Kode OTP reset password: ${code} (berlaku 15 menit). Sampaikan ke pasangan Anda.`,
            url: '/profile'
          });
          if (partnerPush && partnerPush.sent > 0) {
            return res.json({
              message: `Server email belum aktif, namun kode 6 digit telah otomatis dikirim lewat Push Notification ke HP pasangan Anda! Mintalah kode tersebut untuk melanjutkan.`,
              maskedEmail: maskEmail(user.email),
              username: user.username,
              delivery: 'partner_push'
            });
          }
        } catch (pushErr) {
          console.warn('Partner push fallback also unavailable:', pushErr.message);
        }

        return res.status(500).json({
          error: `Gagal mengirim email reset password (${emailErr.message}). Tambahkan RESEND_API_KEY atau SMTP_HOST/SMTP_USER/SMTP_PASS di cPanel Environment Variables, atau minta pasangan me-reset dari halaman Profile.`
        });
      }
    } catch (err) {
      console.error('Forgot password error:', err);
      res.status(500).json({
        error: 'Terjadi kesalahan saat memproses reset password.'
      });
    }
  }
);

// POST /api/auth/reset-password — Verify 6-digit code and set new password
router.post('/reset-password',
  passwordResetLimiter,
  [
    body('identifier').trim().notEmpty().withMessage('Username atau email diperlukan'),
    body('code').trim().isLength({ min: 6, max: 6 }).withMessage('Kode verifikasi harus 6 digit'),
    body('newPassword').isLength({ min: 6 }).withMessage('Password baru minimal 6 karakter')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { identifier, code, newPassword } = req.body;

      const { rows: users } = await db.query(
        'SELECT id, username FROM users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($1)',
        [identifier.trim()]
      );
      const user = users[0];

      if (!user) {
        return res.status(404).json({ error: 'Akun tidak ditemukan.' });
      }

      const { rows: resets } = await db.query(
        'SELECT * FROM password_resets WHERE user_id = $1 AND used = FALSE ORDER BY created_at DESC LIMIT 1',
        [user.id]
      );
      const resetRecord = resets[0];

      const submittedHash = crypto.createHash('sha256').update(`${user.id}:${code.trim()}`).digest('hex');
      const storedCode = String(resetRecord?.code || '');
      const hashMatches =
        storedCode.length === submittedHash.length &&
        crypto.timingSafeEqual(Buffer.from(storedCode), Buffer.from(submittedHash));

      if (!resetRecord || !hashMatches) {
        return res.status(400).json({ error: 'Kode verifikasi salah atau sudah tidak berlaku.' });
      }

      if (new Date(resetRecord.expires_at) < new Date()) {
        await db.query('DELETE FROM password_resets WHERE id = $1', [resetRecord.id]);
        return res.status(400).json({ error: 'Kode verifikasi sudah kedaluwarsa (lebih dari 15 menit). Silakan minta kode baru.' });
      }

      const newPasswordHash = await bcrypt.hash(newPassword, 10);
      await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [newPasswordHash, user.id]);
      await db.query('DELETE FROM password_resets WHERE user_id = $1', [user.id]);
      await db.query('DELETE FROM refresh_tokens WHERE user_id = $1', [user.id]);

      await db.query(
        'INSERT INTO activity_logs (user_id, action_type, description, metadata, created_at) VALUES ($1, $2, $3, $4, $5)',
        [user.id, 'PROFILE_UPDATED', `${user.username} reset their password via email verification`, '{}', new Date().toISOString()]
      );

      res.json({ message: 'Password berhasil diubah! Silakan login dengan password baru Anda.' });
    } catch (err) {
      console.error('Reset password error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// PUT /api/auth/partner-recovery — Allow logged-in partner to help set partner's email & reset partner's password
router.put('/partner-recovery',
  authenticateToken,
  [
    body('partnerUsername').trim().notEmpty().withMessage('Partner username is required'),
    body('email').optional({ checkFalsy: true }).trim().isEmail().withMessage('Please enter a valid email address'),
    body('newPassword').optional({ checkFalsy: true }).isLength({ min: 6 }).withMessage('New password must be at least 6 characters')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const { partnerUsername, email, newPassword } = req.body;

      const { rows } = await db.query('SELECT id, username FROM users WHERE username = $1 AND id != $2', [partnerUsername, req.user.id]);
      const partner = rows[0];

      if (!partner) {
        return res.status(404).json({ error: 'Partner account not found' });
      }

      const changes = [];
      if (email !== undefined) {
        const cleanEmail = email.trim().toLowerCase() || null;
        if (cleanEmail) {
          const { rows: emailTaken } = await db.query(
            'SELECT id FROM users WHERE LOWER(email) = $1 AND id != $2',
            [cleanEmail, partner.id]
          );
          if (emailTaken.length > 0) {
            return res.status(400).json({ error: 'Email is already used by another account' });
          }
        }
        await db.query('UPDATE users SET email = $1 WHERE id = $2', [cleanEmail, partner.id]);
        changes.push('email');
      }

      if (newPassword) {
        const newHash = await bcrypt.hash(newPassword, 10);
        await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, partner.id]);
        changes.push('password');
      }

      if (changes.length === 0) {
        return res.status(400).json({ error: 'Provide email or new password to update' });
      }

      await db.query(
        'INSERT INTO activity_logs (user_id, action_type, description, metadata, created_at) VALUES ($1, $2, $3, $4, $5)',
        [req.user.id, 'PROFILE_UPDATED', `${req.user.username} helped recover @${partner.username} (${changes.join(' & ')})`, '{}', new Date().toISOString()]
      );

      res.json({ message: `Berhasil memperbarui ${changes.join(' & ')} untuk @${partner.username}!` });
    } catch (err) {
      console.error('Partner recovery error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

module.exports = router;
