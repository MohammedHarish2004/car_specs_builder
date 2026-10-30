import React from 'react';
import { RefreshCw, FileText, Maximize2, Minimize2, Menu, Sun, Moon } from 'lucide-react';

export default function Navbar({
  activeTitle,
  onRefresh,
  isRefreshing,
  onQuickAction,
  isFullScreen,
  onToggleFullScreen,
  onToggleMobileMenu,
  theme,
  onToggleTheme,
}) {
  return (
    <header className="h-16 bg-white dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800/80 px-4 sm:px-6 flex items-center justify-between backdrop-blur z-10 shrink-0">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        {/* Mobile Hamburger Menu Toggle */}
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="p-2 -ml-1 text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 md:hidden rounded-xl border border-slate-300 dark:border-slate-700 transition-colors shrink-0"
          title="Open Navigation Menu"
        >
          <Menu size={18} />
        </button>

        <div className="flex items-center gap-2 truncate">
          <h2 className="navbar-page-title text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
            {activeTitle}
          </h2>
          <span className="hidden md:inline text-slate-400 dark:text-slate-500 font-mono text-xs">/</span>
          <span className="hidden md:inline text-xs text-slate-600 dark:text-slate-400 font-medium">Arabia One Production</span>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Dark / White Mode Toggle */}
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to White (Light) Mode' : 'Switch to Dark Mode'}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 transition-all shadow-sm active:scale-95"
          >
            {theme === 'dark' ? (
              <>
                <Sun size={14} className="text-amber-500" />
                <span className="hidden sm:inline text-amber-700 dark:text-amber-300 font-semibold">Light</span>
              </>
            ) : (
              <>
                <Moon size={14} className="text-indigo-600 dark:text-indigo-400" />
                <span className="hidden sm:inline text-indigo-700 dark:text-indigo-300 font-semibold">Dark</span>
              </>
            )}
          </button>
        )}

        {/* Enlarge / Fullscreen Screen Button - visible only on md+ desktop */}
        {onToggleFullScreen && (
          <button
            onClick={onToggleFullScreen}
            title={isFullScreen ? 'Exit Full Screen (Show Sidebar)' : 'Enlarge Screen (Hide Sidebar)'}
            className={`hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border shadow-sm ${
              isFullScreen
                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-500/40 hover:bg-amber-100 dark:hover:bg-amber-500/25'
                : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700'
            }`}
          >
            {isFullScreen ? (
              <>
                <Minimize2 size={13} className="text-amber-600 dark:text-amber-400" />
                <span className="text-amber-900 dark:text-amber-300 font-bold">Exit Enlarge</span>
              </>
            ) : (
              <>
                <Maximize2 size={13} className="text-amber-600 dark:text-amber-400" />
                <span className="text-slate-900 dark:text-slate-100 font-bold">Enlarge Screen</span>
              </>
            )}
          </button>
        )}

        {/* Quick Refresh */}
        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          title="Refresh Data"
          className="p-2 text-slate-700 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white bg-white hover:bg-slate-100 dark:bg-slate-800/70 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700/60 rounded-xl transition-all shadow-sm"
        >
          <RefreshCw size={15} className={`${isRefreshing ? 'animate-spin text-emerald-600 dark:text-emerald-400' : ''}`} />
        </button>

        {/* Quick Action: PDF Generator */}
        <button
          onClick={() => onQuickAction('pdf-generator')}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 !text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-emerald-900/30"
          style={{ color: '#ffffff' }}
        >
          <FileText size={13} style={{ color: '#ffffff', stroke: '#ffffff' }} />
          <span className="hidden sm:inline" style={{ color: '#ffffff' }}>Generate PDF</span>
          <span className="sm:hidden" style={{ color: '#ffffff' }}>PDF</span>
        </button>

        {/* System Status Pill (Desktop only) */}
        <div className="hidden lg:flex items-center gap-2 pl-3 border-l border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 font-bold text-[11px]">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-ping"></span>
            <span>SQLite Connected</span>
          </div>
        </div>
      </div>
    </header>
  );
}
