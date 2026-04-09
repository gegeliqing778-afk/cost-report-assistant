import { Router, Request, Response } from 'express';
import path from 'path';
import { getDb, saveDb } from '../db/index';
import { exportCostDataToExcel } from '../services/excel';

const router = Router();

// ─── IMPORTANT: specific literal routes MUST come before dynamic ones ───
// Route order matters in Express. /:projectId/:month would catch /export/excel
// and /:id/logs if registered first.

// GET /api/history/export/excel  ← literal, must be FIRST
router.get('/export/excel', async (req: Request, res: Response) => {
  try {
    const { project, year } = req.query;
    const db = await getDb();

    // Use parameterized-style filtering with Number() / sanitized string
    const conditions: string[] = ['1=1'];
    const projectStr = String(project ?? '');
    const yearStr    = String(year    ?? '');
    if (projectStr && !isNaN(Number(projectStr))) conditions.push(`cd.project_id = ${Number(projectStr)}`);
    if (/^\d{4}$/.test(yearStr))                  conditions.push(`cd.month LIKE '${yearStr}-%'`);

    const sql = `
      SELECT cd.project_id, cd.month, p.name as project_name, cd.field_name, cd.value
      FROM cost_data cd
      JOIN projects p ON p.id = cd.project_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY cd.month DESC
    `;

    const result = db.exec(sql);
    if (result.length === 0 || result[0].values.length === 0) {
      return res.status(404).json({ error: '无数据可导出' });
    }

    // Group by project + month
    const grouped: Record<string, Record<string, any>> = {};
    for (const row of result[0].values) {
      const key = `${row[0]}_${row[1]}`;
      if (!grouped[key]) {
        grouped[key] = { project_name: row[2], month: row[1] };
      }
      grouped[key][String(row[3])] = Number(row[4]);
    }

    const data = Object.values(grouped);
    const outputPath = path.resolve(
      __dirname,
      `../../../storage/outputs/export_${Date.now()}.xlsx`
    );
    exportCostDataToExcel(data, outputPath);

    res.download(outputPath, `成本数据导出_${Date.now()}.xlsx`, (err) => {
      try { require('fs').unlinkSync(outputPath); } catch {}
      if (err && !res.headersSent) res.status(500).json({ error: '文件下载失败' });
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/history  ← root list
router.get('/', async (req: Request, res: Response) => {
  try {
    const { project, year, month } = req.query;
    const db = await getDb();

    const conditions: string[] = ['1=1'];
    const projectStr = String(project ?? '');
    const yearStr    = String(year    ?? '');
    const monthStr   = String(month   ?? '');
    if (projectStr && !isNaN(Number(projectStr)))   conditions.push(`cd.project_id = ${Number(projectStr)}`);
    if (/^\d{4}$/.test(yearStr))                    conditions.push(`cd.month LIKE '${yearStr}-%'`);
    if (/^\d{4}-\d{2}$/.test(monthStr))             conditions.push(`cd.month = '${monthStr}'`);

    const sql = `
      SELECT cd.project_id, cd.month, p.name as project_name,
             GROUP_CONCAT(cd.field_name || ':' || cd.value, '|') as fields,
             MIN(cd.created_at) as created_at
      FROM cost_data cd
      JOIN projects p ON p.id = cd.project_id
      WHERE ${conditions.join(' AND ')}
      GROUP BY cd.project_id, cd.month
      ORDER BY cd.month DESC, cd.project_id
    `;

    const result = db.exec(sql);
    const records = result.length > 0
      ? result[0].values.map((row: any) => {
          const fieldsStr = String(row[3] || '');
          const data: Record<string, any> = {};
          for (const pair of fieldsStr.split('|')) {
            const colonIdx = pair.indexOf(':');
            if (colonIdx > 0) {
              const k = pair.slice(0, colonIdx);
              const v = pair.slice(colonIdx + 1);
              data[k] = Number(v);
            }
          }
          return {
            project_id:   row[0],
            month:        row[1],
            project_name: row[2],
            data,
            created_at:   row[4],
          };
        })
      : [];

    res.json(records);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/history/:id/logs  ← "logs" literal suffix, must come BEFORE /:projectId/:month
router.get('/:id/logs', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: '无效 ID' });

    const db = await getDb();
    const result = db.exec(
      `SELECT id, field_name, old_value, new_value, operator, changed_at
       FROM change_logs
       WHERE cost_data_id = ${id}
       ORDER BY changed_at DESC`
    );

    const logs = result.length > 0
      ? result[0].values.map((row: any) => ({
          id: row[0], field_name: row[1], old_value: row[2],
          new_value: row[3], operator: row[4], changed_at: row[5],
        }))
      : [];

    res.json(logs);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/history/:projectId/:month  ← dynamic, must come AFTER literal routes above
router.get('/:projectId/:month', async (req: Request, res: Response) => {
  try {
    const projectId = Number(req.params.projectId);
    const month     = String(req.params.month ?? '');

    if (!projectId) return res.status(400).json({ error: '无效项目 ID' });
    if (!/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ error: '月份格式应为 YYYY-MM' });
    }

    const db = await getDb();
    const result = db.exec(
      `SELECT id, field_name, value, unit, updated_at
       FROM cost_data
       WHERE project_id = ${projectId} AND month = '${month}'`
    );

    const fields = result.length > 0
      ? result[0].values.map((row: any) => ({
          id: row[0], field_name: row[1], value: row[2], unit: row[3], updated_at: row[4],
        }))
      : [];

    res.json({ projectId, month, fields });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/history/:id
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const id    = Number(req.params.id);
    const { value, operator } = req.body;

    if (!id)           return res.status(400).json({ error: '无效 ID' });
    if (value == null) return res.status(400).json({ error: '缺少 value' });

    const db = await getDb();

    const old = db.exec(`SELECT field_name, value FROM cost_data WHERE id = ${id}`);
    if (!old.length || !old[0].values.length) {
      return res.status(404).json({ error: '记录不存在' });
    }

    const oldValue  = Number(old[0].values[0][1]);
    const fieldName = String(old[0].values[0][0]);

    db.run(
      `UPDATE cost_data SET value = ?, updated_at = datetime('now') WHERE id = ?`,
      [Number(value), id]
    );

    db.run(
      `INSERT INTO change_logs (cost_data_id, field_name, old_value, new_value, operator)
       VALUES (?, ?, ?, ?, ?)`,
      [id, fieldName, oldValue, Number(value), operator || '未知']
    );

    saveDb();
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
