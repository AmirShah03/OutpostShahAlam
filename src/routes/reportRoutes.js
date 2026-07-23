const express = require('express');
const router = express.Router();
const { authenticate, requireRole } = require('../middleware/auth');
const {
    generateReport,
    getReports,
    getReportById,
    getReportByMonth,
    updateReport,
    deleteReport,
    exportReport
} = require('../controllers/reportController');

router.use(authenticate);
router.use(requireRole('staff', 'manager'));

router.post('/generate', generateReport);
router.get('/', getReports);
router.get('/:id/export', exportReport);
router.get('/:month/:year', getReportByMonth);
router.get('/:id', getReportById);
router.put('/:id', updateReport);
router.delete('/:id', deleteReport);

module.exports = router;
