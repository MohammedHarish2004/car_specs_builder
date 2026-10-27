import React from 'react';
import { FileText } from 'lucide-react';

export default function PdfGenerator({ isFullScreen = false }) {
  return (
    <div className="space-y-4 animate-in fade-in max-w-4xl mx-auto">

      <div className="glass-panel rounded-2xl p-8 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-teal-500/10 border border-teal-500/20 text-teal-400 flex items-center justify-center mx-auto">
          <FileText size={28} />
        </div>
        <h3 className="text-lg font-bold text-white">Automotive PDF Generator (Phase 6)</h3>
        <p className="text-xs text-slate-300 max-w-lg mx-auto leading-relaxed">
          Puppeteer-backed specification sheet generation with selected colour renders in saved order, categorized specifications (Exterior, Interior, Safety, Audio, Technical), aspect-ratio preservation, and adaptive layouts.
        </p>
      </div>
    </div>
  );
}
