import { Router, Request, Response } from 'express';
import { getDb, saveDb } from '../db/index';

const router = Router();

// GET /api/projects
router.get('/', async (_req: Request, res: Response) => {
  try {
    const db = await getDb();
    const result = db.exec('SELECT id, name, location, color, created_at FROM projects ORDER BY created_at DESC');
    const projects = result.length > 0
      ? result[0].values.map((row: any) => ({
          id: row[0], name: row[1], location: row[2], color: row[3], created_at: row[4],
        }))
      : [];
    res.json(projects);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/projects
router.post('/', async (req: Request, res: Response) => {
  try {
    const { name, location, color } = req.body;
    if (!name) return res.status(400).json({ error: '项目名称必填' });

    const db = await getDb();
    db.run('INSERT INTO projects (name, location, color) VALUES (?, ?, ?)', [name, location || '', color || '#2ECC8A']);
    saveDb();

    const result = db.exec('SELECT last_insert_rowid()');
    const id = result[0].values[0][0];
    res.json({ id, name, location, color: color || '#2ECC8A' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/projects/:id
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: '无效 ID' });

    const { name, location, color } = req.body;
    const parts: string[] = [];
    const params: any[]   = [];

    // Parameterized to prevent SQL injection
    if (name !== undefined)     { parts.push('name = ?');     params.push(String(name)); }
    if (location !== undefined) { parts.push('location = ?'); params.push(String(location)); }
    if (color !== undefined)    { parts.push('color = ?');    params.push(String(color)); }

    if (parts.length === 0) return res.status(400).json({ error: '无更新字段' });

    params.push(id);
    const db = await getDb();
    db.run(`UPDATE projects SET ${parts.join(', ')} WHERE id = ?`, params);
    saveDb();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/projects/:id
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const db = await getDb();
    db.run(`DELETE FROM projects WHERE id = ${id}`);
    db.run(`DELETE FROM cost_data WHERE project_id = ${id}`);
    saveDb();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
