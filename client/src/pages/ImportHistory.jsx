import React from 'react';
import { History } from 'lucide-react';

export default function ImportHistory({ recentImports }) {
  return (
    <div className="glass-panel rounded-2xl p-6 space-y-4 animate-in fade-in">
      <div className="flex items-center gap-2 pb-4 border-b border-slate-800">
        <History size={18} className="text-emerald-400" />
        <h3 className="text-base font-bold text-white">Excel Import Audit Log</h3>
      </div>
      <p className="text-xs text-slate-400">
        Detailed record of previous Excel technical imports, row counts, and status.
      </p>
      <div className="divide-y divide-slate-800">
        {recentImports && recentImports.length > 0 ? (
          recentImports.map((imp) => (
            <div key={imp.id} className="py-3 flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-white">{imp.filename}</span>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Imported on {new Date(imp.imported_at).toLocaleString()}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-300 font-mono">{imp.imported_records} records</span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-mono">
                  {imp.status}
                </span>
              </div>
            </div>
          ))
        ) : (
          <div className="py-6 text-center text-xs text-slate-500">No imports logged.</div>
        )}
      </div>
    </div>
  );
}
