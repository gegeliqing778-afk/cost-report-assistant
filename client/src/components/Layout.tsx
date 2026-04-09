import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Upload, FileOutput, Clock, FolderOpen,
  BookOpen, Settings, Database
} from 'lucide-react';

const NAV_ITEMS = [
  { path: '/', label: '数据看板', icon: LayoutDashboard },
  { path: '/upload', label: '数据录入', icon: Upload },
  { path: '/output', label: '生成报表', icon: FileOutput },
  { path: '/history', label: '历史数据', icon: Clock },
  { path: '/projects', label: '项目管理', icon: FolderOpen },
  { path: '/synonyms', label: '同类词库', icon: BookOpen },
  { path: '/settings', label: '系统设置', icon: Settings },
];

const PAGE_TITLES: Record<string, string> = {
  '/': '数据看板',
  '/upload': '数据录入',
  '/output': '生成报表',
  '/history': '历史数据',
  '/projects': '项目管理',
  '/synonyms': '同类词库',
  '/settings': '系统设置',
};

interface LayoutProps {
  children: React.ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const location = useLocation();
  const title = PAGE_TITLES[location.pathname] || '成本报表助手';

  return (
    <div className="flex h-screen bg-page">
      {/* Sidebar */}
      <aside className="w-[216px] flex-shrink-0 bg-card border-r border-gray-800 flex flex-col">
        {/* Logo */}
        <div className="px-4 py-4 border-b border-gray-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-accent/20 flex items-center justify-center">
              <Database className="w-4.5 h-4.5 text-accent" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white leading-tight">成本报表</div>
              <div className="text-[10px] text-gray-500">填报助手 v1.0</div>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-3 px-2 space-y-0.5">
          {NAV_ITEMS.map(item => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-all duration-200 ${
                  isActive
                    ? 'bg-accent/10 text-accent font-medium'
                    : 'text-gray-400 hover:text-gray-200 hover:bg-input'
                }`
              }
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* User */}
        <div className="px-4 py-3 border-t border-gray-800">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-accent/20 flex items-center justify-center text-xs text-accent font-medium">
              管
            </div>
            <div>
              <div className="text-xs text-gray-300">管理员</div>
              <div className="text-[10px] text-gray-600">Admin</div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <header className="h-[52px] flex items-center justify-between px-5 border-b border-gray-800 bg-card flex-shrink-0">
          <h1 className="text-base font-semibold text-white">{title}</h1>
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <span className="w-2 h-2 rounded-full bg-success" />
            系统运行中
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-auto p-5">
          {children}
        </main>
      </div>
    </div>
  );
}
