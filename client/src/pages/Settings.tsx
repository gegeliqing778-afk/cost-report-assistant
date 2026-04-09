import { useState, useEffect } from 'react';
import { Save, Loader2, CheckCircle, XCircle, Wifi, Brain, Users, HardDrive, Info, RefreshCw, Cpu, Check } from 'lucide-react';
import { settingsApi } from '../api';
import Button from '../components/Button';

const TABS = [
  { key: 'feishu', label: '飞书配置', icon: Wifi },
  { key: 'ai', label: 'AI 模型', icon: Brain },
  { key: 'users', label: '用户管理', icon: Users },
  { key: 'storage', label: '存储设置', icon: HardDrive },
  { key: 'about', label: '关于', icon: Info },
] as const;

type TabKey = typeof TABS[number]['key'];

interface DetectedModel {
  name: string;
  size: string;
  sizeBytes: number;
  modifiedAt: string;
  family: string;
  paramSize: string;
  quantization: string;
}

export default function Settings() {
  const [tab, setTab] = useState<TabKey>('feishu');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<{ type: string; ok: boolean; msg: string } | null>(null);

  // AI model detection
  const [detectedModels, setDetectedModels] = useState<DetectedModel[]>([]);
  const [detecting, setDetecting] = useState(false);
  const [detectError, setDetectError] = useState('');

  useEffect(() => {
    settingsApi.get().then(setSettings).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const update = (key: string, value: string) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await settingsApi.save(settings);
      setTestResult({ type: 'save', ok: true, msg: '保存成功' });
    } catch (e: any) {
      setTestResult({ type: 'save', ok: false, msg: e.message || '保存失败' });
    } finally { setSaving(false); }
  };

  const testAI = async () => {
    setTestResult(null);
    try {
      const res = await settingsApi.testAI();
      setTestResult({ type: 'ai', ok: res.ok, msg: res.error || `模型 ${res.model} 连接正常` });
    } catch (e: any) {
      setTestResult({ type: 'ai', ok: false, msg: e.message });
    }
  };

  const testFeishu = async () => {
    setTestResult(null);
    try {
      const res = await settingsApi.testFeishu();
      setTestResult({ type: 'feishu', ok: res.ok, msg: res.error || '飞书连接正常' });
    } catch (e: any) {
      setTestResult({ type: 'feishu', ok: false, msg: e.message });
    }
  };

  const Field = ({ label, k, placeholder, type = 'text' }: { label: string; k: string; placeholder?: string; type?: string }) => (
    <div>
      <label className="block text-xs text-gray-400 mb-1">{label}</label>
      <input
        type={type}
        value={settings[k] || ''}
        onChange={(e) => update(k, e.target.value)}
        placeholder={placeholder}
        className="w-full bg-input text-gray-200 rounded-lg px-3 py-2 text-sm border border-gray-700 focus:border-accent focus:outline-none"
      />
    </div>
  );

  if (loading) {
    return <div className="flex items-center justify-center h-[60vh]"><Loader2 className="w-7 h-7 animate-spin text-accent" /></div>;
  }

  return (
    <div className="flex gap-6 min-h-[60vh]">
      {/* tabs */}
      <div className="w-44 flex-shrink-0 space-y-1">
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => { setTab(t.key); setTestResult(null); }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
              tab === t.key ? 'bg-accent/10 text-accent font-medium' : 'text-gray-400 hover:text-gray-200 hover:bg-input'
            }`}
          >
            <t.icon className="w-4 h-4" />
            {t.label}
          </button>
        ))}
      </div>

      {/* content */}
      <div className="flex-1 bg-card rounded-xl border border-gray-800/50 p-6">
        {/* test result banner */}
        {testResult && (
          <div className={`flex items-center gap-2 mb-5 px-4 py-2.5 rounded-lg text-sm ${testResult.ok ? 'bg-success/10 text-success' : 'bg-error/10 text-error'}`}>
            {testResult.ok ? <CheckCircle className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
            {testResult.msg}
          </div>
        )}

        {/* Feishu */}
        {tab === 'feishu' && (
          <div className="space-y-5">
            <h3 className="text-base font-medium text-white">飞书配置</h3>
            <p className="text-xs text-gray-500">配置飞书应用凭据后可自动同步数据到飞书电子表格（可选功能）</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
              <Field label="App ID" k="feishu_app_id" placeholder="cli_xxxx" />
              <Field label="App Secret" k="feishu_app_secret" placeholder="xxxx" type="password" />
              <Field label="电子表格 Token" k="feishu_spreadsheet_token" placeholder="shtcnxxxx" />
              <Field label="Sheet ID" k="feishu_sheet_id" placeholder="0" />
            </div>
            <div className="flex gap-3">
              <Button onClick={handleSave} loading={saving}><Save className="w-4 h-4 mr-1.5" />保存</Button>
              <Button variant="secondary" onClick={testFeishu}>测试连接</Button>
            </div>
          </div>
        )}

        {/* AI */}
        {tab === 'ai' && (
          <div className="space-y-5">
            <h3 className="text-base font-medium text-white">AI 模型配置</h3>
            <p className="text-xs text-gray-500">配置 Ollama 地址，自动检测已安装模型并选择启用</p>

            {/* Ollama URL */}
            <div className="max-w-md">
              <Field label="Ollama 地址" k="ollama_url" placeholder="http://localhost:11434" />
            </div>

            {/* Detect button */}
            <div>
              <Button
                variant="secondary"
                onClick={async () => {
                  setDetecting(true);
                  setDetectError('');
                  setDetectedModels([]);
                  setTestResult(null);
                  try {
                    const res = await settingsApi.listModels();
                    if (res.ok) {
                      setDetectedModels(res.models || []);
                      if ((res.models || []).length === 0) {
                        setDetectError('Ollama 已连接，但未检测到任何模型。请先运行 ollama pull <模型名> 安装模型。');
                      }
                    } else {
                      setDetectError(res.error || '检测失败');
                    }
                  } catch (e: any) {
                    setDetectError(e.message || '检测失败，请确认 Ollama 已启动');
                  } finally {
                    setDetecting(false);
                  }
                }}
                loading={detecting}
              >
                <RefreshCw className={`w-4 h-4 mr-1.5 ${detecting ? 'animate-spin' : ''}`} />
                {detecting ? '检测中...' : '自动检测可用模型'}
              </Button>
            </div>

            {/* Detect error */}
            {detectError && (
              <div className="flex items-center gap-2 bg-error/10 text-error rounded-lg px-4 py-2.5 text-sm max-w-lg">
                <XCircle className="w-4 h-4 flex-shrink-0" />
                {detectError}
              </div>
            )}

            {/* Model list */}
            {detectedModels.length > 0 && (
              <div className="max-w-lg">
                <label className="block text-xs text-gray-400 mb-2">
                  已检测到 {detectedModels.length} 个模型 — 点击选择要使用的模型
                </label>
                <div className="space-y-2">
                  {detectedModels.map((m) => {
                    const isSelected = settings.ollama_model === m.name;
                    return (
                      <button
                        key={m.name}
                        onClick={() => {
                          update('ollama_model', m.name);
                          setTestResult(null);
                        }}
                        className={`w-full text-left rounded-xl border p-3.5 transition-all duration-200 ${
                          isSelected
                            ? 'border-[#2ECC8A] bg-[#2ECC8A]/5 ring-1 ring-[#2ECC8A]/30'
                            : 'border-gray-700 bg-input hover:border-accent hover:bg-accent/5'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                              isSelected ? 'bg-[#2ECC8A]/15' : 'bg-gray-700/50'
                            }`}>
                              {isSelected
                                ? <Check className="w-4 h-4 text-[#2ECC8A]" />
                                : <Cpu className="w-4 h-4 text-gray-400" />
                              }
                            </div>
                            <div>
                              <p className={`text-sm font-medium ${isSelected ? 'text-[#2ECC8A]' : 'text-gray-200'}`}>
                                {m.name}
                              </p>
                              <div className="flex items-center gap-2 mt-0.5">
                                {m.paramSize && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-accent/10 text-accent font-mono">
                                    {m.paramSize}
                                  </span>
                                )}
                                {m.family && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-700 text-gray-400">
                                    {m.family}
                                  </span>
                                )}
                                {m.quantization && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-700 text-gray-400 font-mono">
                                    {m.quantization}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-gray-400 font-mono">{m.size}</p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Current model display (when not detected) */}
            {detectedModels.length === 0 && settings.ollama_model && (
              <div className="max-w-md">
                <label className="block text-xs text-gray-400 mb-1">当前模型</label>
                <div className="bg-input rounded-lg px-3 py-2 text-sm text-gray-200 border border-gray-700 flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-accent" />
                  {settings.ollama_model}
                  <span className="text-xs text-gray-500 ml-auto">点击上方按钮检测更多模型</span>
                </div>
              </div>
            )}

            {/* Recommended */}
            <div className="bg-input rounded-lg p-4 max-w-md">
              <p className="text-xs text-gray-400 mb-2">推荐模型（需先通过 ollama pull 安装）：</p>
              <ul className="text-xs text-gray-500 space-y-1">
                <li><span className="text-accent">qwen3:8b</span> — 最新 Qwen3，中文能力强，约 5GB</li>
                <li><span className="text-accent">qwen2.5:7b</span> — 中文理解优秀，约 4GB</li>
                <li><span className="text-accent">qwen2.5:14b</span> — 更准确，约 8GB</li>
                <li><span className="text-accent">llama3.1:8b</span> — 英文更好，约 4.5GB</li>
              </ul>
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <Button onClick={handleSave} loading={saving}><Save className="w-4 h-4 mr-1.5" />保存配置</Button>
              <Button variant="secondary" onClick={testAI}>测试连接</Button>
            </div>
          </div>
        )}

        {/* Users */}
        {tab === 'users' && (
          <div className="space-y-5">
            <h3 className="text-base font-medium text-white">用户管理</h3>
            <p className="text-xs text-gray-500">当前为本地单用户模式</p>
            <div className="bg-input rounded-lg p-4 max-w-md">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center text-accent font-medium">管</div>
                <div>
                  <p className="text-sm text-white">管理员</p>
                  <p className="text-xs text-gray-500">角色：Admin</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Storage */}
        {tab === 'storage' && (
          <div className="space-y-5">
            <h3 className="text-base font-medium text-white">存储设置</h3>
            <div className="space-y-4 max-w-md">
              <Field label="备份路径" k="backup_path" placeholder="./storage/uploads" />
              <Field label="数据保留月数" k="retain_months" placeholder="12" type="number" />
            </div>
            <Button onClick={handleSave} loading={saving}><Save className="w-4 h-4 mr-1.5" />保存</Button>
          </div>
        )}

        {/* About */}
        {tab === 'about' && (
          <div className="space-y-4">
            <h3 className="text-base font-medium text-white">关于</h3>
            <div className="bg-input rounded-lg p-5 max-w-md space-y-2">
              <p className="text-sm text-white font-medium">成本报表填报助手 v1.0</p>
              <p className="text-xs text-gray-500">面向建筑行业成本管理人员的智能报表填报工具</p>
              <div className="pt-2 space-y-1 text-xs text-gray-400">
                <p>技术栈：React + Vite + Tailwind CSS + Express + SQLite</p>
                <p>AI引擎：Ollama（本地部署）</p>
                <p>数据存储：SQLite + 本地文件系统</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
