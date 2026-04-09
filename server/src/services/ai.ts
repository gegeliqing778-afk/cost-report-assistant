import { getDb } from '../db/index';
import { CORE_FIELDS } from './validate';

const DEFAULT_OLLAMA_URL = 'http://localhost:11434';
const DEFAULT_MODEL = 'qwen3:8b';

async function getOllamaConfig(): Promise<{ url: string; model: string }> {
  try {
    const db = await getDb();
    const urlResult = db.exec("SELECT value FROM settings WHERE key = 'ollama_url'");
    const modelResult = db.exec("SELECT value FROM settings WHERE key = 'ollama_model'");
    return {
      url: urlResult.length > 0 ? String(urlResult[0].values[0][0]) : DEFAULT_OLLAMA_URL,
      model: modelResult.length > 0 ? String(modelResult[0].values[0][0]) : DEFAULT_MODEL,
    };
  } catch {
    return { url: DEFAULT_OLLAMA_URL, model: DEFAULT_MODEL };
  }
}

async function callOllama(prompt: string): Promise<string> {
  const { url, model } = await getOllamaConfig();

  const response = await fetch(`${url}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      options: {
        temperature: 0.1,
        num_predict: 2048,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Ollama request failed: ${response.status} ${response.statusText}`);
  }

  const data: any = await response.json();
  return data.response || '';
}

function extractJson(text: string): any {
  // Try to extract JSON from the response
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    return JSON.parse(jsonMatch[0]);
  }
  throw new Error('No valid JSON found in AI response');
}

export interface SynonymGroup {
  standard_name: string;
  aliases: string[];
}

export interface ParseMapping {
  original: string;
  standard: string;
  value: number | string | null;
  match_type: 'exact' | 'synonym' | 'ai' | 'unknown';
}

export interface ParseResult {
  mappings: ParseMapping[];
}

export async function parseExcelFields(
  excelData: Record<string, any>[],
  synonymGroups: SynonymGroup[]
): Promise<ParseResult> {
  const fieldLabels = CORE_FIELDS.map(f => f.label);

  const prompt = `你是一个建筑行业成本数据分析专家。
以下是从Excel提取的原始数据，请识别每个字段对应的标准字段名称，并提取对应数值。

标准字段列表：${JSON.stringify(fieldLabels)}
同类词库：${JSON.stringify(synonymGroups)}
原始数据：${JSON.stringify(excelData.slice(0, 5))}

请以JSON格式返回，格式如下：
{
  "mappings": [
    { "original": "原始字段名", "standard": "标准字段名", "value": 数值, "match_type": "exact|synonym|ai|unknown" }
  ]
}
只返回JSON，不要其他内容。`;

  try {
    const response = await callOllama(prompt);
    const result = extractJson(response);
    return result as ParseResult;
  } catch (error: any) {
    console.error('AI parse error:', error.message);
    // Fallback: try rule-based matching
    return fallbackParse(excelData, synonymGroups);
  }
}

function fallbackParse(
  excelData: Record<string, any>[],
  synonymGroups: SynonymGroup[]
): ParseResult {
  const mappings: ParseMapping[] = [];
  const fieldLabels: string[] = CORE_FIELDS.map(f => f.label);

  if (excelData.length === 0) return { mappings };

  const firstRow = excelData[0];
  for (const [key, value] of Object.entries(firstRow)) {
    // Try exact match
    if (fieldLabels.includes(key)) {
      mappings.push({ original: key, standard: key, value: value as any, match_type: 'exact' });
      continue;
    }

    // Try synonym match
    let matched = false;
    for (const group of synonymGroups) {
      if (group.standard_name === key || group.aliases.includes(key)) {
        mappings.push({ original: key, standard: group.standard_name, value: value as any, match_type: 'synonym' });
        matched = true;
        break;
      }
    }

    if (!matched) {
      mappings.push({ original: key, standard: '', value: value as any, match_type: 'unknown' });
    }
  }

  return { mappings };
}

export interface FieldMapping {
  source: string;
  target: string;
  confidence: number;
}

export async function mapFieldsToTemplate(
  sourceFields: string[],
  targetFields: string[],
  synonymGroups: SynonymGroup[]
): Promise<FieldMapping[]> {
  const prompt = `你是一个建筑行业成本数据分析专家。
请将源字段映射到目标模板字段。

源字段：${JSON.stringify(sourceFields)}
目标字段：${JSON.stringify(targetFields)}
同类词库：${JSON.stringify(synonymGroups)}

请以JSON格式返回，格式如下：
{
  "mappings": [
    { "source": "源字段名", "target": "目标字段名", "confidence": 0.95 }
  ]
}
confidence 为0-1之间的置信度。
只返回JSON，不要其他内容。`;

  try {
    const response = await callOllama(prompt);
    const result = extractJson(response);
    return result.mappings as FieldMapping[];
  } catch (error: any) {
    console.error('AI mapping error:', error.message);
    return sourceFields.map(s => ({ source: s, target: '', confidence: 0 }));
  }
}

export async function testConnection(): Promise<{ ok: boolean; model: string; error?: string }> {
  try {
    const { url, model } = await getOllamaConfig();
    const response = await fetch(`${url}/api/tags`);
    if (!response.ok) {
      return { ok: false, model, error: `Ollama 连接失败: ${response.status}` };
    }
    const data: any = await response.json();
    const models = data.models?.map((m: any) => m.name) || [];
    const hasModel = models.some((m: string) => m.startsWith(model.split(':')[0]));
    return {
      ok: true,
      model,
      error: hasModel ? undefined : `模型 ${model} 未找到，可用模型: ${models.join(', ')}`,
    };
  } catch (error: any) {
    return { ok: false, model: DEFAULT_MODEL, error: `Ollama 未启动或无法连接: ${error.message}` };
  }
}

/**
 * 检测 Ollama 本地已安装的所有模型
 * 返回模型列表，包含名称、大小、修改时间等信息
 */
export interface OllamaModelInfo {
  name: string;
  size: string;          // 人类可读的大小，如 "4.7 GB"
  sizeBytes: number;     // 原始字节数
  modifiedAt: string;    // 最后修改时间
  family: string;        // 模型家族，如 "qwen3", "llama"
  paramSize: string;     // 参数量，如 "8B"
  quantization: string;  // 量化级别，如 "Q4_K_M"
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return (bytes / Math.pow(1024, i)).toFixed(1) + ' ' + units[i];
}

export async function listModels(): Promise<{ ok: boolean; models: OllamaModelInfo[]; error?: string }> {
  try {
    const { url } = await getOllamaConfig();
    const response = await fetch(`${url}/api/tags`);
    if (!response.ok) {
      return { ok: false, models: [], error: `Ollama 连接失败: ${response.status}` };
    }
    const data: any = await response.json();
    const models: OllamaModelInfo[] = (data.models || []).map((m: any) => ({
      name: m.name || '',
      size: formatBytes(m.size || 0),
      sizeBytes: m.size || 0,
      modifiedAt: m.modified_at || '',
      family: m.details?.family || '',
      paramSize: m.details?.parameter_size || '',
      quantization: m.details?.quantization_level || '',
    }));
    // 按名称排序
    models.sort((a, b) => a.name.localeCompare(b.name));
    return { ok: true, models };
  } catch (error: any) {
    return { ok: false, models: [], error: `Ollama 未启动或无法连接: ${error.message}` };
  }
}
