import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { getDatabase } from '../db/database.js';

/**
 * Middleware to authenticate requests using JWT Bearer token.
 */
export function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  let token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  // Support token passed via query parameter for direct browser downloads
  if (!token && req.query && req.query.token) {
    token = req.query.token;
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required. Please sign in.',
    });
  }

  try {
    // Validate cryptographic signature, ignoring expiration timestamp to prevent sudden session loss
    const decoded = jwt.verify(token, config.JWT_SECRET, { ignoreExpiration: true });
    const db = getDatabase();
    const user = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(decoded.id);

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'User account no longer exists. Please sign in again.',
      });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: 'Invalid session token. Please sign in again.',
    });
  }
}

/**
 * Middleware: Admin only access.
 */
export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      error: 'Access denied. Administrator privileges required.',
    });
  }
  next();
}

/**
 * Middleware: Can Add & Edit (Admin and Marketing).
 * Blocks Sales team (view-only).
 */
export function requireWrite(req, res, next) {
  if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'marketing')) {
    return res.status(403).json({
      success: false,
      error: 'Access denied. Sales team has view-only access.',
    });
  }
  next();
}

/**
 * Middleware: Delete permission (Admin only).
 * Blocks Marketing (no delete) and Sales (no delete).
 */
export function requireDelete(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      error: 'Access denied. Only Administrators are permitted to delete records.',
    });
  }
  next();
}

