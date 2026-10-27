import React from 'react';
import {
  LayoutDashboard,
  FileSpreadsheet,
  Car,
  Sliders,
  BookOpen,
  Palette,
  FileText,
  History,
  Settings,
  ShieldCheck,
  ChevronRight,
  Database
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'excel-import', label: 'Excel Import', icon: FileSpreadsheet, badge: 'XLSX' },
  { id: 'vehicles', label: 'Vehicle Models', icon: Car },
  { id: 'spec-master', label: 'Model Specification Master', icon: Sliders },
  { id: 'dictionary', label: 'Specification Dictionary', icon: BookOpen, badge: 'Auto' },
  { id: 'color-images', label: 'Vehicle Colour Images', icon: Palette },
  { id: 'pdf-generator', label: 'PDF Generator', icon: FileText, badge: 'Print' },
  { id: 'import-history', label: 'Import History', icon: History },
  { id: 'settings', label: 'Settings & Backups', icon: Settings },
];

export default function Sidebar({ activeTab, onTabChange, stats }) {
  return (
    <aside className="w-64 bg-slate-950 border-r border-slate-800 flex flex-col h-screen select-none shrink-0 z-20">
      {/* Brand Header */}
      <div className="h-16 flex items-center px-5 border-b border-slate-800/80 gap-3 bg-slate-950/70 backdrop-blur">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20 text-white font-bold text-lg">
          A1
        </div>
        <div>
          <h1 className="text-sm font-bold tracking-tight text-white flex items-center gap-1.5">
            Arabia One
            <span className="text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded border border-emerald-500/20">
              SPEC
            </span>
          </h1>
          <p className="text-[11px] text-slate-400 font-medium">Enterprise Spec Engine</p>
        </div>
      </div>

      {/* Navigation List */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Core Workflows
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-semibold transition-all group ${
                isActive
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900 border border-transparent'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon
                  size={17}
                  className={`transition-colors ${
                    isActive ? 'text-emerald-400' : 'text-slate-400 group-hover:text-slate-200'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {item.badge && (
                  <span
                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded tracking-wide ${
                      isActive
                        ? 'bg-emerald-400/20 text-emerald-300'
                        : 'bg-slate-800 text-slate-400 group-hover:bg-slate-700'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
                {isActive && <ChevronRight size={14} className="text-emerald-400 animate-pulse" />}
              </div>
            </button>
          );
        })}
      </div>

      {/* Database & System Footprint */}
      <div className="p-3 border-t border-slate-800/80 bg-slate-950/40">
        <div className="bg-slate-900/80 rounded-lg p-2.5 border border-slate-800">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-300 mb-1.5">
            <span className="flex items-center gap-1.5 text-slate-400">
              <Database size={13} className="text-emerald-400" />
              SQLite3 Storage
            </span>
            <span className="w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-emerald-400/20 animate-pulse"></span>
          </div>
          <div className="text-[10px] text-slate-400 flex justify-between">
            <span>Vehicles: <strong className="text-slate-300">{stats?.totalVehicles ?? 0}</strong></span>
            <span>Dictionary: <strong className="text-slate-300">{stats?.totalDictionaryEntries ?? 0}</strong></span>
          </div>
        </div>
      </div>
    </aside>
  );
}
