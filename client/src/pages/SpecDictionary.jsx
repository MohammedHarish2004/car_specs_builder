import React from 'react';
import { BookOpen } from 'lucide-react';

export default function SpecDictionary() {
  return (
    <div className="glass-panel rounded-2xl p-8 max-w-3xl mx-auto text-center space-y-4 animate-in fade-in">
      <div className="w-14 h-14 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center mx-auto">
        <BookOpen size={28} />
      </div>
      <h3 className="text-lg font-bold text-white">Specification Dictionary Engine (Phase 3)</h3>
      <p className="text-xs text-slate-300 max-w-lg mx-auto leading-relaxed">
        Manage 4-Field composite key rules (Model Code + Model Year + Option Code + Option Value). Ensures strict distinction between Option Values (e.g. EURO 3 vs EURO 4) and auto-populates customer descriptions.
      </p>
    </div>
  );
}
