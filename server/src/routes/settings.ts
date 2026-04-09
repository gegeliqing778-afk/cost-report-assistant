import { Router, Request, Response } from 'express';
import { getDb, saveDb } from '../db/index';
import { testConnection as testAI, listModels } from '../services/ai';
import { testFeishuConnection } from '../services/feishu';

const router = Router();

// GET /api/settings
router.get('/', async (_req: Request, res: Response) => {
  try {
    const db = await getDb();
    const result = db.exec('SELECT key, value, updated_at FROM settings');
    const settings: Record<string, string> = {};
    if (result.length > 0) {
      for (const row of result[0].values) {
        settings[String(row[0])] = String(row[1]);
      }
    }
    res.json(settings);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/settings
router.put('/', async (req: Request, res: Response) => {
  try {
    const settings = req.body as Record<string, string>;
    const db = await getDb();

    for (const [key, value] of Object.entries(settings)) {
      db.run(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = ?, updated_at = datetime('now')`,
        [key, String(value), String(value)]
      );
    }
    saveDb();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/settings/test-ai
router.post('/test-ai', async (_req: Request, res: Response) => {
  try {
    const result = await testAI();
    res.json(result);
  } catch (error: any) {
    res.json({ ok: false, model: '', error: error.message });
  }
});

// GET /api/settings/models — 检测 Ollama 本地已安装的模型列表
router.get('/models', async (_req: Request, res: Response) => {
  try {
    const result = await listModels();
    res.json(result);
  } catch (error: any) {
    res.json({ ok: false, models: [], error: error.message });
  }
});

// POST /api/settings/test-feishu
router.post('/test-feishu', async (_req: Request, res: Response) => {
  try {
    const result = await testFeishuConnection();
    res.json(result);
  } catch (error: any) {
    res.json({ ok: false, error: error.message });
  }
});

export default router;
