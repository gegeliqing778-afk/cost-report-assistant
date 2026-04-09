import * as XLSX from 'xlsx';
import path from 'path';
import fs from 'fs';
import { CORE_FIELDS } from './validate';

export interface ExcelParseResult {
  headers: string[];
  rows: Record<string, any>[];
  sheetName: string;
}

export function parseExcelFile(filePath: string): ExcelParseResult[] {
  const workbook = XLSX.readFile(filePath);
  const results: ExcelParseResult[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const jsonData = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: null });

    if (jsonData.length === 0) continue;

    const headers = Object.keys(jsonData[0]);
    results.push({
      headers,
      rows: jsonData,
      sheetName,
    });
  }

  return results;
}

export interface TemplateField {
  name: string;
  cell: string;
  sheetIndex: number;
}

// 判断一个单元格值是否像"字段标签"（中文文本 or 关键词）
function isLabelCell(val: string): boolean {
  if (!val || val.length < 2 || val.length > 40) return false;
  if (/^\d+(\.\d+)?$/.test(val)) return false;
  if (/^\d{4}[-\/]\d{1,2}/.test(val)) return false;
  if (/[\u4e00-\u9fff]/.test(val)) return true;
  const keywords = ['amount', 'value', 'total', 'output', 'receipt', 'payment', 'ratio', 'name', 'month', 'project'];
  const lower = val.toLowerCase();
  if (keywords.some(k => lower.includes(k))) return true;
  return false;
}

/* ── 结构化模板解析（表头行 + 数据行） ─────────────────── */

export interface TemplateColumn {
  name: string;
  colIndex: number;
}

export interface TemplateDataRow {
  rowIndex: number;
  projectName: string | null;
}

export interface TemplateStructure {
  sheetIndex: number;
  sheetName: string;
  headerRowIndex: number;
  columns: TemplateColumn[];
  dataRows: TemplateDataRow[];
}

/**
 * 扫描模板找出表头行（含最多标签单元格的行），
 * 提取各列名称，以及表头后每行的项目名称（用于行定位）。
 */
export function readTemplateStructure(filePath: string): TemplateStructure[] {
  const workbook = XLSX.readFile(filePath);
  const results: TemplateStructure[] = [];

  workbook.SheetNames.forEach((sheetName, sheetIndex) => {
    const sheet = workbook.Sheets[sheetName];
    const ref = sheet['!ref'];
    if (!ref) return;
    const range = XLSX.utils.decode_range(ref);

    // 找表头行：扫描前10行，选出标签单元格最多的那行
    let headerRowIndex = range.s.r;
    let bestScore = 0;
    const scanEnd = Math.min(range.e.r, range.s.r + 9);
    for (let r = range.s.r; r <= scanEnd; r++) {
      let score = 0;
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cell = sheet[XLSX.utils.encode_cell({ r, c })];
        if (cell && cell.v != null && isLabelCell(String(cell.v).trim())) score++;
      }
      if (score > bestScore) { bestScore = score; headerRowIndex = r; }
    }
    if (bestScore === 0) return;

    // 提取表头列信息
    const columns: TemplateColumn[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r: headerRowIndex, c })];
      if (cell && cell.v != null) {
        const name = String(cell.v).trim();
        if (name) columns.push({ name, colIndex: c });
      }
    }

    // 判断哪列是"项目名称"列（用于数据行定位）
    const projectCol = columns.find(col =>
      col.name === '项目名称' || col.name.includes('项目') || col.name.includes('工程名')
    );

    // 提取表头后的数据行，记录每行的项目名称（若有）
    const dataRows: TemplateDataRow[] = [];
    for (let r = headerRowIndex + 1; r <= range.e.r; r++) {
      let projectName: string | null = null;
      if (projectCol != null) {
        const cell = sheet[XLSX.utils.encode_cell({ r, c: projectCol.colIndex })];
        if (cell && cell.v != null) {
          const v = String(cell.v).trim();
          if (v) projectName = v;
        }
      }
      dataRows.push({ rowIndex: r, projectName });
    }

    results.push({ sheetIndex, sheetName, headerRowIndex, columns, dataRows });
  });

  return results;
}

export interface ColumnFillTarget {
  coreFieldKey: string;
  coreFieldLabel: string;
  templateColumnName: string;
  cell: string;        // 数据行单元格，如 "B2"
  sheetIndex: number;
  confidence: number;  // 1.0=精确, 0.9=同义词, 0=未匹配
}

/**
 * 将模板列名与 CORE_FIELDS 做名称匹配（精确 > 同义词），
 * 返回每个标准字段对应的数据行单元格坐标。
 */
export function matchTemplateColumns(
  structure: TemplateStructure,
  targetRowIndex: number,
  synonymGroups: Array<{ standard_name: string; aliases: string[] }>,
  coreFields: Array<{ key: string; label: string }>
): ColumnFillTarget[] {
  return coreFields.map(field => {
    // 精确匹配
    let matched = structure.columns.find(col => col.name === field.label);
    let confidence = 1.0;

    if (!matched) {
      // 同义词匹配：遍历同义词库，查找标准字段对应的别名是否出现在列名中
      for (const group of synonymGroups) {
        if (group.standard_name !== field.label) continue;
        const col = structure.columns.find(
          col => group.aliases.includes(col.name) || col.name === group.standard_name
        );
        if (col) { matched = col; confidence = 0.9; break; }
      }
    }

    if (!matched) {
      return { coreFieldKey: field.key, coreFieldLabel: field.label, templateColumnName: '', cell: '', sheetIndex: structure.sheetIndex, confidence: 0 };
    }

    const cell = XLSX.utils.encode_cell({ r: targetRowIndex, c: matched.colIndex });
    return {
      coreFieldKey: field.key,
      coreFieldLabel: field.label,
      templateColumnName: matched.name,
      cell,
      sheetIndex: structure.sheetIndex,
      confidence,
    };
  });
}

/* ── 旧接口（供向后兼容）───────────────────────────────── */

export function readTemplateFields(filePath: string): TemplateField[] {
  const workbook = XLSX.readFile(filePath);
  const fields: TemplateField[] = [];
  const seen = new Set<string>();

  workbook.SheetNames.forEach((sheetName, sheetIndex) => {
    const sheet = workbook.Sheets[sheetName];
    const ref = sheet['!ref'];
    if (!ref) return;
    const range = XLSX.utils.decode_range(ref);

    for (let r = range.s.r; r <= range.e.r; r++) {
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cellRef = XLSX.utils.encode_cell({ r, c });
        const cell = sheet[cellRef];
        if (!cell || cell.v == null) continue;
        const val = String(cell.v).trim();
        if (!isLabelCell(val)) continue;
        const key = `${sheetIndex}:${val}`;
        if (seen.has(key)) continue;
        seen.add(key);
        fields.push({ name: val, cell: cellRef, sheetIndex });
      }
    }
  });

  return fields;
}

export function generateFilledExcel(
  templatePath: string,
  mappings: Array<{ cell: string; value: any; sheetIndex: number }>,
  outputPath: string
): string {
  const workbook = XLSX.readFile(templatePath);

  for (const mapping of mappings) {
    const sheetName = workbook.SheetNames[mapping.sheetIndex] || workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    if (sheet) {
      sheet[mapping.cell] = { v: mapping.value, t: typeof mapping.value === 'number' ? 'n' : 's' };
    }
  }

  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  XLSX.writeFile(workbook, outputPath);
  return outputPath;
}

export function exportCostDataToExcel(
  data: Array<Record<string, any>>,
  outputPath: string
): string {
  const headers = CORE_FIELDS.map(f => f.label);
  const rows = data.map(record =>
    CORE_FIELDS.map(f => record[f.key] ?? '')
  );

  const wsData = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // Set column widths
  ws['!cols'] = headers.map(h => ({ wch: Math.max(h.length * 2, 12) }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '成本数据');

  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  XLSX.writeFile(wb, outputPath);
  return outputPath;
}
