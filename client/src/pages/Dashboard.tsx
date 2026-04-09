import { useEffect, useState } from 'react';
import {
  FolderKanban,
  FileCheck2,
  FileBarChart,
  BrainCircuit,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
} from 'lucide-react';
import { projectsApi, historyApi, settingsApi } from '../api';

/* ───── types ───── */
interface StatCard {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  color: string;        // tailwind ring / bg token
  bgColor: string;      // icon circle bg
}

interface ValidationItem {
  id: number;
  project: string;
  field: string;
  status: 'pass' | 'warn' | 'error';
  message: string;
}

interface RecentRecord {
  id: number;
  project: string;
  month: string;
  completedValue: number;
  approvedValue: number;
  status: string;
}

/* ───── helpers ───── */
const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const fmtNum = (n: number) =>
  n >= 10000
    ? `${(n / 10000).toFixed(1)}万`
    : n.toLocaleString('zh-CN');

const statusBadge = (s: string) => {
  switch (s) {
    case '已完成':
      return 'bg-[#2ECC8A]/15 text-[#2ECC8A]';
    case '待审核':
      return 'bg-[#F5A623]/15 text-[#F5A623]';
    default:
      return 'bg-[#4F7FFF]/15 text-[#4F7FFF]';
  }
};

/* ───── mock validation data (used when no API available) ───── */
const MOCK_VALIDATIONS: ValidationItem[] = [
  { id: 1, project: '高速公路A标段', field: '人工费', status: 'pass', message: '数据校验通过' },
  { id: 2, project: '桥梁B标段', field: '材料费', status: 'warn', message: '偏差 8.3%，超出阈值' },
  { id: 3, project: '隧道C标段', field: '机械费', status: 'error', message: '缺少批复产值数据' },
  { id: 4, project: '高速公路A标段', field: '间接费', status: 'pass', message: '数据校验通过' },
  { id: 5, project: '桥梁B标段', field: '安全生产费', status: 'warn', message: '金额为零，请确认' },
];

/* ================================================================== */
export default function Dashboard() {
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<any[]>([]);
  const [records, setRecords] = useState<any[]>([]);
  const [aiOk, setAiOk] = useState<boolean | null>(null);
  const [validations] = useState<ValidationItem[]>(MOCK_VALIDATIONS);

  /* ── fetch on mount ── */
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [pList, hList] = await Promise.allSettled([
          projectsApi.list(),
          historyApi.list(),
        ]);

        if (!cancelled) {
          if (pList.status === 'fulfilled') setProjects(pList.value);
          if (hList.status === 'fulfilled') setRecords(hList.value);
        }

        // AI status (non-blocking)
        try {
          await settingsApi.testAI();
          if (!cancelled) setAiOk(true);
        } catch {
          if (!cancelled) setAiOk(false);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, []);

  /* ── derived stats ── */
  const cm = currentMonth();
  const monthRecords = records.filter((r: any) => r.month === cm);
  const pendingReports = projects.length - monthRecords.length;

  const stats: StatCard[] = [
    {
      label: '项目总数',
      value: projects.length,
      icon: <FolderKanban className="w-5 h-5 text-[#4F7FFF]" />,
      color: '#4F7FFF',
      bgColor: 'bg-[#4F7FFF]/10',
    },
    {
      label: '本月已录入',
      value: monthRecords.length,
      icon: <FileCheck2 className="w-5 h-5 text-[#2ECC8A]" />,
      color: '#2ECC8A',
      bgColor: 'bg-[#2ECC8A]/10',
    },
    {
      label: '待生成报表',
      value: pendingReports > 0 ? pendingReports : 0,
      icon: <FileBarChart className="w-5 h-5 text-[#F5A623]" />,
      color: '#F5A623',
      bgColor: 'bg-[#F5A623]/10',
    },
    {
      label: 'AI模型状态',
      value: aiOk === null ? '检测中' : aiOk ? '正常' : '异常',
      icon: <BrainCircuit className={`w-5 h-5 ${aiOk === false ? 'text-[#FF5C5C]' : 'text-[#2ECC8A]'}`} />,
      color: aiOk === false ? '#FF5C5C' : '#2ECC8A',
      bgColor: aiOk === false ? 'bg-[#FF5C5C]/10' : 'bg-[#2ECC8A]/10',
    },
  ];

  /* ── recent records (latest 8) ── */
  const recentRecords: RecentRecord[] = records.slice(0, 8).map((r: any, i: number) => ({
    id: r.id ?? i,
    project: r.project_name ?? r.projectName ?? `项目${i + 1}`,
    month: r.month ?? cm,
    completedValue: r.completed_value ?? r.completedValue ?? 0,
    approvedValue: r.approved_value ?? r.approvedValue ?? 0,
    status: r.status ?? '已完成',
  }));

  /* ── validation status icon ── */
  const vIcon = (s: ValidationItem['status']) => {
    if (s === 'pass') return <CheckCircle2 className="w-4 h-4 text-[#2ECC8A]" />;
    if (s === 'warn') return <AlertTriangle className="w-4 h-4 text-[#F5A623]" />;
    return <XCircle className="w-4 h-4 text-[#FF5C5C]" />;
  };

  /* ================================================================ */
  if (loading) {
    return (
      <div className="flex items-center justify-center h-full min-h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-[#4F7FFF]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ── stat cards ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className="bg-[#171B26] rounded-xl p-4 flex items-center gap-4 border border-gray-800/50 hover:border-gray-700 transition-colors"
          >
            <div className={`${s.bgColor} rounded-lg p-2.5 flex-shrink-0`}>
              {s.icon}
            </div>
            <div>
              <p className="text-gray-400 text-xs mb-1">{s.label}</p>
              <p className="text-2xl font-mono font-bold text-white">{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ── two-column: validation + recent records ── */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* validation status */}
        <div className="lg:col-span-2 bg-[#171B26] rounded-xl border border-gray-800/50">
          <div className="px-5 py-4 border-b border-gray-800">
            <h2 className="text-sm font-medium text-white">数据校验状态</h2>
          </div>
          <ul className="divide-y divide-gray-800">
            {validations.map((v) => (
              <li key={v.id} className="px-5 py-3 flex items-start gap-3">
                <span className="mt-0.5">{vIcon(v.status)}</span>
                <div className="min-w-0">
                  <p className="text-sm text-white truncate">
                    {v.project}
                    <span className="text-gray-500 mx-1.5">/</span>
                    <span className="text-gray-400">{v.field}</span>
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">{v.message}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* recent records table */}
        <div className="lg:col-span-3 bg-[#171B26] rounded-xl border border-gray-800/50 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-800">
            <h2 className="text-sm font-medium text-white">近期录入记录</h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="text-gray-500 text-xs uppercase">
                  <th className="px-5 py-3 font-medium">项目</th>
                  <th className="px-5 py-3 font-medium">月份</th>
                  <th className="px-5 py-3 font-medium text-right">完成产值</th>
                  <th className="px-5 py-3 font-medium text-right">批复产值</th>
                  <th className="px-5 py-3 font-medium text-center">状态</th>
                </tr>
              </thead>
              <tbody>
                {recentRecords.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-gray-500 text-sm">
                      暂无录入记录
                    </td>
                  </tr>
                ) : (
                  recentRecords.map((r) => (
                    <tr key={r.id} className="border-b border-gray-800 last:border-b-0 hover:bg-[#1E2333]/50 transition-colors">
                      <td className="px-5 py-3 text-sm text-white truncate max-w-[160px]">{r.project}</td>
                      <td className="px-5 py-3 text-sm text-gray-400 font-mono">{r.month}</td>
                      <td className="px-5 py-3 text-sm text-white font-mono text-right">{fmtNum(r.completedValue)}</td>
                      <td className="px-5 py-3 text-sm text-white font-mono text-right">{fmtNum(r.approvedValue)}</td>
                      <td className="px-5 py-3 text-center">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium ${statusBadge(r.status)}`}>
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
