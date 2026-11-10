import { Router } from 'express';
import { getDatabase } from '../db/database.js';
import { authenticateToken, requireWrite, requireDelete } from '../middleware/auth.js';
import { syncDictionaryAndSpecifications } from '../services/dictionarySyncService.js';

const router = Router();

// Protect all dictionary endpoints with authentication
router.use(authenticateToken);

// 1. Get dictionary filter options
router.get('/filters', (req, res) => {
  try {
    const types = ['Exterior', 'Interior', 'Safety', 'Audio', 'Technical', 'N/A'];
    res.json({
      success: true,
      filters: { types }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Query dictionary items with search, filters, and backend pagination
router.get('/', (req, res) => {
  try {
    const db = getDatabase();
    const { search = '', optionType = '', limit = 50, offset, page = 1 } = req.query;

    let baseQuery = `FROM specification_dictionary WHERE 1=1`;
    const params = [];

    if (optionType && optionType !== 'All') {
      baseQuery += ` AND option_type = ?`;
      params.push(optionType);
    }
    if (search.trim()) {
      const s = `%${search.trim()}%`;
      baseQuery += ` AND (option_code LIKE ? OR option_value LIKE ? OR customer_description LIKE ?)`;
      params.push(s, s, s);
    }

    // 1. Count total matches
    const countSql = `SELECT COUNT(*) as total ${baseQuery}`;
    const { total } = db.prepare(countSql).get(...params);

    // 2. Pagination calculation
    const isAll = limit === 'all' || limit === '-1';
    const limitNum = isAll ? -1 : Math.max(1, parseInt(limit, 10) || 50);
    const pageNum = isAll ? 1 : Math.max(1, parseInt(page, 10) || 1);
    const totalPages = isAll ? 1 : Math.max(1, Math.ceil(total / limitNum));
    const validPage = Math.min(pageNum, totalPages);
    const offsetNum = offset !== undefined ? Math.max(0, parseInt(offset, 10) || 0) : (isAll ? 0 : (validPage - 1) * limitNum);

    // 3. Query paginated records
    let query = `SELECT * ${baseQuery} ORDER BY option_code ASC, option_value ASC`;
    const queryParams = [...params];
    if (!isAll) {
      query += ` LIMIT ? OFFSET ?`;
      queryParams.push(limitNum, offsetNum);
    }

    const items = db.prepare(query).all(...queryParams);

    // Summary statistics
    const stats = db.prepare(`
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN option_type = 'Exterior' THEN 1 ELSE 0 END) as exterior,
        SUM(CASE WHEN option_type = 'Interior' THEN 1 ELSE 0 END) as interior,
        SUM(CASE WHEN option_type = 'Safety' THEN 1 ELSE 0 END) as safety,
        SUM(CASE WHEN option_type = 'Audio' THEN 1 ELSE 0 END) as audio,
        SUM(CASE WHEN option_type = 'Technical' THEN 1 ELSE 0 END) as technical,
        SUM(CASE WHEN option_type = 'N/A' OR option_type IS NULL THEN 1 ELSE 0 END) as na
      FROM specification_dictionary
    `).get();

    res.json({
      success: true,
      total,
      page: isAll ? 1 : validPage,
      limit: isAll ? 'all' : limitNum,
      totalPages,
      stats,
      items
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Create or upsert a dictionary rule (by option_code + option_value)
router.post('/', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { option_code, option_value, customer_description, option_type = 'N/A', is_highlighted = 0 } = req.body;

    if (!option_code || !option_value || !customer_description) {
      return res.status(400).json({
        success: false,
        error: 'Option Code, Option Value, and Customer Description are all required.'
      });
    }

    const optCode = String(option_code).trim().toUpperCase();
    const optVal = String(option_value).trim();
    const custDesc = String(customer_description).trim().toUpperCase();
    const optType = option_type || 'N/A';
    const highlighted = is_highlighted ? 1 : 0;

    const stmt = db.prepare(`
      INSERT INTO specification_dictionary
        (option_code, option_value, customer_description, option_type, is_highlighted, updated_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(option_code, option_value) DO UPDATE SET
        customer_description = excluded.customer_description,
        option_type = excluded.option_type,
        is_highlighted = excluded.is_highlighted,
        updated_at = CURRENT_TIMESTAMP
    `);

    stmt.run(optCode, optVal, custDesc, optType, highlighted);

    const saved = db.prepare(`
      SELECT * FROM specification_dictionary 
      WHERE option_code = ? AND option_value = ?
    `).get(optCode, optVal);

    if (req.emitChange) {
      req.emitChange('dictionary', 'create', saved);
    }

    res.json({
      success: true,
      message: `Successfully saved dictionary rule for ${optCode} - ${optVal}.`,
      item: saved
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3.5 Bulk update multiple dictionary rules
router.put('/bulk-update', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { updates } = req.body;

    if (!Array.isArray(updates) || updates.length === 0) {
      return res.status(400).json({ success: false, error: 'Updates must be a non-empty array.' });
    }

    const updateStmt = db.prepare(`
      UPDATE specification_dictionary
      SET customer_description = ?, option_type = ?, is_highlighted = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    const selectStmt = db.prepare('SELECT * FROM specification_dictionary WHERE id = ?');

    const updateTx = db.transaction(() => {
      let updatedCount = 0;
      for (const item of updates) {
        if (!item.id) continue;
        const existing = selectStmt.get(item.id);
        if (!existing) continue;

        const custDesc = item.customer_description !== undefined
          ? String(item.customer_description).trim().toUpperCase()
          : existing.customer_description.toUpperCase();
        const optType = item.option_type !== undefined ? item.option_type : existing.option_type;
        const highlighted = item.is_highlighted !== undefined ? (item.is_highlighted ? 1 : 0) : (existing.is_highlighted || 0);

        const info = updateStmt.run(custDesc, optType, highlighted, item.id);
        if (info.changes > 0) updatedCount++;
      }
      return updatedCount;
    });

    const count = updateTx();

    if (req.emitChange) {
      req.emitChange('dictionary', 'update', { bulk: true, count });
    }

    res.json({
      success: true,
      updatedCount: count,
      message: `Successfully saved ${count} dictionary rule(s).`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Update an existing dictionary rule by ID
router.put('/:id', requireWrite, (req, res) => {
  try {
    const db = getDatabase();
    const { id } = req.params;
    const { customer_description, option_type, is_highlighted } = req.body;

    const existing = db.prepare('SELECT * FROM specification_dictionary WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Dictionary rule not found.' });
    }

    const custDesc = customer_description !== undefined ? String(customer_description).trim().toUpperCase() : existing.customer_description.toUpperCase();
    const optType = option_type !== undefined ? option_type : existing.option_type;
    const highlighted = is_highlighted !== undefined ? (is_highlighted ? 1 : 0) : (existing.is_highlighted || 0);

    db.prepare(`
      UPDATE specification_dictionary
      SET customer_description = ?, option_type = ?, is_highlighted = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(custDesc, optType, highlighted, id);

    const updated = db.prepare('SELECT * FROM specification_dictionary WHERE id = ?').get(id);

    if (req.emitChange) {
      req.emitChange('dictionary', 'update', updated);
    }

    res.json({
      success: true,
      message: 'Dictionary rule updated.',
      item: updated
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Bulk delete multiple dictionary rules
router.delete('/bulk', requireDelete, (req, res) => {
  try {
    const db = getDatabase();
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, error: 'Please provide an array of IDs to delete.' });
    }

    const placeholders = ids.map(() => '?').join(',');
    const stmt = db.prepare(`DELETE FROM specification_dictionary WHERE id IN (${placeholders})`);
    const info = stmt.run(...ids);

    if (req.emitChange) {
      req.emitChange('dictionary', 'delete', { ids, count: info.changes });
    }

    res.json({
      success: true,
      deletedCount: info.changes,
      message: `Successfully deleted ${info.changes} dictionary rule(s).`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Delete all dictionary rules
router.delete('/all', requireDelete, (req, res) => {
  try {
    const db = getDatabase();
    const info = db.prepare('DELETE FROM specification_dictionary').run();

    if (req.emitChange) {
      req.emitChange('dictionary', 'delete', { all: true, count: info.changes });
    }

    res.json({
      success: true,
      deletedCount: info.changes,
      message: `Successfully deleted all ${info.changes} dictionary rules.`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7. Delete a dictionary rule by ID
router.delete('/:id', requireDelete, (req, res) => {
  try {
    const db = getDatabase();
    const { id } = req.params;

    const existing = db.prepare('SELECT * FROM specification_dictionary WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Dictionary rule not found.' });
    }

    db.prepare('DELETE FROM specification_dictionary WHERE id = ?').run(id);

    if (req.emitChange) {
      req.emitChange('dictionary', 'delete', { id, item: existing });
    }

    res.json({
      success: true,
      message: `Deleted dictionary rule for ${existing.option_code} - ${existing.option_value}.`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Propagate dictionary descriptions and types to all matching vehicles in model_specifications
router.post('/sync-to-specifications', requireWrite, (req, res) => {
  try {
    const db = getDatabase();

    const result = syncDictionaryAndSpecifications(db);

    if (req.emitChange) {
      req.emitChange('dictionary', 'update', { syncedCount: result.totalUpdated, newEntries: result.newDictEntries });
      req.emitChange('specifications', 'update', { syncedCount: result.totalUpdated });
    }

    res.json({
      success: true,
      message: `Propagated dictionary rules to ${result.totalUpdated} vehicle specifications across all vehicles (${result.exactUpdated} exact matches, ${result.fallbackUpdated} category fallbacks).`,
      stats: result
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
