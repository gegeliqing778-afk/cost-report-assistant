const BASE = '/api';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `请求失败: ${res.status}`);
  }
  return res.json();
}

function get<T>(url: string) {
  return request<T>(url);
}

function post<T>(url: string, body?: any) {
  return request<T>(url, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
}

function put<T>(url: string, body?: any) {
  return request<T>(url, { method: 'PUT', body: body ? JSON.stringify(body) : undefined });
}

function del<T>(url: string) {
  return request<T>(url, { method: 'DELETE' });
}

// Upload file (multipart)
async function uploadFile<T>(url: string, file: File, extra?: Record<string, string>): Promise<T> {
  const form = new FormData();
  form.append('file', file);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) form.append(k, v);
  }
  const res = await fetch(`${BASE}${url}`, { method: 'POST', body: form });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `上传失败: ${res.status}`);
  }
  return res.json();
}

// Projects
export const projectsApi = {
  list: () => get<any[]>('/projects'),
  create: (data: { name: string; location?: string; color?: string }) => post<any>('/projects', data),
  update: (id: number, data: any) => put<any>(`/projects/${id}`, data),
  remove: (id: number) => del<any>(`/projects/${id}`),
};

// Upload & Parse
export const uploadApi = {
  parse: (file: File) => uploadFile<any>('/upload/parse', file),
  validate: (data: any) => post<any>('/upload/validate', { data }),
  save: (data: any, projectId: number, month: string) => post<any>('/upload/save', { data, projectId, month }),
};

// Output & Templates
export const outputApi = {
  templates: () => get<any[]>('/output/templates'),
  uploadTemplate: (file: File, dept?: string, name?: string, version?: string) =>
    uploadFile<any>('/output/templates/upload', file, {
      department: dept || 'cost',
      name: name || '',
      version: version || '1.0',
    }),
  templateFields: (id: number) => get<any>(`/output/templates/${id}/fields`),
  deleteTemplate: (id: number) => del<any>(`/output/templates/${id}`),
  generate: (templateId: number, projectId: number, month: string) =>
    post<any>('/output/generate', { templateId, projectId, month }),
  /** mappings 需包含 { cell, value, sheetIndex } */
  download: async (templateId: number, mappings: Array<{ cell: string; value: any; sheetIndex: number }>) => {
    const res = await fetch(`${BASE}/output/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateId, mappings }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || `下载失败: ${res.status}`);
    }
    // 触发文件下载
    const blob = await res.blob();
    const disposition = res.headers.get('content-disposition') || '';
    const match = disposition.match(/filename\*?=(?:UTF-8'')?([^;]+)/i);
    const filename = match ? decodeURIComponent(match[1].replace(/"/g, '')) : 'report.xlsx';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};

// History
export const historyApi = {
  list: (params?: { project?: number; year?: string; month?: string }) => {
    const q = new URLSearchParams();
    if (params?.project) q.set('project', String(params.project));
    if (params?.year) q.set('year', params.year);
    if (params?.month) q.set('month', params.month);
    const qs = q.toString();
    return get<any[]>(`/history${qs ? '?' + qs : ''}`);
  },
  detail: (projectId: number, month: string) => get<any>(`/history/${projectId}/${month}`),
  update: (id: number, value: number, operator?: string) =>
    put<any>(`/history/${id}`, { value, operator }),
  logs: (id: number) => get<any[]>(`/history/${id}/logs`),
  exportExcel: (params?: { project?: number; year?: string }) => {
    const q = new URLSearchParams();
    if (params?.project) q.set('project', String(params.project));
    if (params?.year) q.set('year', params.year);
    window.open(`${BASE}/history/export/excel?${q.toString()}`);
  },
};

// Synonyms
export const synonymsApi = {
  list: () => get<any[]>('/synonyms'),
  create: (data: { standard_name: string; aliases: string[] }) => post<any>('/synonyms', data),
  update: (id: number, data: { standard_name?: string; aliases?: string[] }) => put<any>(`/synonyms/${id}`, data),
  remove: (id: number) => del<any>(`/synonyms/${id}`),
};

// Settings
export const settingsApi = {
  get: () => get<Record<string, string>>('/settings'),
  save: (data: Record<string, string>) => put<any>('/settings', data),
  testAI: () => post<any>('/settings/test-ai'),
  testFeishu: () => post<any>('/settings/test-feishu'),
  listModels: () => get<any>('/settings/models'),
};
