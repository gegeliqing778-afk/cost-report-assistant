import { useState, useEffect } from 'react';
import { Download, Search, Loader2, Clock, ArrowRight, Save } from 'lucide-react';
import { historyApi, projectsApi } from '../api';
import Button from '../components/Button';
import CustomSelect from '../components/CustomSelect';
import Drawer from '../components/Drawer';

const FIELD_LABELS: Record<string, string> = {
  monthly_output: '本月完成产值',
  approved_output: '业主批复产值',
  owner_payable: '业主应付金额',
  monthly_receipt: '本月收款金额',
  cumulative_receipt: '累计收款金额',
  monthly_payment: '本月支付下游',
  cumulative_payment: '累计支付下游',
  payment_ratio: '累计支付下游占比',
};

const YEARS = Array.from({ length: 5 }, (_, i) => {
  const y = String(new Date().getFullYear() - i);
  return { value: y, label: `${y}年` };
});

export default function History() {
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [filterProject, setFilterProject] = useState<number | ''>('');
  const [filterYear, setFilterYear] = useState<string>('');

  // drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detail, setDetail] = useState<any>(null);
  const [detailFields, setDetailFields] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    projectsApi.list().then(setProjects).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params: any = {};
    if (filterProject) params.project = filterProject;
    if (filterYear) params.year = filterYear;
    historyApi.list(params).then(setRecords).catch(() => {}).finally(() => setLoading(false));
  }, [filterProject, filterYear]);

  const openDetail = async (record: any) => {
    setDetail(record);
    setDrawerOpen(true);
    try {
      const res = await historyApi.detail(record.project_id, record.month);
      setDetailFields(res.fields || []);
    } catch { setDetailFields([]); }
  };

  const loadLogs = async (fieldId: number) => {
    try {
      const res = await historyApi.logs(fieldId);
      setLogs(res);
    } catch { setLogs([]); }
  };

  const handleSaveEdit = async (fieldId: number) => {
    setSaving(true);
    try {
      await historyApi.update(fieldId, Number(editValue), '管理员');
      setEditingId(null);
      // refresh detail
      if (detail) {
        const res = await historyApi.detail(detail.project_id, detail.month);
        setDetailFields(res.fields || []);
      }
    } catch {} finally { setSaving(false); }
  };

  const projectOpts = [
    { value: '' as any, label: '全部项目' },
    ...projects.map((p: any) => ({ value: p.id, label: p.name, color: p.color })),
  ];

  const yearOpts = [{ value: '', label: '全部年份' }, ...YEARS];

  return (
    <div className="space-y-5">
      {/* filter bar */}
      <div className="bg-card rounded-xl p-4 flex flex-wrap items-end gap-4">
        <div className="w-48">
          <label className="block text-xs text-gray-400 mb-1">项目</label>
          <CustomSelect options={projectOpts} value={filterProject} onChange={(v) => setFilterProject(v as any)} placeholder="全部项目" />
        </div>
        <div className="w-36">
          <label className="block text-xs text-gray-400 mb-1">年份</label>
          <CustomSelect options={yearOpts} value={filterYear} onChange={(v) => setFilterYear(v as string)} placeholder="全部年份" />
        </div>
        <Button variant="secondary" onClick={() => historyApi.exportExcel({ project: filterProject || undefined, year: filterYear || undefined })}>
          <Download className="w-4 h-4 mr-1.5" />导出 Excel
        </Button>
      </div>

      {/* table */}
      <div className="bg-card rounded-xl border border-gray-800/50 overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-6 h-6 animate-spin text-accent" />
          </div>
        ) : records.length === 0 ? (
          <div className="flex flex-col items-center py-20 text-gray-500">
            <Clock className="w-10 h-10 mb-3 text-gray-600" />
            <p className="text-sm">暂无历史数据</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-gray-500 text-xs uppercase border-b border-gray-800">
                  <th className="px-4 py-3 text-left font-medium">项目名称</th>
                  <th className="px-4 py-3 text-left font-medium">月份</th>
                  <th className="px-4 py-3 text-right font-medium">完成产值</th>
                  <th className="px-4 py-3 text-right font-medium">批复产值</th>
                  <th className="px-4 py-3 text-right font-medium">收款</th>
                  <th className="px-4 py-3 text-right font-medium">支付</th>
                  <th className="px-4 py-3 text-right font-medium">占比</th>
                  <th className="px-4 py-3 text-center font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r, i) => (
                  <tr key={i} className="border-b border-gray-800 last:border-0 hover:bg-input/50 transition-colors cursor-pointer" onClick={() => openDetail(r)}>
                    <td className="px-4 py-3 text-white">{r.project_name}</td>
                    <td className="px-4 py-3 text-gray-400 font-mono">{r.month}</td>
                    <td className="px-4 py-3 text-right font-mono text-white">{(r.data?.monthly_output ?? '-')}</td>
                    <td className="px-4 py-3 text-right font-mono text-white">{(r.data?.approved_output ?? '-')}</td>
                    <td className="px-4 py-3 text-right font-mono text-white">{(r.data?.cumulative_receipt ?? '-')}</td>
                    <td className="px-4 py-3 text-right font-mono text-white">{(r.data?.cumulative_payment ?? '-')}</td>
                    <td className="px-4 py-3 text-right font-mono text-accent">{r.data?.payment_ratio != null ? `${r.data.payment_ratio}%` : '-'}</td>
                    <td className="px-4 py-3 text-center">
                      <button className="text-xs text-accent hover:underline">详情</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail Drawer */}
      <Drawer open={drawerOpen} onClose={() => { setDrawerOpen(false); setLogs([]); }} title={detail ? `${detail.project_name} · ${detail.month}` : '详情'}>
        <div className="space-y-4">
          {detailFields.map((f: any) => (
            <div key={f.id} className="flex items-center gap-3">
              <span className="text-xs text-gray-400 w-28 flex-shrink-0">{FIELD_LABELS[f.field_name] || f.field_name}</span>
              {editingId === f.id ? (
                <div className="flex items-center gap-2 flex-1">
                  <input
                    type="number"
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    className="flex-1 bg-input text-white rounded px-2 py-1 text-sm border border-accent focus:outline-none"
                    autoFocus
                  />
                  <button onClick={() => handleSaveEdit(f.id)} disabled={saving} className="text-success hover:text-success/80">
                    <Save className="w-4 h-4" />
                  </button>
                  <button onClick={() => setEditingId(null)} className="text-gray-500 hover:text-gray-300">×</button>
                </div>
              ) : (
                <div className="flex items-center gap-2 flex-1">
                  <span className="font-mono text-white text-sm">{f.value}</span>
                  <span className="text-xs text-gray-600">{f.unit}</span>
                  <button
                    onClick={(e) => { e.stopPropagation(); setEditingId(f.id); setEditValue(String(f.value)); loadLogs(f.id); }}
                    className="ml-auto text-gray-600 hover:text-accent text-xs"
                  >
                    编辑
                  </button>
                </div>
              )}
            </div>
          ))}

          {detailFields.length === 0 && <p className="text-gray-600 text-sm py-4">暂无字段数据</p>}

          {/* Logs */}
          {logs.length > 0 && (
            <div className="mt-6 pt-4 border-t border-gray-800">
              <h4 className="text-xs text-gray-400 mb-3">修改日志</h4>
              <div className="space-y-2">
                {logs.map((l: any) => (
                  <div key={l.id} className="flex items-center gap-2 text-xs">
                    <span className="text-gray-600">{l.changed_at}</span>
                    <span className="text-gray-400">{l.operator}</span>
                    <span className="text-gray-500">{FIELD_LABELS[l.field_name] || l.field_name}</span>
                    <span className="font-mono text-error">{l.old_value}</span>
                    <ArrowRight className="w-3 h-3 text-gray-600" />
                    <span className="font-mono text-success">{l.new_value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Drawer>
    </div>
  );
}
