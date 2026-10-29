import React from 'react';
import { RefreshCw, FileText, Maximize2, Minimize2, Menu } from 'lucide-react';

export default function Navbar({
  activeTitle,
  onRefresh,
  isRefreshing,
  onQuickAction,
  isFullScreen,
  onToggleFullScreen,
  onToggleMobileMenu,
}) {
  return (
    <header className="h-16 bg-slate-900/90 border-b border-slate-800/80 px-4 sm:px-6 flex items-center justify-between backdrop-blur z-10 shrink-0">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        {/* Mobile Hamburger Menu Toggle */}
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="p-2 -ml-1 text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 md:hidden rounded-xl border border-slate-700 transition-colors shrink-0"
          title="Open Navigation Menu"
        >
          <Menu size={18} />
        </button>

        <div className="flex items-center gap-2 truncate">
          <h2 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
            {activeTitle}
          </h2>
          <span className="hidden md:inline text-slate-500 font-mono text-xs">/</span>
          <span className="hidden md:inline text-xs text-slate-400 font-medium">Arabia One Production</span>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Enlarge / Fullscreen Screen Button - visible only on md+ desktop */}
        {onToggleFullScreen && (
          <button
            onClick={onToggleFullScreen}
            title={isFullScreen ? 'Exit Full Screen (Show Sidebar)' : 'Enlarge Screen (Hide Sidebar)'}
            className={`hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border shadow-sm ${
              isFullScreen
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border-slate-700'
            }`}
          >
            {isFullScreen ? (
              <>
                <Minimize2 size={13} className="text-amber-400" />
                <span>Exit Enlarge</span>
              </>
            ) : (
              <>
                <Maximize2 size={13} className="text-amber-400" />
                <span>Enlarge Screen</span>
              </>
            )}
          </button>
        )}

        {/* Quick Refresh */}
        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          title="Refresh Data"
          className="p-2 text-slate-400 hover:text-white bg-slate-800/70 hover:bg-slate-800 border border-slate-700/60 rounded-xl transition-all"
        >
          <RefreshCw size={15} className={`${isRefreshing ? 'animate-spin text-emerald-400' : ''}`} />
        </button>

        {/* Quick Action: PDF Generator */}
        <button
          onClick={() => onQuickAction('pdf-generator')}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl text-xs font-semibold transition-all shadow-md shadow-emerald-900/30"
        >
          <FileText size={13} />
          <span className="hidden sm:inline">Generate PDF</span>
          <span className="sm:hidden">PDF</span>
        </button>

        {/* System Status Pill (Desktop only) */}
        <div className="hidden lg:flex items-center gap-2 pl-3 border-l border-slate-800 text-xs">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-medium text-[11px]">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
            <span>SQLite Connected</span>
          </div>
        </div>
      </div>
    </header>
  );
}
