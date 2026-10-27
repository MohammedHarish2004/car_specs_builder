import React from 'react';
import { FileSpreadsheet, ArrowRight } from 'lucide-react';

export default function ExcelImport({ onNavigate }) {
  return (
    <div className="glass-panel rounded-2xl p-8 max-w-3xl mx-auto text-center space-y-4 animate-in fade-in">
      <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto">
        <FileSpreadsheet size={28} />
      </div>
      <h3 className="text-lg font-bold text-white">Excel Import Module (Phase 2)</h3>
      <p className="text-xs text-slate-300 max-w-lg mx-auto leading-relaxed">
        Upload multi-sheet .xlsx/.xls files, preview worksheets, map columns (Material Code, Model Code, Model Year, Katashiki, SFX Code, Option Code, Option Value), validate rows, and track import history.
      </p>
      <div className="pt-2">
        <button
          onClick={() => onNavigate('vehicles')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700"
        >
          View Existing Vehicle Models <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}
