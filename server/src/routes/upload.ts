import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { getDb, saveDb } from '../db/index';
import { parseExcelFile } from '../services/excel';
import { parseExcelFields, SynonymGroup } from '../services/ai';
import { validateCostData, hasBlockingErrors, applyAutoFixes, CostRecord, CORE_FIELDS } from '../services/validate';
import { syncToFeishu } from '../services/feishu';

const router = Router();

const UPLOAD_DIR = path.resolve(__dirname, '../../../storage/uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    const name = `upload_${Date.now()}${ext}`;
    cb(null, name);
  },
});

const upload = multer({
  storage,
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (['.xlsx', '.xls', '.csv'].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('仅支持 .xlsx, .xls, .csv 文件'));
    }
  },
  limits: { fileSize: 10 * 1024 * 1024 },
});

// POST /api/upload/parse
router.post('/parse', upload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: '请上传文件' });
    }

    const filePath = req.file.path;
    const sheets = parseExcelFile(filePath);

    if (sheets.length === 0) {
      return res.status(400).json({ error: 'Excel 文件为空或无法解析' });
    }

    // Get synonym groups from DB
    const db = await getDb();
    const synRows = db.exec('SELECT standard_name, aliases FROM synonym_groups');
    const synonymGroups: SynonymGroup[] = synRows.length > 0
      ? synRows[0].values.map((row: any) => ({
          standard_name: String(row[0]),
          aliases: JSON.parse(String(row[1])),
        }))
      : [];

    // AI parsing
    const parseResult = await parseExcelFields(sheets[0].rows, synonymGroups);

    // Detect project name from parsed mappings and try to match an existing project
    let detectedProject: { name: string; matchedId: number | null; matchedName: string | null } | null = null;
    const projectMapping = parseResult.mappings.find(m => m.standard === '项目名称');
    if (projectMapping && projectMapping.value != null && String(projectMapping.value).trim()) {
      const detectedName = String(projectMapping.value).trim();
      const projRows = db.exec('SELECT id, name FROM projects');
      let matchedId: number | null = null;
      let matchedName: string | null = null;
      if (projRows.length > 0) {
        for (const row of projRows[0].values as any[]) {
          const pid  = Number(row[0]);
          const pname = String(row[1]);
          if (pname === detectedName || pname.includes(detectedName) || detectedName.includes(pname)) {
            matchedId   = pid;
            matchedName = pname;
            break;
          }
        }
      }
      detectedProject = { name: detectedName, matchedId, matchedName };
    }

    res.json({
      file: req.file.filename,
      filePath,
      sheets: sheets.map(s => ({ name: s.sheetName, headers: s.headers, rowCount: s.rows.length })),
      mappings: parseResult.mappings,
      rawData: sheets[0].rows.slice(0, 10),
      detectedProject,
    });
  } catch (error: any) {
    console.error('Upload parse error:', error);
    res.status(500).json({ error: error.message || '文件解析失败' });
  }
});

// POST /api/upload/validate
router.post('/validate', async (req: Request, res: Response) => {
  try {
    const { data } = req.body as { data: CostRecord };
    if (!data) {
      return res.status(400).json({ error: '缺少数据' });
    }

    const results = validateCostData(data);
    const blocking = hasBlockingErrors(results);
    const fixed = applyAutoFixes(data, results);

    res.json({ results, blocking, fixedData: fixed });
  } catch (error: any) {
    res.status(500).json({ error: error.message || '校验失败' });
  }
});

// POST /api/upload/save
router.post('/save', async (req: Request, res: Response) => {
  try {
    const { data, projectId, month } = req.body as {
      data: CostRecord;
      projectId: number;
      month: string;
    };

    if (!data || !projectId || !month) {
      return res.status(400).json({ error: '缺少必要参数 (data, projectId, month)' });
    }

    // Validate before saving
    const results = validateCostData(data);
    if (hasBlockingErrors(results)) {
      return res.status(400).json({ error: '数据校验不通过', results });
    }

    const fixedData = applyAutoFixes(data, results);
    const db = await getDb();

    // Upsert: delete existing rows for this project+month first, then insert fresh
    // This prevents duplicate rows when the same project+month is re-uploaded
    db.run(
      `DELETE FROM cost_data WHERE project_id = ? AND month = ?`,
      [projectId, month]
    );

    const numericFields = CORE_FIELDS.filter(f => f.type === 'number' || f.type === 'computed');
    const stmt = db.prepare(
      'INSERT INTO cost_data (project_id, month, field_name, value, unit) VALUES (?, ?, ?, ?, ?)'
    );

    for (const field of numericFields) {
      const value = fixedData[field.key];
      if (value != null) {
        stmt.run([projectId, month, field.key, Number(value), field.unit || '万元']);
      }
    }
    stmt.free();
    saveDb();

    // Try feishu sync (non-blocking)
    let feishuResult: { ok: boolean; error?: string } = { ok: false, error: '飞书同步已跳过' };
    try {
      feishuResult = await syncToFeishu([fixedData]);
    } catch {}

    res.json({
      success: true,
      message: '数据保存成功',
      feishu: feishuResult,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || '保存失败' });
  }
});

export default router;
