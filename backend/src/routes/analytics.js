const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');
const { getAnalyticsSummary } = require('../services/analyticsService');
const { exportMongoToSqlite } = require('../services/exportService');

const router = express.Router();

// Reporting contains platform-wide operational data, so every analytics route is admin-only.
router.use(authenticate, requireRole('admin'));

router.get('/summary', (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;
    const summary = getAnalyticsSummary({ startDate, endDate });
    res.json(summary);
  } catch (err) {
    next(err);
  }
});

router.post('/export', async (req, res, next) => {
  try {
    const result = await exportMongoToSqlite();
    res.json({
      message: 'SQLite reporting snapshot refreshed atomically',
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
