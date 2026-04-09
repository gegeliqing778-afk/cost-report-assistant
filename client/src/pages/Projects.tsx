import { useState, useEffect } from 'react';
import { Plus, MapPin, Trash2, Pencil, Loader2, FolderOpen } from 'lucide-react';
import { projectsApi } from '../api';
import Button from '../components/Button';

const COLORS = ['#2ECC8A', '#4F7FFF', '#F5A623', '#FF5C5C', '#A855F7', '#06B6D4', '#EC4899'];

interface Project {
  id: number;
  name: string;
  location: string;
  color: string;
  created_at: string;
}

export default function Projects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const [saving, setSaving] = useState(false);

  const load = () => {
    setLoading(true);
    projectsApi.list().then(setProjects).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const resetForm = () => {
    setShowForm(false);
    setEditId(null);
    setName('');
    setLocation('');
    setColor(COLORS[0]);
  };

  const startEdit = (p: Project) => {
    setEditId(p.id);
    setName(p.name);
    setLocation(p.location || '');
    setColor(p.color || COLORS[0]);
    setShowForm(true);
  };

  const handleSubmit = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      if (editId) {
        await projectsApi.update(editId, { name, location, color });
      } else {
        await projectsApi.create({ name, location, color });
      }
      resetForm();
      load();
    } catch {} finally { setSaving(false); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('确认删除该项目？相关数据也将被删除。')) return;
    try { await projectsApi.remove(id); load(); } catch {}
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
      {/* header */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-400">共 {projects.length} 个项目</p>
        <Button onClick={() => { resetForm(); setShowForm(true); }}>
          <Plus className="w-4 h-4 mr-1.5" />新建项目
        </Button>
      </div>

      {/* new / edit form */}
      {showForm && (
        <div className="bg-card rounded-xl border border-gray-700/60 p-5 space-y-4">
          <h3 className="text-sm font-medium text-white">{editId ? '编辑项目' : '新建项目'}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-gray-400 mb-1">项目名称</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="输入项目名称"
                className="w-full bg-input text-gray-200 rounded-lg px-3 py-2 text-sm border border-gray-700 focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">项目位置</label>
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="省/市"
                className="w-full bg-input text-gray-200 rounded-lg px-3 py-2 text-sm border border-gray-700 focus:border-accent focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-2">标识颜色</label>
            <div className="flex gap-2">
              {COLORS.map(c => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-full transition-all ${color === c ? 'ring-2 ring-offset-2 ring-offset-card scale-110' : 'hover:scale-105'}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <div className="flex gap-3 pt-1">
            <Button onClick={handleSubmit} loading={saving}>{editId ? '保存' : '创建'}</Button>
            <Button variant="secondary" onClick={resetForm}>取消</Button>
          </div>
        </div>
      )}

      {/* project cards */}
      {projects.length === 0 ? (
        <div className="bg-card rounded-xl p-16 flex flex-col items-center text-gray-500">
          <FolderOpen className="w-10 h-10 mb-3 text-gray-600" />
          <p className="text-sm">暂无项目，点击上方按钮创建</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map(p => (
            <div key={p.id} className="bg-card rounded-xl border border-gray-800/50 p-4 hover:border-gray-700 transition-colors group">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: p.color }} />
                  <h3 className="text-sm font-medium text-white">{p.name}</h3>
                </div>
                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => startEdit(p)} className="p-1 rounded hover:bg-input text-gray-500 hover:text-accent">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => handleDelete(p.id)} className="p-1 rounded hover:bg-input text-gray-500 hover:text-error">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {p.location && (
                <div className="flex items-center gap-1.5 text-xs text-gray-500">
                  <MapPin className="w-3 h-3" />
                  {p.location}
                </div>
              )}
              <div className="mt-2 text-[10px] text-gray-600">
                创建于 {p.created_at?.split('T')[0] || '-'}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
