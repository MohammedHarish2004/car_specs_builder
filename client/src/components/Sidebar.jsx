import React from 'react';
import {
  LayoutDashboard,
  FileSpreadsheet,
  Car,
  Sliders,
  BookOpen,
  Palette,
  FileText,
  Settings,
  ShieldCheck,
  ChevronRight,
  Database,
  Users,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Sidebar({
  activeTab,
  onTabChange,
  stats,
  mobileOpen = false,
  onCloseMobile,
}) {
  const { isAdmin, canEdit } = useAuth();

  const NAV_ITEMS = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    ...(canEdit ? [{ id: 'excel-import', label: 'Excel Import', icon: FileSpreadsheet, badge: 'XLSX' }] : []),
    { id: 'vehicles', label: 'Vehicle Models', icon: Car },
    { id: 'spec-master', label: 'Model Specification Master', icon: Sliders },
    { id: 'dictionary', label: 'Specification Dictionary', icon: BookOpen, badge: 'Auto' },
    ...(canEdit ? [{ id: 'color-images', label: 'Vehicle Colour Images', icon: Palette }] : []),
    { id: 'pdf-generator', label: 'PDF Generator', icon: FileText, badge: 'Print' },
    ...(isAdmin ? [{ id: 'users', label: 'User Management', icon: Users, badge: 'Admin' }] : []),
    ...(canEdit ? [{ id: 'settings', label: 'Settings & Backups', icon: Settings }] : []),
  ];
  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-40 md:hidden animate-in fade-in duration-200"
          onClick={onCloseMobile}
        />
      )}

      {/* Sidebar Container: Fixed slide-over drawer on mobile, static on desktop */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 flex flex-col h-full shadow-2xl transition-transform duration-300 select-none md:relative md:w-64 md:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 flex items-center justify-between px-5 border-b border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-950/70 backdrop-blur shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20 text-white font-bold text-lg shrink-0">
              A1
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-1.5">
                <span className="text-slate-900 dark:text-white font-extrabold brand-title-text">Arabia One</span>
                <span className="text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-1.5 py-0.5 rounded border border-emerald-500/20">
                  SPEC
                </span>
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Enterprise Spec Engine</p>
            </div>
          </div>

          {/* Close button on mobile */}
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 md:hidden transition-colors"
            title="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation List */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1 bg-white dark:bg-slate-950">
          <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Core Workflows
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onTabChange(item.id);
                  if (onCloseMobile) onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-semibold transition-all group ${
                  isActive
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30 shadow-sm'
                    : 'text-slate-700 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon
                    size={17}
                    className={`transition-colors ${
                      isActive
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500 group-hover:text-slate-950 dark:text-slate-400 dark:group-hover:text-slate-200'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {item.badge && (
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded tracking-wide ${
                        isActive
                          ? 'bg-emerald-100 dark:bg-emerald-400/20 text-emerald-800 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 group-hover:bg-slate-200 dark:group-hover:bg-slate-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                  {isActive && <ChevronRight size={14} className="text-emerald-600 dark:text-emerald-400 animate-pulse" />}
                </div>
              </button>
            );
          })}
        </div>

        {/* Database & System Footprint */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-950/40 shrink-0">
          <div className="bg-slate-50 dark:bg-slate-900/80 rounded-xl p-2.5 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 font-semibold">
                <Database size={13} className="text-emerald-600 dark:text-emerald-400" />
                SQLite3 Storage
              </span>
              <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 ring-2 ring-emerald-400/20 animate-pulse"></span>
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 flex justify-between">
              <span>Vehicles: <strong className="text-slate-800 dark:text-slate-300">{stats?.totalVehicles ?? 0}</strong></span>
              <span>Dictionary: <strong className="text-slate-800 dark:text-slate-300">{stats?.totalDictionaryEntries ?? 0}</strong></span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
