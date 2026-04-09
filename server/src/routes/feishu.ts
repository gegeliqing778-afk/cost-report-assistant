import { Router, Request, Response } from 'express';
import { syncToFeishu, testFeishuConnection } from '../services/feishu';

const router = Router();

// POST /api/feishu/sync
router.post('/sync', async (req: Request, res: Response) => {
  try {
    const { records } = req.body;
    if (!records || !Array.isArray(records)) {
      return res.status(400).json({ error: '缺少 records 数组' });
    }
    const result = await syncToFeishu(records);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/feishu/status
router.get('/status', async (_req: Request, res: Response) => {
  try {
    const result = await testFeishuConnection();
    res.json(result);
  } catch (error: any) {
    res.json({ ok: false, error: error.message });
  }
});

export default router;
