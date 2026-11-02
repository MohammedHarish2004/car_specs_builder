import React from 'react';
import {
  Car,
  FileSpreadsheet,
  BookOpen,
  Palette,
  FileText,
  Clock,
  ArrowUpRight,
  TrendingUp,
  CheckCircle2,
  FileDown,
  Layers,
  ChevronRight
} from 'lucide-react';

import { useAuth } from '../context/AuthContext';

export default function Dashboard({ stats, recentImports, recentPdfs, onNavigate, onRefresh, isFullScreen = false }) {
  const { canEdit } = useAuth();

  const statCards = [
    {
      title: 'Vehicle Models',
      value: stats?.totalVehicles ?? 0,
      subtext: 'Imported technical variants',
      icon: Car,
      color: 'from-blue-500/20 to-indigo-500/10 text-blue-400 border-blue-500/30',
      actionTab: 'vehicles',
    },
    {
      title: 'Specification Records',
      value: stats?.totalSpecifications ?? 0,
      subtext: 'Active model options',
      icon: Layers,
      color: 'from-emerald-500/20 to-teal-500/10 text-emerald-400 border-emerald-500/30',
      actionTab: 'spec-master',
    },
    {
      title: 'Dictionary Mappings',
      value: stats?.totalDictionaryEntries ?? 0,
      subtext: '4-Field composite rules',
      icon: BookOpen,
      color: 'from-purple-500/20 to-pink-500/10 text-purple-400 border-purple-500/30',
      actionTab: 'dictionary',
    },
    {
      title: 'Colour Variants',
      value: stats?.totalColorImages ?? 0,
      subtext: 'Ordered paint renders',
      icon: Palette,
      color: 'from-amber-500/20 to-orange-500/10 text-amber-400 border-amber-500/30',
      actionTab: canEdit ? 'color-images' : 'vehicles',
    },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Banner / Welcome */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-50 via-slate-50 to-teal-50 dark:from-slate-900 dark:via-slate-800 dark:to-emerald-950/40 border border-emerald-200/80 dark:border-slate-800 p-7 shadow-lg dark:shadow-xl">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-semibold mb-3">
            <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse"></span>
            Automotive Spec Intelligence Engine
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight sm:text-3xl">
            Car Specification Management System
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Import Excel technical data, auto-match descriptions via 4-field composite keys,
            manage persistent vehicle colour images with custom order, and generate customer specification PDFs.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {canEdit && (
              <button
                onClick={() => onNavigate('excel-import')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-bold transition-all shadow-md shadow-emerald-900/30 active:scale-95"
                style={{ color: '#ffffff' }}
              >
                <FileSpreadsheet size={15} style={{ color: '#ffffff' }} />
                <span style={{ color: '#ffffff' }}>Import Technical Excel</span>
              </button>
            )}
            <button
              onClick={() => onNavigate('pdf-generator')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 text-xs font-bold transition-all shadow-sm active:scale-95"
            >
              <FileText size={15} className="text-emerald-600 dark:text-emerald-400" />
              Launch PDF Generator
            </button>
          </div>
        </div>

        {/* Aesthetic background glow */}
        <div className="absolute right-0 top-0 bottom-0 w-96 bg-gradient-to-l from-emerald-500/10 to-transparent pointer-events-none"></div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <div
              key={idx}
              onClick={() => onNavigate(card.actionTab)}
              className="glass-card glass-card-hover rounded-xl p-5 cursor-pointer relative group flex flex-col justify-between"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">{card.title}</span>
                <div className={`p-2 rounded-lg bg-gradient-to-br ${card.color} border`}>
                  <Icon size={18} />
                </div>
              </div>
              <div className="mt-4">
                <div className="text-3xl font-extrabold text-white tracking-tight">{card.value}</div>
                <div className="text-[11px] text-slate-400 mt-1 flex items-center justify-between">
                  <span>{card.subtext}</span>
                  <ArrowUpRight size={14} className="text-slate-400 group-hover:text-emerald-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Two Column Layout: Excel Importer & Spec Sheet Generator */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Quick Launch Card: Excel Importer for Admin/Marketing, Vehicle Models Catalog for Sales */}
        {canEdit ? (
          <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet size={17} className="text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">Technical Excel Importer</h3>
                </div>
                <button
                  onClick={() => onNavigate('excel-import')}
                  className="text-xs text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1"
                >
                  Import Matrix <ChevronRight size={13} />
                </button>
              </div>

              <div className="mt-4 space-y-3">
                <p className="text-xs text-slate-300 leading-relaxed">
                  Upload and process multi-variant Toyota specification spreadsheets. All options are automatically reconciled via composite matching keys.
                </p>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-300">
                  <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1">
                    <div className="font-semibold text-emerald-300">Matrix Auto-Detection</div>
                    <div className="text-[10px] text-slate-400">IMV3 horizontal variant mapping</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1">
                    <div className="font-semibold text-emerald-300">Uppercase Description</div>
                    <div className="text-[10px] text-slate-400">Standardized customer labels</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800 mt-4">
              <button
                onClick={() => onNavigate('excel-import')}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs transition-all shadow-lg shadow-emerald-900/30 flex items-center justify-center gap-2"
              >
                <FileSpreadsheet size={14} />
                Upload Technical Excel File
              </button>
            </div>
          </div>
        ) : (
          <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <Car size={17} className="text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">Vehicle Models & Specs</h3>
                </div>
                <button
                  onClick={() => onNavigate('vehicles')}
                  className="text-xs text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1"
                >
                  View Models <ChevronRight size={13} />
                </button>
              </div>

              <div className="mt-4 space-y-3">
                <p className="text-xs text-slate-300 leading-relaxed">
                  Browse complete Toyota vehicle catalog, compare trim variations side-by-side, and inspect full customer specification packages.
                </p>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-300">
                  <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1">
                    <div className="font-semibold text-emerald-300">Trim Comparison</div>
                    <div className="text-[10px] text-slate-400">Side-by-side matrix diffs</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1">
                    <div className="font-semibold text-emerald-300">Model Specifications</div>
                    <div className="text-[10px] text-slate-400">Verified option codes</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800 mt-4">
              <button
                onClick={() => onNavigate('vehicles')}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs transition-all shadow-lg shadow-emerald-900/30 flex items-center justify-center gap-2"
              >
                <Car size={14} />
                Explore Vehicle Catalog
              </button>
            </div>
          </div>
        )}

        {/* Automotive Spec Sheet Generator Quick Launch */}
        <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <FileText size={17} className="text-teal-400" />
                <h3 className="text-sm font-bold text-white">Automotive Spec Sheet Generator</h3>
              </div>
              <button
                onClick={() => onNavigate('pdf-generator')}
                className="text-xs text-teal-400 hover:text-teal-300 font-semibold flex items-center gap-1"
              >
                Open Generator <ChevronRight size={13} />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <p className="text-xs text-slate-300 leading-relaxed">
                Generate high-resolution customer specification sheets on-demand matching Arabia One dealer standards. Documents are created on-the-fly whenever needed.
              </p>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-300">
                <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1">
                  <div className="font-semibold text-teal-300">3 or 6 Images / Row</div>
                  <div className="text-[10px] text-slate-400">Customizable photo grid layout</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1">
                  <div className="font-semibold text-teal-300">A4 Portrait Standard</div>
                  <div className="text-[10px] text-slate-400">Automotive print-ready margins</div>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800 mt-4">
            <button
              onClick={() => onNavigate('pdf-generator')}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white font-bold text-xs transition-all shadow-lg shadow-teal-900/30 flex items-center justify-center gap-2"
            >
              <FileText size={14} />
              Generate Customer Spec PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
