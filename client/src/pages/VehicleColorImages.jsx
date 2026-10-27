import React from 'react';
import { Palette } from 'lucide-react';

export default function VehicleColorImages({ selectedVehicle }) {
  return (
    <div className="glass-panel rounded-2xl p-8 max-w-3xl mx-auto text-center space-y-4 animate-in fade-in">
      <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto">
        <Palette size={28} />
      </div>
      <h3 className="text-lg font-bold text-white">Vehicle Colour Image Manager (Phase 5 & 6)</h3>
      <p className="text-xs text-slate-300 max-w-lg mx-auto leading-relaxed">
        {selectedVehicle 
          ? `Selected Variant: ${selectedVehicle.material_code}. Manage paint renders, persistent drag-and-drop order, and image validation.`
          : 'Upload paint renders, manage persistent display order in SQLite, and preview colour options for PDF generation.'}
      </p>
    </div>
  );
}
