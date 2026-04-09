import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  FileSpreadsheet, Download, RotateCcw, Sparkles, Pencil, Check, X,
  AlertCircle, Upload, Trash2, ChevronDown, ChevronUp, Eye, Plus,
  Loader2, FilePlus2, Tag, Info,
} from 'lucide-react';
import { outputApi, projectsApi } from '../api';
import Button from '../components/Button';
import CustomSelect from '../components/CustomSelect';

/* ─────────────────────────── types ─────────────────────────── */

interface Template {
  id: number;
  name: string;
  department: string;
  version: string;
  uploaded_at: string;
}

interface Project { id: number; name: string; color?: string }

/** 映射行 —— 含 cell/sheetIndex 用于下载填充 */
interface MappingRow {
  sourceField: string;
  targetField: string;
  value: string | null;
  confidence: number;
  cell: string;
  sheetIndex: number;
}

interface TemplateField { name: string; cell: string; sheetIndex: number }

const DEPT_OPTS = [
  { value: 'cost',        label: '成本部' },
  { value: 'finance',     label: '财务部' },
  { value: 'engineering', label: '工程部' },
];

/* ─────────────────────────── helpers ───────────────────────── */

function confidenceColor(c: number) {
  if (c >= 0.8) return { bar: '#2ECC8A', pill: 'bg-[#2ECC8A]/15 text-[#2ECC8A]' };
  if (c >= 0.5) return { bar: '#F5A623', pill: 'bg-[#F5A623]/15 text-[#F5A623]' };
  return { bar: '#FF5C5C', pill: 'bg-[#FF5C5C]/15 text-[#FF5C5C]' };
}

function pct(n: number) { return `${Math.round(n * 100)}%`; }

function deptLabel(d: string) {
  return DEPT_OPTS.find(o => o.value === d)?.label || d;
}

/* ═══════════════════════ 模板管理面板 ═══════════════════════ */

interface TemplateManagerProps {
  templates: Template[];
  onUploaded: () => void;
  onDeleted: (id: number) => void;
}

function TemplateManager({ templates, onUploaded, onDeleted }: TemplateManagerProps) {
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState('');
  const [tplName, setTplName] = useState('');
  const [tplDept, setTplDept] = useState('cost');
  const [tplVersion, setTplVersion] = useState('1.0');
  const [tplFile, setTplFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);

  // 上传后的字段预览
  const [detectedFields, setDetectedFields] = useState<string[]>([]);
  const [showFields, setShowFields] = useState(false);

  // 模板字段预览（点眼睛图标）
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [previewFields, setPreviewFields] = useState<TemplateField[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);

  const pickFile = (f: File) => {
    const ext = f.name.split('.').pop()?.toLowerCase();
    if (!['xlsx', 'xls'].includes(ext || '')) {
      setUploadErr('仅支持 .xlsx / .xls 格式');
      return;
    }
    setTplFile(f);
    if (!tplName) setTplName(f.name.replace(/\.[^.]+$/, ''));
    setUploadErr('');
    setDetectedFields([]);
    setShowFields(false);
  };

  const handleUpload = async () => {
    if (!tplFile) { setUploadErr('请选择文件'); return; }
    if (!tplName.trim()) { setUploadErr('请填写模板名称'); return; }
    setUploading(true);
    setUploadErr('');
    try {
      const res = await outputApi.uploadTemplate(tplFile, tplDept, tplName.trim(), tplVersion);
      setDetectedFields(res.detectedFields || []);
      setShowFields(true);
      setTplFile(null);
      setTplName('');
      setTplVersion('1.0');
      onUploaded();
    } catch (e: any) {
      setUploadErr(e.message || '上传失败');
    } finally {
      setUploading(false);
    }
  };

  const loadPreview = async (id: number) => {
    if (previewId === id) { setPreviewId(null); return; }
    setPreviewId(id);
    setLoadingPreview(true);
    try {
      const res = await outputApi.templateFields(id);
      setPreviewFields(res.fields || []);
    } catch { setPreviewFields([]); }
    finally { setLoadingPreview(false); }
  };

  const handleDelete = async (id: number, name: string) => {
    if (!confirm(`确认删除模板「${name}」？`)) return;
    try { await outputApi.deleteTemplate(id); onDeleted(id); } catch {}
  };

  return (
    <div className="bg-[#171B26] rounded-xl border border-gray-800/50">
      {/* header */}
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-[#1E2333]/50 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2">
          <FilePlus2 className="w-4 h-4 text-[#4F7FFF]" />
          <span className="text-sm font-medium text-white">模板管理</span>
          <span className="text-xs text-gray-500 ml-1">({templates.length} 个模板)</span>
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-gray-500" /> : <ChevronDown className="w-4 h-4 text-gray-500" />}
      </button>

      {open && (
        <div className="px-5 pb-5 space-y-5 border-t border-gray-800">

          {/* ── 上传表单 ── */}
          <div className="pt-4 space-y-4">
            <p className="text-xs font-medium text-gray-400 uppercase tracking-wider">上传新模板</p>

            {/* drop zone */}
            <div
              onDragOver={e => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={e => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) pickFile(f); }}
              onClick={() => fileRef.current?.click()}
              className={`cursor-pointer border-2 border-dashed rounded-xl p-6 flex flex-col items-center gap-2 transition-colors ${
                dragging ? 'border-[#4F7FFF] bg-[#4F7FFF]/5'
                : tplFile ? 'border-[#2ECC8A] bg-[#2ECC8A]/5'
                : 'border-gray-700 hover:border-[#4F7FFF]'
              }`}
            >
              <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) pickFile(f); e.target.value = ''; }}
              />
              <Upload className={`w-8 h-8 ${tplFile ? 'text-[#2ECC8A]' : 'text-gray-500'}`} />
              {tplFile
                ? <p className="text-sm text-gray-200">{tplFile.name}</p>
                : <p className="text-sm text-gray-400">拖拽或点击上传模板 (.xlsx)</p>
              }
            </div>

            {/* name / dept / version */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-1">
                <label className="block text-xs text-gray-400 mb-1">模板名称</label>
                <input
                  value={tplName}
                  onChange={e => setTplName(e.target.value)}
                  placeholder="例：成本月报模板"
                  className="w-full bg-[#1E2333] text-gray-200 rounded-lg px-3 py-2 text-sm border border-gray-700 focus:border-[#4F7FFF] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">所属部门</label>
                <CustomSelect options={DEPT_OPTS} value={tplDept} onChange={v => setTplDept(v as string)} placeholder="选择部门" />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">版本号</label>
                <input
                  value={tplVersion}
                  onChange={e => setTplVersion(e.target.value)}
                  placeholder="1.0"
                  className="w-full bg-[#1E2333] text-gray-200 rounded-lg px-3 py-2 text-sm border border-gray-700 focus:border-[#4F7FFF] focus:outline-none"
                />
              </div>
            </div>

            {uploadErr && (
              <div className="flex items-center gap-2 text-sm text-[#FF5C5C] bg-[#FF5C5C]/10 rounded-lg px-3 py-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />{uploadErr}
              </div>
            )}

            <Button onClick={handleUpload} loading={uploading} disabled={!tplFile}>
              <Plus className="w-4 h-4 mr-1.5" />上传并解析
            </Button>

            {/* 上传成功后显示检测字段 */}
            {showFields && detectedFields.length > 0 && (
              <div className="bg-[#1E2333] rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <Tag className="w-4 h-4 text-[#2ECC8A]" />
                  <span className="text-xs font-medium text-[#2ECC8A]">
                    AI 检测到 {detectedFields.length} 个字段标签
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                  {detectedFields.map((f, i) => (
                    <span key={i} className="px-2 py-0.5 bg-[#171B26] border border-gray-700 rounded text-xs text-gray-300">
                      {f}
                    </span>
                  ))}
                </div>
                <p className="text-[10px] text-gray-500 flex items-center gap-1">
                  <Info className="w-3 h-3" />
                  以上字段将由 AI 匹配到数据库中对应的成本字段
                </p>
              </div>
            )}
            {showFields && detectedFields.length === 0 && (
              <div className="text-xs text-[#F5A623] bg-[#F5A623]/10 rounded-lg px-3 py-2">
                未检测到字段标签，请确认模板中包含中文字段名称
              </div>
            )}
          </div>

          {/* ── 模板列表 ── */}
          {templates.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-gray-400 uppercase tracking-wider">已上传模板</p>
              {templates.map(t => (
                <div key={t.id} className="bg-[#1E2333] rounded-lg px-4 py-3 flex items-center gap-3">
                  <FileSpreadsheet className="w-4 h-4 text-[#4F7FFF] flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white truncate">{t.name}</p>
                    <p className="text-xs text-gray-500">
                      {deptLabel(t.department)} · v{t.version} · {t.uploaded_at?.split('T')[0]}
                    </p>
                  </div>

                  {/* 字段预览 */}
                  <button
                    onClick={() => loadPreview(t.id)}
                    className="p-1.5 rounded hover:bg-[#171B26] text-gray-500 hover:text-[#4F7FFF] transition-colors"
                    title="查看检测字段"
                  >
                    {loadingPreview && previewId === t.id
                      ? <Loader2 className="w-4 h-4 animate-spin" />
                      : <Eye className="w-4 h-4" />
                    }
                  </button>
                  <button
                    onClick={() => handleDelete(t.id, t.name)}
                    className="p-1.5 rounded hover:bg-[#171B26] text-gray-500 hover:text-[#FF5C5C] transition-colors"
                    title="删除模板"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}

              {/* 字段预览展开 */}
              {previewId !== null && !loadingPreview && previewFields.length > 0 && (
                <div className="bg-[#1E2333] rounded-lg p-4 space-y-2">
                  <p className="text-xs text-gray-400 mb-2">
                    共检测到 <span className="text-[#4F7FFF]">{previewFields.length}</span> 个字段标签
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-gray-500 border-b border-gray-700">
                          <th className="text-left pb-1.5 font-medium">字段名</th>
                          <th className="text-left pb-1.5 font-medium">单元格</th>
                          <th className="text-left pb-1.5 font-medium">工作表</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewFields.slice(0, 30).map((f, i) => (
                          <tr key={i} className="border-b border-gray-800/50">
                            <td className="py-1 text-gray-200">{f.name}</td>
                            <td className="py-1 font-mono text-[#4F7FFF]">{f.cell}</td>
                            <td className="py-1 text-gray-500">Sheet {f.sheetIndex + 1}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {previewFields.length > 30 && (
                      <p className="text-xs text-gray-600 mt-2">...还有 {previewFields.length - 30} 个字段</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════ 主页面 ═══════════════════════════ */

export default function Output() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [projects, setProjects]   = useState<Project[]>([]);

  const [templateId, setTemplateId] = useState<number | ''>('');
  const [projectId,  setProjectId]  = useState<number | ''>('');
  const [month,      setMonth]      = useState('');

  const [generating, setGenerating] = useState(false);
  const [progress,   setProgress]   = useState(0);
  const [statusText, setStatusText] = useState('');

  // MappingRow 包含 cell/sheetIndex → 修复下载漏洞
  const [mappings,  setMappings]  = useState<MappingRow[]>([]);
  const [editIdx,   setEditIdx]   = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');

  const [error,       setError]       = useState('');
  const [downloading, setDownloading] = useState(false);
  const [dataFound,   setDataFound]   = useState(true);

  /* 加载数据 */
  const loadTemplates = useCallback(() => {
    outputApi.templates().then(setTemplates).catch(() => {});
  }, []);

  useEffect(() => {
    loadTemplates();
    projectsApi.list().then(setProjects).catch(() => {});
  }, [loadTemplates]);

  /* 进度条动画 */
  useEffect(() => {
    if (!generating) return;
    const iv = setInterval(() => {
      setProgress(p => p >= 92 ? p : p + Math.random() * 7);
    }, 400);
    return () => clearInterval(iv);
  }, [generating]);

  /* 生成预览 */
  const handleGenerate = useCallback(async () => {
    if (!templateId || !projectId || !month) return;
    setError('');
    setMappings([]);
    setGenerating(true);
    setProgress(5);
    setStatusText('AI 正在读取模板字段...');

    try {
      setTimeout(() => setStatusText('正在匹配成本数据字段...'), 1200);
      setTimeout(() => setStatusText('正在计算置信度...'), 2800);

      const res = await outputApi.generate(
        templateId as number, projectId as number, month
      );

      // 修复：后端统一返回 preview[]，字段名为 sourceField/targetField
      const rows: MappingRow[] = (res.preview || []).map((m: any) => ({
        sourceField: m.sourceField ?? '',
        targetField: m.targetField ?? '',
        value:       m.value != null ? String(m.value) : null,
        confidence:  Number(m.confidence ?? 0),
        cell:        m.cell        ?? '',
        sheetIndex:  Number(m.sheetIndex ?? 0),
      }));

      setMappings(rows);
      setDataFound(res.dataFound !== false);
      setProgress(100);
      setStatusText('生成完成');
    } catch (e: any) {
      setError(e.message || '生成失败');
    } finally {
      setTimeout(() => setGenerating(false), 500);
    }
  }, [templateId, projectId, month]);

  /* 内联编辑 */
  const startEdit = (idx: number) => {
    setEditIdx(idx);
    setEditValue(mappings[idx].value ?? '');
  };
  const confirmEdit = () => {
    if (editIdx === null) return;
    setMappings(prev => prev.map((r, i) =>
      i === editIdx ? { ...r, value: editValue, confidence: 1 } : r
    ));
    setEditIdx(null);
  };
  const cancelEdit = () => setEditIdx(null);

  /* 下载 — 传入包含 cell/sheetIndex 的完整 mapping（修复漏洞2）*/
  const handleDownload = useCallback(async () => {
    if (!templateId || mappings.length === 0) return;
    setDownloading(true);
    setError('');
    try {
      const payload = mappings
        .filter(m => m.cell && m.value != null)
        .map(m => ({ cell: m.cell, value: m.value, sheetIndex: m.sheetIndex }));
      if (payload.length === 0) {
        setError('没有有效的字段映射，请先确认字段匹配（目标字段不能为空）');
        return;
      }
      await outputApi.download(templateId as number, payload);
    } catch (e: any) {
      setError(e.message || '下载失败');
    } finally {
      setDownloading(false);
    }
  }, [templateId, mappings]);

  /* 重置 */
  const handleReset = () => {
    setMappings([]);
    setTemplateId('');
    setProjectId('');
    setMonth('');
    setError('');
    setProgress(0);
    setStatusText('');
    setDataFound(true);
  };

  const templateOpts = templates.map(t => ({ value: t.id, label: t.name }));
  const projectOpts  = projects.map(p => ({ value: p.id, label: p.name, color: p.color }));
  const canGenerate  = templateId !== '' && projectId !== '' && month !== '';

  const mappedCount   = mappings.filter(m => m.targetField && m.cell).length;
  const unmappedCount = mappings.filter(m => !m.targetField || !m.cell).length;

  /* ─────────────────────── render ─────────────────────────── */
  return (
    <div className="space-y-5">

      {/* ── 模板管理面板 ── */}
      <TemplateManager
        templates={templates}
        onUploaded={loadTemplates}
        onDeleted={id => {
          setTemplates(prev => prev.filter(t => t.id !== id));
          if (templateId === id) setTemplateId('');
        }}
      />

      {/* ── 生成配置栏 ── */}
      <div className="bg-[#171B26] rounded-xl p-4 flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-[180px]">
          <label className="block text-xs text-gray-400 mb-1">模板</label>
          <CustomSelect
            options={templateOpts}
            value={templateId}
            onChange={v => { setTemplateId(v as number); setMappings([]); }}
            placeholder={templates.length ? '选择模板' : '← 先上传模板'}
          />
        </div>

        <div className="flex-1 min-w-[180px]">
          <label className="block text-xs text-gray-400 mb-1">项目</label>
          <CustomSelect
            options={projectOpts}
            value={projectId}
            onChange={v => setProjectId(v as number)}
            placeholder="选择项目"
          />
        </div>

        <div className="flex-1 min-w-[160px]">
          <label className="block text-xs text-gray-400 mb-1">月份</label>
          <input
            type="month"
            value={month}
            onChange={e => setMonth(e.target.value)}
            className="w-full bg-[#1E2333] text-gray-200 rounded-lg px-3 py-2 text-sm border border-gray-700 hover:border-[#4F7FFF] focus:border-[#4F7FFF] focus:outline-none transition-colors"
          />
        </div>

        <Button
          onClick={handleGenerate}
          disabled={!canGenerate || generating}
          loading={generating}
        >
          <Sparkles className="w-4 h-4 mr-1.5" />AI 生成
        </Button>
      </div>

      {/* ── 无模板提示 ── */}
      {templates.length === 0 && !generating && mappings.length === 0 && (
        <div className="flex items-center gap-2 bg-[#F5A623]/10 text-[#F5A623] rounded-lg px-4 py-3 text-sm">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          请先在上方「模板管理」中上传报表模板，再进行生成
        </div>
      )}

      {/* ── 无成本数据提示 ── */}
      {!dataFound && mappings.length > 0 && (
        <div className="flex items-center gap-2 bg-[#F5A623]/10 text-[#F5A623] rounded-lg px-4 py-3 text-sm">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          该项目在所选月份暂无录入数据，字段值均为空，可在「数据录入」页上传后重新生成
        </div>
      )}

      {/* ── 错误 ── */}
      {error && (
        <div className="flex items-center gap-2 bg-[#FF5C5C]/10 text-[#FF5C5C] rounded-lg px-4 py-3 text-sm">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />{error}
        </div>
      )}

      {/* ── 进度条 ── */}
      {generating && (
        <div className="bg-[#171B26] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-300">{statusText}</span>
            <span className="text-[#4F7FFF] font-mono">{Math.round(progress)}%</span>
          </div>
          <div className="w-full h-2 bg-[#1E2333] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300 ease-out"
              style={{ width: `${Math.min(progress, 100)}%`, background: 'linear-gradient(90deg, #4F7FFF, #2ECC8A)' }}
            />
          </div>
        </div>
      )}

      {/* ── 空状态 ── */}
      {!generating && mappings.length === 0 && templates.length > 0 && (
        <div className="bg-[#171B26] rounded-xl p-16 flex flex-col items-center text-center">
          <FileSpreadsheet className="w-12 h-12 text-gray-600 mb-4" />
          <p className="text-gray-400 text-sm">选择模板、项目和月份后点击「AI 生成」</p>
          <p className="text-gray-600 text-xs mt-1">AI 将自动匹配字段并生成报表预览</p>
        </div>
      )}

      {/* ── 预览表格 ── */}
      {mappings.length > 0 && (
        <>
          {/* 统计 bar */}
          <div className="flex items-center gap-4 text-xs text-gray-400 bg-[#171B26] rounded-xl px-5 py-3">
            <span>共 <strong className="text-white">{mappings.length}</strong> 个字段</span>
            <span className="text-[#2ECC8A]">✓ 已匹配 <strong>{mappedCount}</strong></span>
            {unmappedCount > 0 && (
              <span className="text-[#F5A623]">⚠ 未匹配 <strong>{unmappedCount}</strong>（可手动填入目标字段）</span>
            )}
          </div>

          <div className="bg-[#171B26] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-700/50 text-gray-400 text-xs uppercase tracking-wider">
                  <th className="px-4 py-3 text-left w-[3px]" />
                  <th className="px-4 py-3 text-left">源字段（数据库）</th>
                  <th className="px-4 py-3 text-left">目标字段（模板）</th>
                  <th className="px-4 py-3 text-left font-mono">单元格</th>
                  <th className="px-4 py-3 text-left">值</th>
                  <th className="px-4 py-3 text-left">置信度</th>
                  <th className="px-4 py-3 w-16" />
                </tr>
              </thead>
              <tbody>
                {mappings.map((row, idx) => {
                  const cc = confidenceColor(row.confidence);
                  const isEditing = editIdx === idx;
                  const hasTarget = !!row.targetField && !!row.cell;

                  return (
                    <tr
                      key={idx}
                      className={`border-b border-gray-800/40 transition-colors ${
                        !hasTarget ? 'opacity-50' : 'hover:bg-[#1E2333]/50'
                      }`}
                    >
                      {/* 颜色条 */}
                      <td className="pl-4 py-3 w-[3px]">
                        <span className="block w-[3px] h-8 rounded-full" style={{ backgroundColor: cc.bar }} />
                      </td>

                      {/* 源字段 */}
                      <td className="px-4 py-3 text-gray-300">{row.sourceField}</td>

                      {/* 目标字段 */}
                      <td className="px-4 py-3 text-gray-200">
                        {row.targetField || <span className="text-gray-600 italic">未匹配</span>}
                      </td>

                      {/* 单元格 */}
                      <td className="px-4 py-3 font-mono text-[#4F7FFF] text-xs">
                        {row.cell || '—'}
                      </td>

                      {/* 值（可编辑） */}
                      <td className="px-4 py-3">
                        {isEditing ? (
                          <input
                            autoFocus
                            value={editValue}
                            onChange={e => setEditValue(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') confirmEdit(); if (e.key === 'Escape') cancelEdit(); }}
                            className="w-32 bg-[#1E2333] text-white rounded px-2 py-1 text-sm border border-[#4F7FFF] focus:outline-none"
                          />
                        ) : (
                          <span className={row.value != null ? 'text-white font-mono' : 'text-gray-600 italic'}>
                            {row.value ?? '暂无数据'}
                          </span>
                        )}
                      </td>

                      {/* 置信度 */}
                      <td className="px-4 py-3">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono ${cc.pill}`}>
                          {row.confidence > 0 ? pct(row.confidence) : '—'}
                        </span>
                      </td>

                      {/* 编辑按钮 */}
                      <td className="px-3 py-3">
                        {isEditing ? (
                          <span className="flex items-center gap-1">
                            <button onClick={confirmEdit} className="p-1 text-[#2ECC8A] hover:bg-[#2ECC8A]/10 rounded">
                              <Check className="w-4 h-4" />
                            </button>
                            <button onClick={cancelEdit} className="p-1 text-[#FF5C5C] hover:bg-[#FF5C5C]/10 rounded">
                              <X className="w-4 h-4" />
                            </button>
                          </span>
                        ) : (
                          <button
                            onClick={() => startEdit(idx)}
                            className="p-1 text-gray-600 hover:text-[#4F7FFF] hover:bg-[#4F7FFF]/10 rounded transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 操作栏 */}
          <div className="flex items-center justify-between">
            <p className="text-xs text-gray-500">
              {mappedCount > 0
                ? `将写入 ${mappedCount} 个单元格`
                : '所有字段均未匹配到模板单元格，请确认模板格式'}
            </p>
            <div className="flex gap-3">
              <Button variant="secondary" onClick={handleReset}>
                <RotateCcw className="w-4 h-4 mr-1.5" />重置
              </Button>
              <Button onClick={handleDownload} loading={downloading} disabled={mappedCount === 0}>
                <Download className="w-4 h-4 mr-1.5" />下载 Excel
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
