import { Router, Request, Response } from 'express';
import { getDb, saveDb } from '../db/index';

const router = Router();

// GET /api/synonyms
router.get('/', async (_req: Request, res: Response) => {
  try {
    const db = await getDb();
    const result = db.exec('SELECT id, standard_name, aliases, created_at FROM synonym_groups ORDER BY created_at DESC');
    const groups = result.length > 0
      ? result[0].values.map((row: any) => ({
          id: row[0],
          standard_name: row[1],
          aliases: JSON.parse(String(row[2])),
          created_at: row[3],
        }))
      : [];
    res.json(groups);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/synonyms
router.post('/', async (req: Request, res: Response) => {
  try {
    const { standard_name, aliases } = req.body;
    if (!standard_name) return res.status(400).json({ error: '标准名称必填' });

    const db = await getDb();
    db.run('INSERT INTO synonym_groups (standard_name, aliases) VALUES (?, ?)', [
      standard_name,
      JSON.stringify(aliases || []),
    ]);
    saveDb();

    const result = db.exec('SELECT last_insert_rowid()');
    const id = result[0].values[0][0];
    res.json({ id, standard_name, aliases: aliases || [] });
  } catch (error: any) {
    if (error.message?.includes('UNIQUE')) {
      return res.status(400).json({ error: '标准名称已存在' });
    }
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/synonyms/:id
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { standard_name, aliases } = req.body;

    const db = await getDb();
    const parts: string[] = [];
    const params: any[] = [];

    if (standard_name !== undefined) {
      parts.push('standard_name = ?');
      params.push(standard_name);
    }
    if (aliases !== undefined) {
      parts.push('aliases = ?');
      params.push(JSON.stringify(aliases));
    }

    if (parts.length === 0) return res.status(400).json({ error: '无更新字段' });

    db.run(`UPDATE synonym_groups SET ${parts.join(', ')} WHERE id = ?`, [...params, Number(id)]);
    saveDb();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/synonyms/:id
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const db = await getDb();
    db.run(`DELETE FROM synonym_groups WHERE id = ${Number(id)}`);
    saveDb();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
