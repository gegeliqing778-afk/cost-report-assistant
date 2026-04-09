import { getDb } from '../db/index';

interface FeishuConfig {
  app_id: string;
  app_secret: string;
  spreadsheet_token: string;
  sheet_id: string;
}

async function getFeishuConfig(): Promise<FeishuConfig | null> {
  try {
    const db = await getDb();
    const keys = ['feishu_app_id', 'feishu_app_secret', 'feishu_spreadsheet_token', 'feishu_sheet_id'];
    const result: Record<string, string> = {};

    for (const key of keys) {
      const row = db.exec(`SELECT value FROM settings WHERE key = '${key}'`);
      if (row.length > 0 && row[0].values[0][0]) {
        result[key] = String(row[0].values[0][0]);
      }
    }

    if (!result.feishu_app_id || !result.feishu_app_secret) {
      return null;
    }

    return {
      app_id: result.feishu_app_id,
      app_secret: result.feishu_app_secret,
      spreadsheet_token: result.feishu_spreadsheet_token || '',
      sheet_id: result.feishu_sheet_id || '',
    };
  } catch {
    return null;
  }
}

async function getAccessToken(config: FeishuConfig): Promise<string> {
  const response = await fetch('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      app_id: config.app_id,
      app_secret: config.app_secret,
    }),
  });

  const data: any = await response.json();
  if (data.code !== 0) {
    throw new Error(`飞书认证失败: ${data.msg}`);
  }
  return data.tenant_access_token;
}

export async function syncToFeishu(records: Record<string, any>[]): Promise<{ ok: boolean; error?: string }> {
  const config = await getFeishuConfig();
  if (!config) {
    return { ok: false, error: '飞书未配置，跳过同步' };
  }

  try {
    const token = await getAccessToken(config);

    const values = records.map(r => [
      r.project_name || '',
      r.monthly_output || 0,
      r.approved_output || 0,
      r.owner_payable || 0,
      r.monthly_receipt || 0,
      r.cumulative_receipt || 0,
      r.monthly_payment || 0,
      r.cumulative_payment || 0,
      r.payment_ratio || 0,
    ]);

    const response = await fetch(
      `https://open.feishu.cn/open-apis/sheets/v2/spreadsheets/${config.spreadsheet_token}/values_append`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          valueRange: {
            range: `${config.sheet_id}`,
            values,
          },
        }),
      }
    );

    const data: any = await response.json();
    if (data.code !== 0) {
      return { ok: false, error: `飞书写入失败: ${data.msg}` };
    }
    return { ok: true };
  } catch (error: any) {
    return { ok: false, error: `飞书同步失败: ${error.message}` };
  }
}

export async function testFeishuConnection(): Promise<{ ok: boolean; error?: string }> {
  const config = await getFeishuConfig();
  if (!config) {
    return { ok: false, error: '飞书未配置（app_id 或 app_secret 为空）' };
  }

  try {
    const token = await getAccessToken(config);
    return { ok: true };
  } catch (error: any) {
    return { ok: false, error: error.message };
  }
}
