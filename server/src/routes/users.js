import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { getDatabase } from '../db/database.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';

const router = Router();

// All routes in /api/users require Admin role
router.use(authenticateToken);
router.use(requireAdmin);

/**
 * GET /api/users
 * List all users in system (excluding password_hash)
 */
router.get('/', (req, res) => {
  try {
    const db = getDatabase();
    const users = db.prepare(`
      SELECT id, username, role, created_at, updated_at 
      FROM users 
      ORDER BY 
        CASE role WHEN 'admin' THEN 1 WHEN 'marketing' THEN 2 ELSE 3 END ASC,
        id ASC
    `).all();

    res.json({
      success: true,
      users,
    });
  } catch (err) {
    console.error('List users error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/users
 * Admin creates a new user (Role can only be 'marketing' or 'sales'. Single admin rule strictly enforced.)
 */
router.post('/', (req, res) => {
  try {
    const { username, password, role } = req.body;

    if (!username || !password || !role) {
      return res.status(400).json({
        success: false,
        error: 'Username, password, and role are required.',
      });
    }

    const cleanUsername = String(username).trim();
    const cleanRole = String(role).trim().toLowerCase();

    // Enforce SINGLE ADMIN RULE: Never allow creating duplicate admins
    if (cleanRole === 'admin') {
      return res.status(400).json({
        success: false,
        error: 'Only one admin account is allowed. Duplicate admins cannot be created.',
      });
    }

    if (!['marketing', 'sales'].includes(cleanRole)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid role. Role must be either "marketing" or "sales".',
      });
    }

    if (cleanUsername.length < 3) {
      return res.status(400).json({
        success: false,
        error: 'Username must be at least 3 characters long.',
      });
    }

    if (String(password).length < 6) {
      return res.status(400).json({
        success: false,
        error: 'Password must be at least 6 characters long.',
      });
    }

    const db = getDatabase();

    // Check if username already exists
    const existing = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(cleanUsername);
    if (existing) {
      return res.status(400).json({
        success: false,
        error: `Username "${cleanUsername}" is already taken. Please choose another username.`,
      });
    }

    const hash = bcrypt.hashSync(String(password), 10);
    const result = db.prepare(`
      INSERT INTO users (username, password_hash, role)
      VALUES (?, ?, ?)
    `).run(cleanUsername, hash, cleanRole);

    const newUser = db.prepare('SELECT id, username, role, created_at, updated_at FROM users WHERE id = ?').get(result.lastInsertRowid);

    if (req.emitChange) {
      req.emitChange('users', 'create', newUser);
    }

    res.status(201).json({
      success: true,
      message: `User "${cleanUsername}" created successfully with role "${cleanRole}".`,
      user: newUser,
    });
  } catch (err) {
    console.error('Create user error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * PUT /api/users/:id/role
 * Admin updates a user's role (can switch between 'marketing' and 'sales'; admin role cannot be assigned or changed)
 */
router.put('/:id/role', (req, res) => {
  try {
    const targetUserId = req.params.id;
    const { role } = req.body;

    if (!role) {
      return res.status(400).json({
        success: false,
        error: 'Role is required.',
      });
    }

    const cleanRole = String(role).trim().toLowerCase();

    // Enforce SINGLE ADMIN RULE: Never allow promoting users to admin
    if (cleanRole === 'admin') {
      return res.status(400).json({
        success: false,
        error: 'Only one admin account is allowed. Cannot promote users to admin.',
      });
    }

    if (!['marketing', 'sales'].includes(cleanRole)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid role. Role must be either "marketing" or "sales".',
      });
    }

    const db = getDatabase();
    const target = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(targetUserId);

    if (!target) {
      return res.status(404).json({
        success: false,
        error: 'Target user not found.',
      });
    }

    // Protection: Primary admin account role can NEVER be changed
    if (target.role === 'admin') {
      return res.status(400).json({
        success: false,
        error: 'The primary admin account role cannot be changed.',
      });
    }

    if (target.role === cleanRole) {
      return res.json({
        success: true,
        message: `User "${target.username}" already has the "${cleanRole}" role.`,
        user: target,
      });
    }

    db.prepare(`
      UPDATE users 
      SET role = ?, updated_at = CURRENT_TIMESTAMP 
      WHERE id = ?
    `).run(cleanRole, target.id);

    const updatedUser = db.prepare('SELECT id, username, role, created_at, updated_at FROM users WHERE id = ?').get(target.id);

    if (req.emitChange) {
      req.emitChange('users', 'update', updatedUser);
    }

    res.json({
      success: true,
      message: `User "${target.username}" role updated to "${cleanRole}".`,
      user: updatedUser,
    });
  } catch (err) {
    console.error('Update user role error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * PUT /api/users/:id/reset-password
 * Admin resets any user's password directly without needing their old password
 */
router.put('/:id/reset-password', (req, res) => {
  try {
    const { newPassword } = req.body;
    const targetUserId = req.params.id;

    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({
        success: false,
        error: 'New password is required and must be at least 6 characters long.',
      });
    }

    const db = getDatabase();
    const target = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(targetUserId);

    if (!target) {
      return res.status(404).json({
        success: false,
        error: 'Target user not found.',
      });
    }

    const hash = bcrypt.hashSync(String(newPassword), 10);
    db.prepare(`
      UPDATE users 
      SET password_hash = ?, updated_at = CURRENT_TIMESTAMP 
      WHERE id = ?
    `).run(hash, target.id);

    if (req.emitChange) {
      req.emitChange('users', 'update', { id: target.id, username: target.username });
    }

    res.json({
      success: true,
      message: `Password for "${target.username}" has been successfully updated.`,
    });
  } catch (err) {
    console.error('Admin reset password error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * DELETE /api/users/:id
 * Admin deletes a user (Cannot delete the primary admin account)
 */
router.delete('/:id', (req, res) => {
  try {
    const targetUserId = req.params.id;
    const db = getDatabase();

    const target = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(targetUserId);

    if (!target) {
      return res.status(404).json({
        success: false,
        error: 'User not found.',
      });
    }

    // Protection: Primary admin account can NEVER be deleted
    if (target.role === 'admin') {
      return res.status(400).json({
        success: false,
        error: 'The primary admin account cannot be deleted.',
      });
    }

    db.prepare('DELETE FROM users WHERE id = ?').run(target.id);

    if (req.emitChange) {
      req.emitChange('users', 'delete', { id: target.id, username: target.username });
    }

    res.json({
      success: true,
      message: `User "${target.username}" has been deleted.`,
    });
  } catch (err) {
    console.error('Delete user error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;

