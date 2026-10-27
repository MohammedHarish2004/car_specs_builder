import React from 'react';
import { Sliders, ArrowRight } from 'lucide-react';

export default function ModelSpecMaster({ selectedVehicle, onNavigate }) {
  return (
    <div className="glass-panel rounded-2xl p-8 max-w-3xl mx-auto text-center space-y-4 animate-in fade-in">
      <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto">
        <Sliders size={28} />
      </div>
      <h3 className="text-lg font-bold text-white">Model Specification Master (Phase 4)</h3>
      <p className="text-xs text-slate-300 max-w-lg mx-auto leading-relaxed">
        {selectedVehicle 
          ? `Selected Variant: ${selectedVehicle.material_code} (${selectedVehicle.model_code} / ${selectedVehicle.model_year}). Auto-lookup dictionary rules and inline edit customer descriptions.`
          : 'Interactive specification editor with auto-matching dictionary lookup, categorized option types (Exterior, Interior, N/A), and inline editing.'}
      </p>
      <div className="pt-2">
        <button
          onClick={() => onNavigate('vehicles')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700"
        >
          Select from Vehicle Directory <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}
