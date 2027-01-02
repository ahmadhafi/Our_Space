/**
 * Auth Middleware — JWT verification via httpOnly cookie
 * Fail-closed if JWT_SECRET is missing or insecurely short in production.
 */

const jwt = require('jsonwebtoken');

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || (process.env.NODE_ENV === 'production' && secret.length < 16)) {
    throw new Error('Server JWT_SECRET is not securely configured');
  }
  return secret;
}

function authenticateToken(req, res, next) {
  const token = req.cookies?.access_token;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  let secret;
  try {
    secret = getJwtSecret();
  } catch (cfgErr) {
    console.error('[Auth] Configuration error:', cfgErr.message);
    return res.status(500).json({ error: 'Authentication service misconfigured' });
  }

  try {
    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
    req.user = { id: decoded.id, username: decoded.username, is_admin: Boolean(decoded.is_admin) };
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired', code: 'TOKEN_EXPIRED' });
    }
    return res.status(401).json({ error: 'Invalid token' });
  }
}

module.exports = { authenticateToken, requireAuth: authenticateToken, getJwtSecret };
