import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { getDb, saveDb } from '../db/index';
import { readTemplateFields, readTemplateStructure, matchTemplateColumns, generateFilledExcel } from '../services/excel';
import { SynonymGroup } from '../services/ai';
import { CORE_FIELDS } from '../services/validate';

const router = Router();

const TEMPLATE_DIR = path.resolve(__dirname, '../../../storage/templates');
const OUTPUT_DIR   = path.resolve(__dirname, '../../../storage/outputs');

for (const dir of [TEMPLATE_DIR, OUTPUT_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, TEMPLATE_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `template_${Date.now()}${ext}`);
  },
});
const upload = multer({ storage, limits: { fileSize: 20 * 1024 * 1024 } });

/* ── helpers ─────────────────────────────────────────── */

/** 用 prepare 方式读取模板行，避免直接拼 SQL */
async function getTemplateRow(id: number): Promise<{ file_path: string; name: string } | null> {
  const db = await getDb();
  const stmt = db.prepare('SELECT file_path, name FROM templates WHERE id = ?');
  stmt.run([id]);
  const result = db.exec(`SELECT file_path, name FROM templates WHERE id = ${Number(id)}`);
  stmt.free();
  if (!result.length || !result[0].values.length) return null;
  return {
    file_path: String(result[0].values[0][0]),
    name:      String(result[0].values[0][1]),
  };
}

/* ── Routes ──────────────────────────────────────────── */

// GET /api/output/templates — 获取模板列表
router.get('/templates', async (_req: Request, res: Response) => {
  try {
    const db = await getDb();
    const result = db.exec(
      'SELECT id, department, name, file_path, version, uploaded_at FROM templates ORDER BY uploaded_at DESC'
    );
    const templates = result.length > 0
      ? result[0].values.map((row: any) => ({
          id:          row[0],
          department:  row[1],
          name:        row[2],
          file_path:   row[3],
          version:     row[4],
          uploaded_at: row[5],
        }))
      : [];
    res.json(templates);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/output/templates/upload — 上传模板
router.post('/templates/upload', upload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) return res.status(400).json({ error: '请上传模板文件' });

    const { department = 'cost', name, version } = req.body;
    const templateName = (name as string)?.trim() || req.file.originalname;

    // 解析模板字段供预览
    let detectedFields: string[] = [];
    try {
      const fields = readTemplateFields(req.file.path);
      detectedFields = fields.map(f => f.name);
    } catch {}

    const db = await getDb();
    db.run(
      'INSERT INTO templates (department, name, file_path, version) VALUES (?, ?, ?, ?)',
      [department, templateName, req.file.path, (version as string) || '1.0']
    );
    saveDb();

    // 取新插入的 ID
    const idResult = db.exec('SELECT last_insert_rowid()');
    const newId = idResult.length > 0 ? Number(idResult[0].values[0][0]) : null;

    res.json({
      success: true,
      id: newId,
      name: templateName,
      file: req.file.filename,
      detectedFields,           // 前端用于预览
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/output/templates/:id/fields — 解析模板字段（AI 预览用）
router.get('/templates/:id/fields', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: '无效 ID' });

    const tpl = await getTemplateRow(id);
    if (!tpl) return res.status(404).json({ error: '模板不存在' });
    if (!fs.existsSync(tpl.file_path)) return res.status(404).json({ error: '模板文件已丢失' });

    const fields = readTemplateFields(tpl.file_path);
    res.json({ id, name: tpl.name, fields });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/output/templates/:id — 删除模板
router.delete('/templates/:id', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: '无效 ID' });

    const tpl = await getTemplateRow(id);
    if (!tpl) return res.status(404).json({ error: '模板不存在' });

    // 删除磁盘文件（忽略文件已不存在的情况）
    try { fs.unlinkSync(tpl.file_path); } catch {}

    const db = await getDb();
    db.run('DELETE FROM templates WHERE id = ?', [id]);
    saveDb();

    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/output/generate — 字段映射 + 生成预览（行感知版）
router.post('/generate', async (req: Request, res: Response) => {
  try {
    const { templateId, projectId, month } = req.body as {
      templateId: number; projectId: number; month: string;
    };

    if (!templateId || !projectId || !month) {
      return res.status(400).json({ error: '缺少 templateId / projectId / month' });
    }

    const db = await getDb();

    // 获取模板路径
    const tplResult = db.exec(`SELECT file_path FROM templates WHERE id = ${Number(templateId)}`);
    if (!tplResult.length || !tplResult[0].values.length) {
      return res.status(404).json({ error: '模板不存在' });
    }
    const templatePath = String(tplResult[0].values[0][0]);
    if (!fs.existsSync(templatePath)) {
      return res.status(404).json({ error: '模板文件已丢失，请重新上传' });
    }

    // 获取项目名称（用于数据行匹配）
    const projResult = db.exec(`SELECT name FROM projects WHERE id = ${Number(projectId)}`);
    const projectName = projResult.length > 0 && projResult[0].values.length > 0
      ? String(projResult[0].values[0][0])
      : '';

    // 获取该项目月份的成本数据
    const safeMonth = month.replace(/[^0-9\-]/g, '');
    const dataResult = db.exec(
      `SELECT field_name, value FROM cost_data WHERE project_id = ${Number(projectId)} AND month = '${safeMonth}'`
    );
    const costData: Record<string, number> = {};
    if (dataResult.length > 0) {
      for (const row of dataResult[0].values as any[]) {
        costData[String(row[0])] = Number(row[1]);
      }
    }

    // 解析模板表格结构（表头行 + 数据行）
    const structures = readTemplateStructure(templatePath);
    if (structures.length === 0) {
      return res.status(422).json({ error: '未在模板中检测到有效表头，请确认模板格式正确' });
    }
    const structure = structures[0];

    // 定位目标行：优先按项目名称匹配，否则用表头后第一行
    let targetRowIndex = structure.headerRowIndex + 1;
    if (projectName && structure.dataRows.length > 0) {
      const matched = structure.dataRows.find(row =>
        row.projectName != null &&
        (row.projectName === projectName ||
          row.projectName.includes(projectName) ||
          projectName.includes(row.projectName))
      );
      if (matched) targetRowIndex = matched.rowIndex;
    }

    // 获取同义词库
    const synRows = db.exec('SELECT standard_name, aliases FROM synonym_groups');
    const synonymGroups: SynonymGroup[] = synRows.length > 0
      ? synRows[0].values.map((row: any) => ({
          standard_name: String(row[0]),
          aliases: JSON.parse(String(row[1])),
        }))
      : [];

    // 将标准字段与模板列做精确/同义词匹配，得到数据行单元格坐标
    const fillTargets = matchTemplateColumns(
      structure,
      targetRowIndex,
      synonymGroups,
      CORE_FIELDS.filter(f => f.key !== 'project_name')   // 项目名称列不填数值
    );

    // 构建预览列表
    const preview = fillTargets.map(t => ({
      sourceField: t.coreFieldLabel,
      targetField: t.templateColumnName,
      value:       t.cell ? (costData[t.coreFieldKey] ?? null) : null,
      confidence:  t.confidence,
      cell:        t.cell,
      sheetIndex:  t.sheetIndex,
    }));

    res.json({
      preview,
      templateFields: structure.columns.map(c => c.name),
      targetRow:      targetRowIndex + 1,   // 1-based 行号，供前端展示
      dataFound:      Object.keys(costData).length > 0,
    });
  } catch (error: any) {
    console.error('Generate error:', error);
    res.status(500).json({ error: error.message || '生成失败' });
  }
});

// POST /api/output/download — 生成并下载填好的 .xlsx
router.post('/download', async (req: Request, res: Response) => {
  try {
    const { templateId, mappings } = req.body as {
      templateId: number;
      mappings: Array<{ cell: string; value: any; sheetIndex: number }>;
    };

    if (!templateId || !Array.isArray(mappings)) {
      return res.status(400).json({ error: '缺少 templateId 或 mappings' });
    }

    const tpl = await getTemplateRow(Number(templateId));
    if (!tpl) return res.status(404).json({ error: '模板不存在' });
    if (!fs.existsSync(tpl.file_path)) {
      return res.status(404).json({ error: '模板文件已丢失，请重新上传' });
    }

    // 过滤掉 cell 为空的行（未映射到模板格的字段）
    const validMappings = mappings.filter(m => m.cell && m.value != null);
    if (validMappings.length === 0) {
      return res.status(422).json({ error: '没有有效的字段映射，请先生成预览并确认字段匹配' });
    }

    const outputName = `filled_${tpl.name.replace(/[\\/:*?"<>|]/g, '_')}_${Date.now()}.xlsx`;
    const outputPath = path.join(OUTPUT_DIR, outputName);

    generateFilledExcel(tpl.file_path, validMappings, outputPath);

    res.download(outputPath, outputName, (err) => {
      // 下载完成后清理临时文件
      try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch {}
      if (err && !res.headersSent) {
        res.status(500).json({ error: '文件下载失败' });
      }
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
