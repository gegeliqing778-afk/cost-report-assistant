import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Upload as UploadIcon,
  FileSpreadsheet,
  Check,
  X,
  AlertCircle,
  Loader2,
  ChevronRight,
  Save,
  Plus,
  BookOpen,
} from 'lucide-react';
import { uploadApi, projectsApi, synonymsApi } from '../api';
import Button from '../components/Button';
import CustomSelect from '../components/CustomSelect';

/* ─────────────────────── types ─────────────────────── */

interface ParsedField {
  originalName: string;
  standardName: string;
  value: number;
  matchType: 'exact' | 'synonym' | 'ai' | 'unknown';
}

interface ValidationRule {
  name: string;
  passed: boolean;
  message: string;
}

interface SynonymGroup {
  id: number;
  standard_name: string;
  aliases: string[];
}

interface DetectedProject {
  name: string;
  matchedId: number | null;
  matchedName: string | null;
}

/* ─────────────────────── constants ─────────────────── */

const STEPS = ['上传文件', 'AI解析进度', '核对修正', '确认存储'] as const;

/** Standard field labels that can be chosen in the review step */
const CORE_LABELS = [
  '项目名称',
  '本月完成产值',
  '业主批复产值',
  '业主应付金额',
  '本月收款金额',
  '累计收款金额',
  '本月支付下游',
  '累计支付下游',
  '累计支付下游占比',
];

const MATCH_BADGE: Record<string, { bg: string; text: string; label: string }> = {
  exact:   { bg: 'bg-[#2ECC8A]/15', text: 'text-[#2ECC8A]', label: '精确匹配' },
  synonym: { bg: 'bg-[#4F7FFF]/15', text: 'text-[#4F7FFF]', label: '同义词' },
  ai:      { bg: 'bg-[#F5A623]/15', text: 'text-[#F5A623]', label: 'AI识别' },
  unknown: { bg: 'bg-[#FF5C5C]/15', text: 'text-[#FF5C5C]', label: '未识别' },
};

/**
 * Label → DB field key mapping (must stay in sync with server CORE_FIELDS)
 */
const LABEL_TO_KEY: Record<string, string> = {
  '项目名称':         'project_name',
  '本月完成产值':     'monthly_output',
  '业主批复产值':     'approved_output',
  '业主应付金额':     'owner_payable',
  '本月收款金额':     'monthly_receipt',
  '累计收款金额':     'cumulative_receipt',
  '本月支付下游':     'monthly_payment',
  '累计支付下游':     'cumulative_payment',
  '累计支付下游占比': 'payment_ratio',
};

/** Convert ParsedField[] → CostRecord expected by the backend.
 *  项目名称 is excluded — the project is tracked via projectId, not a text value. */
function fieldsToRecord(fields: ParsedField[]): Record<string, any> {
  const record: Record<string, any> = {};
  for (const f of fields) {
    if (f.standardName === '项目名称') continue;
    const key = LABEL_TO_KEY[f.standardName];
    if (key) record[key] = f.value;
  }
  return record;
}

/* sessionStorage key for persisting parse results across navigation */
const SESSION_KEY = 'upload_draft';

/* ═══════════════════════ Component ═══════════════════ */

export default function Upload() {
  const [step,            setStep]            = useState(0);
  const [file,            setFile]            = useState<File | null>(null);
  const [fields,          setFields]          = useState<ParsedField[]>([]);
  const [unit,            setUnit]            = useState<'万元' | '元'>('万元');
  const [validationRules, setValidationRules] = useState<ValidationRule[]>([]);
  const [projects,        setProjects]        = useState<{ value: number; label: string; color?: string }[]>([]);
  const [synonymGroups,   setSynonymGroups]   = useState<SynonymGroup[]>([]);
  const [projectId,       setProjectId]       = useState<number | ''>('');
  const [month,           setMonth]           = useState('');
  const [error,           setError]           = useState('');
  const [saving,          setSaving]          = useState(false);
  const [dragging,        setDragging]        = useState(false);

  // project detection (Feature: auto-match)
  const [detectedProject,   setDetectedProject]   = useState<DetectedProject | null>(null);
  const [showNewProjForm,   setShowNewProjForm]   = useState(false);
  const [newProjName,       setNewProjName]       = useState('');
  const [creatingProject,   setCreatingProject]   = useState(false);

  // inline synonym editor
  const [synonymPanelIdx,    setSynonymPanelIdx]    = useState<number | null>(null);
  // mode: 'existing' = add alias to existing group; 'new' = create brand-new group
  const [synonymMode,        setSynonymMode]        = useState<'existing' | 'new'>('existing');
  const [synonymPanelTarget, setSynonymPanelTarget] = useState('');
  const [newGroupStdName,    setNewGroupStdName]    = useState('');
  const [addingAlias,        setAddingAlias]        = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  const resetError = () => setError('');

  /* ── Feature: restore parse draft on mount ── */
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw);
      // Only restore if there are parsed fields and we were mid-flow
      if (draft.fields?.length > 0 && draft.step >= 2) {
        setStep(draft.step);
        setFields(draft.fields);
        setUnit(draft.unit ?? '万元');
        setProjectId(draft.projectId ?? '');
        setMonth(draft.month ?? '');
        setValidationRules(draft.validationRules ?? []);
        setDetectedProject(draft.detectedProject ?? null);
      }
    } catch {}
  }, []);

  /* ── Feature: persist parse state when navigating away ── */
  useEffect(() => {
    if (step >= 2 && fields.length > 0) {
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({
          step, fields, unit, projectId, month, validationRules, detectedProject,
        }));
      } catch {}
    } else if (step === 0) {
      sessionStorage.removeItem(SESSION_KEY);
    }
  }, [step, fields, unit, projectId, month, validationRules, detectedProject]);

  /* ── load projects + synonym groups on mount ── */
  useEffect(() => {
    projectsApi.list().then((list: any[]) => {
      setProjects(list.map(p => ({ value: p.id, label: p.name, color: p.color })));
    }).catch(() => {});

    synonymsApi.list().then((list: any[]) => {
      setSynonymGroups(list);
    }).catch(() => {});
  }, []);

  /* ── file validation ── */
  const pickFile = (f: File) => {
    resetError();
    const ext = f.name.split('.').pop()?.toLowerCase();
    if (!['xlsx', 'xls', 'csv'].includes(ext || '')) {
      setError('仅支持 .xlsx / .xls / .csv 文件');
      return;
    }
    setFile(f);
  };

  /* ── Step 0 → 1 : parse ── */
  const startParse = useCallback(async () => {
    if (!file) return;
    if (!month) { setError('请先选择数据月份'); return; }

    setStep(1);
    resetError();
    try {
      const res = await uploadApi.parse(file);

      const parsed: ParsedField[] = (res.mappings || []).map((f: any) => ({
        originalName: f.original ?? f.originalName ?? f.original_name ?? '',
        standardName: f.standard ?? f.standardName ?? f.standard_name ?? '',
        value:        Number(f.value ?? 0),
        matchType:    f.match_type ?? f.matchType ?? 'unknown',
      }));
      setFields(parsed);

      // Feature 1: handle detected project from parse result
      if (res.detectedProject) {
        const dp: DetectedProject = res.detectedProject;
        setDetectedProject(dp);
        if (dp.matchedId && !projectId) {
          setProjectId(dp.matchedId);
        }
      }

      setStep(2);
    } catch (e: any) {
      setError(e.message || '解析失败');
      setStep(0);
    }
  }, [file, month, projectId]);

  /* ── Step 2 → 3 : validate ── */
  const startValidate = useCallback(async () => {
    resetError();
    try {
      const record = fieldsToRecord(fields);
      const res = await uploadApi.validate(record);

      const rules: ValidationRule[] = (res.results || []).map((r: any) => ({
        name:    r.name ?? '',
        passed:  !!r.passed,
        message: r.errorMsg ?? r.message ?? '',
      }));
      setValidationRules(rules);
      setStep(3);
    } catch (e: any) {
      setError(e.message || '校验失败');
    }
  }, [fields]);

  /* ── unit toggle ── */
  const toggleUnit = () => {
    const next = unit === '万元' ? '元' : '万元';
    setFields(prev => prev.map(f => ({
      ...f,
      value: next === '元' ? f.value * 10000 : f.value / 10000,
    })));
    setUnit(next);
  };

  /* ── save ── */
  const handleSave = async () => {
    if (!projectId) { setError('请选择所属项目'); return; }
    if (!month || !/^\d{4}-\d{2}$/.test(month)) { setError('月份格式错误，请重新选择'); return; }

    setSaving(true);
    resetError();
    try {
      const record = fieldsToRecord(fields);
      const normalised = unit === '元'
        ? Object.fromEntries(Object.entries(record).map(([k, v]) => [k, typeof v === 'number' ? v / 10000 : v]))
        : record;
      await uploadApi.save(normalised, projectId as number, month);
      setStep(4);
    } catch (e: any) {
      setError(e.message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  /* ── inline field edits ── */
  const updateFieldValue    = (idx: number, val: number)  =>
    setFields(prev => prev.map((f, i) => i === idx ? { ...f, value: val }        : f));
  const updateFieldStandard = (idx: number, name: string) =>
    setFields(prev => prev.map((f, i) => i === idx ? { ...f, standardName: name } : f));

  /* ── Feature 1: create new project ── */
  const handleCreateProject = async () => {
    if (!newProjName.trim()) return;
    setCreatingProject(true);
    resetError();
    try {
      const proj = await projectsApi.create({ name: newProjName.trim() });
      setProjects(prev => [...prev, { value: proj.id, label: proj.name, color: proj.color }]);
      setProjectId(proj.id);
      setShowNewProjForm(false);
      setDetectedProject(null);
    } catch (e: any) {
      setError(e.message || '创建项目失败');
    } finally {
      setCreatingProject(false);
    }
  };

  /* ── Synonym library: add alias to EXISTING group ── */
  const handleAddAlias = async (fieldIdx: number) => {
    if (!synonymPanelTarget) { setError('请选择标准字段名'); return; }
    const originalName = fields[fieldIdx].originalName;
    setAddingAlias(true);
    resetError();
    try {
      const group = synonymGroups.find(g => g.standard_name === synonymPanelTarget);
      if (group) {
        if (!group.aliases.includes(originalName)) {
          const newAliases = [...group.aliases, originalName];
          await synonymsApi.update(group.id, { aliases: newAliases });
          setSynonymGroups(prev =>
            prev.map(g => g.id === group.id ? { ...g, aliases: newAliases } : g)
          );
        }
      } else {
        const created = await synonymsApi.create({ standard_name: synonymPanelTarget, aliases: [originalName] });
        setSynonymGroups(prev => [...prev, created]);
      }
      setFields(prev => prev.map((f, i) =>
        i === fieldIdx ? { ...f, standardName: synonymPanelTarget, matchType: 'synonym' } : f
      ));
      closeSynonymPanel();
    } catch (e: any) {
      setError(e.message || '添加同义词失败');
    } finally {
      setAddingAlias(false);
    }
  };

  /* ── Synonym library: create a NEW group ── */
  const handleCreateSynonymGroup = async (fieldIdx: number) => {
    const stdName = newGroupStdName.trim();
    if (!stdName) { setError('请输入新词组的标准名称'); return; }
    const originalName = fields[fieldIdx].originalName;
    setAddingAlias(true);
    resetError();
    try {
      // If a group with this standard_name already exists, just add the alias
      const existing = synonymGroups.find(g => g.standard_name === stdName);
      if (existing) {
        if (!existing.aliases.includes(originalName)) {
          const newAliases = [...existing.aliases, originalName];
          await synonymsApi.update(existing.id, { aliases: newAliases });
          setSynonymGroups(prev =>
            prev.map(g => g.id === existing.id ? { ...g, aliases: newAliases } : g)
          );
        }
      } else {
        const created = await synonymsApi.create({ standard_name: stdName, aliases: [originalName] });
        setSynonymGroups(prev => [...prev, created]);
      }
      setFields(prev => prev.map((f, i) =>
        i === fieldIdx ? { ...f, standardName: stdName, matchType: 'synonym' } : f
      ));
      closeSynonymPanel();
    } catch (e: any) {
      setError(e.message || '新建词组失败');
    } finally {
      setAddingAlias(false);
    }
  };

  const closeSynonymPanel = () => {
    setSynonymPanelIdx(null);
    setSynonymPanelTarget('');
    setNewGroupStdName('');
    setSynonymMode('existing');
  };

  /* ── drag & drop ── */
  const onDragOver  = (e: React.DragEvent) => { e.preventDefault(); setDragging(true); };
  const onDragLeave = () => setDragging(false);
  const onDrop      = (e: React.DragEvent) => {
    e.preventDefault(); setDragging(false);
    const f = e.dataTransfer.files[0]; if (f) pickFile(f);
  };

  /* ═══════════════════ sub-components ════════════════ */

  const StepIndicator = () => (
    <div className="flex items-center justify-center mb-10">
      {STEPS.map((label, i) => {
        const done   = step > i || step === 4;
        const active = step === i;
        return (
          <React.Fragment key={label}>
            {i > 0 && (
              <div className={`w-12 h-0.5 transition-colors duration-300 ${step > i ? 'bg-[#4F7FFF]' : 'bg-gray-700'}`} />
            )}
            <div className="flex flex-col items-center gap-1.5">
              <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold transition-all duration-300 ${
                done   ? 'bg-[#2ECC8A] text-white'
                : active ? 'bg-[#4F7FFF] text-white shadow-lg shadow-[#4F7FFF]/30'
                : 'bg-[#1E2333] text-gray-500 border border-gray-700'
              }`}>
                {done ? <Check className="w-4 h-4" /> : i + 1}
              </div>
              <span className={`text-xs whitespace-nowrap ${active ? 'text-[#4F7FFF] font-medium' : done ? 'text-gray-400' : 'text-gray-600'}`}>
                {label}
              </span>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );

  /* Step 0: upload — includes project, month, unit selectors */
  const StepUpload = () => (
    <div className="space-y-6">
      {/* Project + Month + Unit */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs text-gray-400 mb-1.5">所属项目</label>
          <CustomSelect
            options={projects}
            value={projectId}
            onChange={v => setProjectId(v as number)}
            placeholder="选择项目（可自动匹配）"
          />
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1.5">
            数据月份 <span className="text-[#FF5C5C]">*</span>
          </label>
          <input
            type="month"
            value={month}
            onChange={e => setMonth(e.target.value)}
            className="w-full bg-[#1E2333] text-gray-200 rounded-lg px-3 py-2 text-sm border border-gray-700 hover:border-[#4F7FFF] focus:border-[#4F7FFF] focus:outline-none transition-colors"
          />
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1.5">数据单位</label>
          <div className="flex rounded-lg overflow-hidden border border-gray-700">
            {(['万元', '元'] as const).map(u => (
              <button
                key={u}
                onClick={() => setUnit(u)}
                className={`flex-1 py-2 text-sm font-medium transition-colors ${
                  unit === u
                    ? 'bg-[#4F7FFF] text-white'
                    : 'bg-[#1E2333] text-gray-400 hover:text-gray-200'
                }`}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* File upload area */}
      <div
        onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        className={`w-full cursor-pointer border-2 border-dashed rounded-xl p-10 flex flex-col items-center gap-4 transition-colors duration-200 ${
          dragging ? 'border-[#4F7FFF] bg-[#4F7FFF]/5'
          : file   ? 'border-[#2ECC8A] bg-[#2ECC8A]/5'
          : 'border-gray-700 hover:border-[#4F7FFF]'
        }`}
      >
        <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden"
          onChange={e => { const f = e.target.files?.[0]; if (f) pickFile(f); }}
        />
        {file ? (
          <>
            <FileSpreadsheet className="w-12 h-12 text-[#2ECC8A]" />
            <p className="text-gray-200 font-medium">{file.name}</p>
            <p className="text-xs text-gray-500">{(file.size / 1024).toFixed(1)} KB · 点击重新选择</p>
          </>
        ) : (
          <>
            <UploadIcon className="w-12 h-12 text-gray-500" />
            <p className="text-gray-300 text-sm">拖拽文件到此处，或点击选择文件</p>
            <p className="text-xs text-gray-600">支持 .xlsx / .xls / .csv</p>
          </>
        )}
      </div>

      {file && (
        <div className="flex justify-end">
          <Button onClick={startParse}>
            开始解析 <ChevronRight className="w-4 h-4 ml-1" />
          </Button>
        </div>
      )}
    </div>
  );

  /* Step 1: parsing */
  const StepParsing = () => (
    <div className="flex flex-col items-center gap-6 py-12">
      <Loader2 className="w-14 h-14 text-[#4F7FFF] animate-spin" />
      <p className="text-gray-200 text-lg font-medium">AI 正在识别字段...</p>
      <p className="text-gray-500 text-sm">正在解析文件内容、匹配标准字段并识别项目名称</p>
    </div>
  );

  /* Step 2: review — Feature 1 banners + Feature 2 synonym panel */
  const StepReview = () => (
    <div className="space-y-5">

      {/* Feature 1: project matched automatically */}
      {detectedProject?.matchedId && (
        <div className="flex items-center gap-2.5 bg-[#2ECC8A]/10 border border-[#2ECC8A]/30 rounded-lg px-4 py-3">
          <Check className="w-4 h-4 text-[#2ECC8A] flex-shrink-0" />
          <p className="text-sm text-gray-300">
            已自动匹配项目：<span className="text-[#2ECC8A] font-medium">{detectedProject.matchedName}</span>
          </p>
        </div>
      )}

      {/* Feature 1: project not matched — prompt to create */}
      {detectedProject && !detectedProject.matchedId && !showNewProjForm && (
        <div className="flex items-center justify-between gap-4 bg-[#F5A623]/10 border border-[#F5A623]/30 rounded-lg px-4 py-3">
          <div>
            <p className="text-sm text-[#F5A623] font-medium">
              文件中检测到项目名称：{detectedProject.name}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">未在系统中找到匹配项目，是否新建？</p>
          </div>
          <Button size="sm" onClick={() => { setNewProjName(detectedProject.name); setShowNewProjForm(true); }}>
            新建项目
          </Button>
        </div>
      )}

      {/* Feature 1: new project creation form */}
      {showNewProjForm && (
        <div className="bg-[#1E2333] border border-[#4F7FFF]/40 rounded-lg px-4 py-4 space-y-3">
          <p className="text-sm text-gray-300 font-medium">新建项目</p>
          <input
            type="text"
            value={newProjName}
            onChange={e => setNewProjName(e.target.value)}
            placeholder="项目名称"
            className="w-full bg-[#0F1117] text-gray-200 rounded-md px-3 py-2 text-sm border border-gray-700 focus:border-[#4F7FFF] focus:outline-none"
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={handleCreateProject} loading={creatingProject}>确认新建</Button>
            <Button size="sm" variant="secondary" onClick={() => setShowNewProjForm(false)}>取消</Button>
          </div>
        </div>
      )}

      {/* Header row with unit toggle */}
      <div className="flex items-center justify-between">
        <h3 className="text-gray-200 font-medium">字段映射结果</h3>
        <div className="flex items-center gap-3">
          <span className="text-xs text-gray-400">单位切换</span>
          <button
            onClick={toggleUnit}
            className="relative w-20 h-8 rounded-full bg-[#1E2333] border border-gray-700 flex items-center transition-colors"
          >
            <span className={`absolute top-0.5 h-7 w-10 rounded-full bg-[#4F7FFF] transition-all duration-300 ${unit === '元' ? 'left-[38px]' : 'left-0.5'}`} />
            <span className={`relative z-10 flex-1 text-center text-xs font-medium ${unit === '万元' ? 'text-white' : 'text-gray-500'}`}>万元</span>
            <span className={`relative z-10 flex-1 text-center text-xs font-medium ${unit === '元' ? 'text-white' : 'text-gray-500'}`}>元</span>
          </button>
        </div>
      </div>

      {/* Fields table */}
      <div className="overflow-x-auto rounded-xl border border-gray-700/60">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[#1E2333] text-gray-400 text-xs uppercase tracking-wider">
              <th className="text-left px-4 py-3 font-medium">原始字段名</th>
              <th className="text-left px-4 py-3 font-medium">标准字段名</th>
              <th className="text-right px-4 py-3 font-medium">数值（{unit}）</th>
              <th className="text-center px-4 py-3 font-medium">匹配状态</th>
              <th className="text-center px-4 py-3 font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {fields.map((f, idx) => {
              // 项目名称由顶部选择器处理，不在此表格中显示
              if (f.standardName === '项目名称') return null;
              const badge = MATCH_BADGE[f.matchType] ?? MATCH_BADGE.unknown;
              const isUnknown = f.matchType === 'unknown' || !LABEL_TO_KEY[f.standardName];
              return (
                <React.Fragment key={idx}>
                  <tr className="hover:bg-[#1E2333]/40 transition-colors">
                    <td className="px-4 py-3 text-gray-300">{f.originalName}</td>
                    <td className="px-4 py-3">
                      {/* Feature 2 fix: dropdown instead of free-text input */}
                      <CustomSelect
                        options={[{ value: '', label: '— 不映射 —' }, ...CORE_LABELS.map(l => ({ value: l, label: l }))]}
                        value={f.standardName || ''}
                        onChange={v => updateFieldStandard(idx, String(v))}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <input
                        type="number"
                        value={f.value}
                        onChange={e => updateFieldValue(idx, Number(e.target.value))}
                        className="w-32 ml-auto bg-[#1E2333] text-gray-200 rounded-md px-2.5 py-1.5 text-sm text-right border border-gray-700 focus:border-[#4F7FFF] focus:outline-none"
                      />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-medium ${badge.bg} ${badge.text}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      {/* Feature 2: show "+" only for unrecognised/unmapped fields */}
                      {isUnknown && (
                        <button
                          title="加入同义词库"
                          onClick={() => {
                            const isOpen = synonymPanelIdx === idx;
                            setSynonymPanelIdx(isOpen ? null : idx);
                            if (!isOpen) {
                              setSynonymMode('existing');
                              setSynonymPanelTarget('');
                              setNewGroupStdName(f.originalName);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#4F7FFF]/10 text-[#4F7FFF] text-xs hover:bg-[#4F7FFF]/20 transition-colors"
                        >
                          <BookOpen className="w-3 h-3" />
                          加入词库
                        </button>
                      )}
                    </td>
                  </tr>

                  {/* Inline synonym panel */}
                  {synonymPanelIdx === idx && (
                    <tr className="bg-[#1E2333]/60">
                      <td colSpan={5} className="px-4 py-4">
                        {/* Mode tabs */}
                        <div className="flex gap-1 mb-3">
                          {(['existing', 'new'] as const).map(mode => (
                            <button
                              key={mode}
                              onClick={() => { setSynonymMode(mode); setSynonymPanelTarget(''); setNewGroupStdName(f.originalName); }}
                              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                                synonymMode === mode
                                  ? 'bg-[#4F7FFF] text-white'
                                  : 'bg-[#0F1117] text-gray-400 hover:text-gray-200'
                              }`}
                            >
                              {mode === 'existing' ? '加入已有词组' : '新建词组'}
                            </button>
                          ))}
                        </div>

                        {/* Mode: add alias to existing group */}
                        {synonymMode === 'existing' && (
                          <div className="flex items-center gap-3 flex-wrap">
                            <span className="text-xs text-gray-400 flex-shrink-0">
                              将「{f.originalName}」映射到：
                            </span>
                            <div className="flex-1 min-w-[200px] max-w-xs">
                              <CustomSelect
                                options={CORE_LABELS.map(l => ({ value: l, label: l }))}
                                value={synonymPanelTarget}
                                onChange={v => setSynonymPanelTarget(String(v))}
                                placeholder="选择标准字段名"
                              />
                            </div>
                            <Button size="sm" onClick={() => handleAddAlias(idx)} loading={addingAlias} disabled={!synonymPanelTarget}>
                              <Plus className="w-3 h-3 mr-1" />加入词库并映射
                            </Button>
                            <Button size="sm" variant="secondary" onClick={closeSynonymPanel}>取消</Button>
                          </div>
                        )}

                        {/* Mode: create new synonym group */}
                        {synonymMode === 'new' && (
                          <div className="flex items-center gap-3 flex-wrap">
                            <span className="text-xs text-gray-400 flex-shrink-0">
                              新词组标准名称：
                            </span>
                            <input
                              type="text"
                              value={newGroupStdName}
                              onChange={e => setNewGroupStdName(e.target.value)}
                              placeholder="输入标准字段名（如：本月完成产值）"
                              className="flex-1 min-w-[220px] max-w-sm bg-[#0F1117] text-gray-200 rounded-md px-3 py-1.5 text-sm border border-gray-700 focus:border-[#4F7FFF] focus:outline-none"
                            />
                            <Button size="sm" onClick={() => handleCreateSynonymGroup(idx)} loading={addingAlias} disabled={!newGroupStdName.trim()}>
                              <Plus className="w-3 h-3 mr-1" />创建词组并映射
                            </Button>
                            <Button size="sm" variant="secondary" onClick={closeSynonymPanel}>取消</Button>
                          </div>
                        )}

                        <p className="text-xs text-gray-600 mt-2">
                          {synonymMode === 'existing'
                            ? `「${f.originalName}」将作为别名加入所选词组，下次上传自动识别。`
                            : `「${f.originalName}」将作为别名，与新词组「${newGroupStdName || '…'}」一起保存到词库。`
                          }
                        </p>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {fields.length === 0 && (
              <tr><td colSpan={5} className="text-center py-8 text-gray-600">暂无解析数据</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end">
        <Button onClick={startValidate}>
          下一步：校验数据 <ChevronRight className="w-4 h-4 ml-1" />
        </Button>
      </div>
    </div>
  );

  /* Step 3: confirm + save — project/month already set in Step 0 */
  const StepConfirm = () => (
    <div className="space-y-6">
      {/* Validation results */}
      <div className="bg-[#171B26] rounded-xl border border-gray-700/60 p-5 space-y-3">
        <h3 className="text-gray-200 font-medium mb-2">校验结果</h3>
        {validationRules.length === 0 && (
          <p className="text-gray-500 text-sm">所有校验规则均已通过</p>
        )}
        {validationRules.map((r, i) => (
          <div key={i} className="flex items-start gap-3">
            {r.passed
              ? <Check className="w-5 h-5 text-[#2ECC8A] flex-shrink-0 mt-0.5" />
              : <X     className="w-5 h-5 text-[#FF5C5C] flex-shrink-0 mt-0.5" />
            }
            <div>
              <p className={`text-sm ${r.passed ? 'text-gray-300' : 'text-[#FF5C5C]'}`}>{r.name}</p>
              {r.message && <p className="text-xs text-gray-500 mt-0.5">{r.message}</p>}
            </div>
          </div>
        ))}
      </div>

      {/* Summary of chosen project + month */}
      <div className="grid grid-cols-2 gap-4 bg-[#1E2333] rounded-lg px-4 py-3 text-sm">
        <div>
          <span className="text-gray-500 text-xs">所属项目</span>
          <p className="text-gray-200 mt-0.5">
            {projects.find(p => p.value === projectId)?.label || <span className="text-[#FF5C5C]">未选择</span>}
          </p>
        </div>
        <div>
          <span className="text-gray-500 text-xs">数据月份</span>
          <p className="text-gray-200 mt-0.5">{month || <span className="text-[#FF5C5C]">未选择</span>}</p>
        </div>
      </div>

      {(!projectId || !month) && (
        <div className="flex items-center gap-2 bg-[#FF5C5C]/10 text-[#FF5C5C] rounded-lg px-4 py-3 text-sm">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          请返回第一步选择所属项目和数据月份
        </div>
      )}

      {validationRules.some(r => !r.passed) && (
        <div className="flex items-center gap-2 bg-[#FF5C5C]/10 text-[#FF5C5C] rounded-lg px-4 py-3 text-sm">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          存在校验错误，请返回上一步修正数据后再保存
        </div>
      )}

      <div className="flex items-center justify-between pt-2">
        <Button variant="secondary" onClick={() => setStep(2)}>返回修正</Button>
        <Button
          onClick={handleSave}
          loading={saving}
          disabled={!projectId || !month || validationRules.some(r => !r.passed && r.message !== '')}
        >
          <Save className="w-4 h-4 mr-1.5" />确认保存
        </Button>
      </div>
    </div>
  );

  /* Step 4: done */
  const StepDone = () => (
    <div className="flex flex-col items-center gap-5 py-12">
      <div className="w-16 h-16 rounded-full bg-[#2ECC8A]/15 flex items-center justify-center">
        <Check className="w-8 h-8 text-[#2ECC8A]" />
      </div>
      <p className="text-gray-200 text-lg font-medium">数据已保存成功</p>
      <p className="text-gray-500 text-sm">可前往「历史数据」查看录入记录</p>
      <Button variant="secondary" onClick={() => {
        sessionStorage.removeItem(SESSION_KEY);
        setStep(0); setFile(null); setFields([]); setValidationRules([]);
        setProjectId(''); setMonth(''); setUnit('万元');
        setDetectedProject(null); setShowNewProjForm(false);
        closeSynonymPanel();
      }}>
        继续上传
      </Button>
    </div>
  );

  /* ════════════════════ main render ═══════════════════ */
  return (
    <div className="min-h-full bg-[#0F1117] p-6 md:p-10">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-xl font-semibold text-gray-100 mb-1">上传成本数据</h1>
        <p className="text-sm text-gray-500 mb-8">上传 Excel / CSV 文件，AI 自动识别并匹配标准字段</p>

        <StepIndicator />

        <div className="bg-[#171B26] rounded-2xl border border-gray-700/40 p-6 md:p-8">
          {error && (
            <div className="flex items-center gap-2 mb-5 px-4 py-3 rounded-lg bg-[#FF5C5C]/10 border border-[#FF5C5C]/20">
              <AlertCircle className="w-4 h-4 text-[#FF5C5C] flex-shrink-0" />
              <span className="text-sm text-[#FF5C5C]">{error}</span>
            </div>
          )}

          {step === 0 && <StepUpload />}
          {step === 1 && <StepParsing />}
          {step === 2 && <StepReview />}
          {step === 3 && <StepConfirm />}
          {step === 4 && <StepDone />}
        </div>
      </div>
    </div>
  );
}
