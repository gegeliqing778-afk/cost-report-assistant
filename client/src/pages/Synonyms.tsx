import { useState, useEffect } from 'react';
import { Plus, X, Search, Loader2, BookOpen, Tag } from 'lucide-react';
import { synonymsApi } from '../api';
import Button from '../components/Button';

interface SynonymGroup {
  id: number;
  standard_name: string;
  aliases: string[];
}

export default function Synonyms() {
  const [groups, setGroups] = useState<SynonymGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [stdName, setStdName] = useState('');
  const [aliases, setAliases] = useState<string[]>([]);
  const [newAlias, setNewAlias] = useState('');
  const [saving, setSaving] = useState(false);

  const load = () => {
    setLoading(true);
    synonymsApi.list().then(setGroups).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const filtered = groups.filter(g =>
    !search || g.standard_name.includes(search) || g.aliases.some(a => a.includes(search))
  );

  const resetForm = () => {
    setShowForm(false);
    setEditId(null);
    setStdName('');
    setAliases([]);
    setNewAlias('');
  };

  const startEdit = (g: SynonymGroup) => {
    setEditId(g.id);
    setStdName(g.standard_name);
    setAliases([...g.aliases]);
    setShowForm(true);
  };

  const addAlias = () => {
    const t = newAlias.trim();
    if (t && !aliases.includes(t)) {
      setAliases([...aliases, t]);
    }
    setNewAlias('');
  };

  const removeAlias = (idx: number) => {
    setAliases(aliases.filter((_, i) => i !== idx));
  };

  const handleSubmit = async () => {
    if (!stdName.trim()) return;
    setSaving(true);
    try {
      if (editId) {
        await synonymsApi.update(editId, { standard_name: stdName, aliases });
      } else {
        await synonymsApi.create({ standard_name: stdName, aliases });
      }
      resetForm();
      load();
    } catch {} finally { setSaving(false); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('确认删除该词组？')) return;
    try { await synonymsApi.remove(id); load(); } catch {}
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="w-7 h-7 animate-spin text-accent" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* search + add */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索标准名称或别名..."
            className="w-full bg-input text-gray-200 rounded-lg pl-9 pr-3 py-2 text-sm border border-gray-700 focus:border-accent focus:outline-none"
          />
        </div>
        <Button onClick={() => { resetForm(); setShowForm(true); }}>
          <Plus className="w-4 h-4 mr-1.5" />新增词组
        </Button>
      </div>

      {/* form */}
      {showForm && (
        <div className="bg-card rounded-xl border border-gray-700/60 p-5 space-y-4">
          <h3 className="text-sm font-medium text-white">{editId ? '编辑词组' : '新增词组'}</h3>
          <div>
            <label className="block text-xs text-gray-400 mb-1">标准名称</label>
            <input
              value={stdName}
              onChange={(e) => setStdName(e.target.value)}
              placeholder="如：业主批复产值"
              className="w-full max-w-sm bg-input text-gray-200 rounded-lg px-3 py-2 text-sm border border-gray-700 focus:border-accent focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-2">别名列表</label>
            <div className="flex flex-wrap gap-2 mb-2">
              {aliases.map((a, i) => (
                <span key={i} className="inline-flex items-center gap-1 bg-input rounded-full px-3 py-1 text-xs text-gray-300 border border-gray-700">
                  {a}
                  <button onClick={() => removeAlias(i)} className="text-gray-500 hover:text-error">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2 max-w-sm">
              <input
                value={newAlias}
                onChange={(e) => setNewAlias(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addAlias(); } }}
                placeholder="输入别名后回车"
                className="flex-1 bg-input text-gray-200 rounded-lg px-3 py-2 text-sm border border-gray-700 focus:border-accent focus:outline-none"
              />
              <Button variant="secondary" size="sm" onClick={addAlias}>添加</Button>
            </div>
          </div>
          <div className="flex gap-3 pt-1">
            <Button onClick={handleSubmit} loading={saving}>{editId ? '保存' : '创建'}</Button>
            <Button variant="secondary" onClick={resetForm}>取消</Button>
          </div>
        </div>
      )}

      {/* cards */}
      {filtered.length === 0 ? (
        <div className="bg-card rounded-xl p-16 flex flex-col items-center text-gray-500">
          <BookOpen className="w-10 h-10 mb-3 text-gray-600" />
          <p className="text-sm">{search ? '未找到匹配的词组' : '暂无同类词组'}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(g => (
            <div key={g.id} className="bg-card rounded-xl border border-gray-800/50 p-4 hover:border-gray-700 transition-colors group">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Tag className="w-4 h-4 text-accent" />
                  <h3 className="text-sm font-medium text-white">{g.standard_name}</h3>
                </div>
                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => startEdit(g)} className="text-xs text-gray-500 hover:text-accent px-1.5 py-0.5 rounded hover:bg-input">编辑</button>
                  <button onClick={() => handleDelete(g.id)} className="text-xs text-gray-500 hover:text-error px-1.5 py-0.5 rounded hover:bg-input">删除</button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {g.aliases.map((a, i) => (
                  <span key={i} className="px-2 py-0.5 bg-input rounded text-xs text-gray-400 border border-gray-700/50">{a}</span>
                ))}
                {g.aliases.length === 0 && <span className="text-xs text-gray-600">无别名</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
