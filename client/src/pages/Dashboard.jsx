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

export default function Dashboard({ stats, recentImports, recentPdfs, onNavigate, onRefresh, isFullScreen = false }) {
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
      actionTab: 'color-images',
    },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Banner / Welcome */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950/40 border border-slate-800 p-7 shadow-xl">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold mb-3">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            Automotive Spec Intelligence Engine
          </div>
          <h2 className="text-2xl font-extrabold text-white tracking-tight sm:text-3xl">
            Car Specification Management System
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
            Import Excel technical data, auto-match descriptions via 4-field composite keys,
            manage persistent vehicle colour images with custom order, and generate customer specification PDFs.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              onClick={() => onNavigate('excel-import')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-lg shadow-emerald-900/30 active:scale-95"
            >
              <FileSpreadsheet size={15} />
              Import Technical Excel
            </button>
            <button
              onClick={() => onNavigate('pdf-generator')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-bold transition-all shadow-sm active:scale-95"
            >
              <FileText size={15} className="text-emerald-400" />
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

      {/* Two Column Layout: Recent Imports & Recent PDFs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Imports */}
        <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <FileSpreadsheet size={17} className="text-emerald-400" />
                <h3 className="text-sm font-bold text-white">Recent Technical Imports</h3>
              </div>
              <button
                onClick={() => onNavigate('import-history')}
                className="text-xs text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1"
              >
                View History <ChevronRight size={13} />
              </button>
            </div>

            <div className="mt-3 divide-y divide-slate-800/60">
              {recentImports && recentImports.length > 0 ? (
                recentImports.map((imp) => (
                  <div key={imp.id} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-slate-200 flex items-center gap-2">
                        {imp.filename}
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono">
                          {imp.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-3">
                        <span>{imp.imported_records} options imported</span>
                        <span>•</span>
                        <span className="flex items-center gap-1">
                          <Clock size={11} /> {new Date(imp.imported_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => onNavigate('vehicles')}
                      className="px-2.5 py-1 text-[11px] rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-medium"
                    >
                      View
                    </button>
                  </div>
                ))
              ) : (
                <div className="py-8 text-center text-xs text-slate-400">
                  No Excel files imported yet.
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800">
            <button
              onClick={() => onNavigate('excel-import')}
              className="w-full py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-300 font-semibold border border-slate-700 flex items-center justify-center gap-2 transition-colors"
            >
              <FileSpreadsheet size={14} className="text-emerald-400" />
              Upload New Technical File
            </button>
          </div>
        </div>

        {/* Recent Generated PDFs */}
        <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <FileText size={17} className="text-teal-400" />
                <h3 className="text-sm font-bold text-white">Generated Specification Sheets</h3>
              </div>
              <button
                onClick={() => onNavigate('pdf-generator')}
                className="text-xs text-teal-400 hover:text-teal-300 font-semibold flex items-center gap-1"
              >
                Create New <ChevronRight size={13} />
              </button>
            </div>

            <div className="mt-3 divide-y divide-slate-800/60">
              {recentPdfs && recentPdfs.length > 0 ? (
                recentPdfs.map((pdf) => (
                  <div key={pdf.id} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-slate-200">
                        {pdf.material_code} ({pdf.model_year})
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-3">
                        <span>{pdf.filename}</span>
                        <span>•</span>
                        <span>{pdf.included_images ? 'With Images' : 'Specs Only'}</span>
                      </div>
                    </div>
                    <a
                      href={`/uploads/pdfs/${pdf.filename}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1 text-[11px] rounded bg-teal-500/10 hover:bg-teal-500/20 text-teal-300 border border-teal-500/30 font-medium flex items-center gap-1"
                    >
                      <FileDown size={12} /> Download
                    </a>
                  </div>
                ))
              ) : (
                <div className="py-8 text-center text-xs text-slate-400">
                  No PDFs generated yet. Select a vehicle model to generate an official customer specification document.
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800">
            <button
              onClick={() => onNavigate('pdf-generator')}
              className="w-full py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs text-slate-300 font-semibold border border-slate-700 flex items-center justify-center gap-2 transition-colors"
            >
              <FileText size={14} className="text-teal-400" />
              Generate Customer Spec PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
