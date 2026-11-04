import React, { useState } from 'react';
import {
  RefreshCw,
  FileText,
  Maximize2,
  Minimize2,
  Menu,
  Sun,
  Moon,
  User,
  KeyRound,
  LogOut,
  ShieldCheck,
  ShieldAlert,
  Eye,
  Users,
  HardDrive
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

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
  onOpenChangePassword,
  onOpenAutoBackup,
}) {
  const { user, logout, isAdmin, isSales } = useAuth();
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const getRoleBadge = () => {
    if (!user) return null;
    if (user.role === 'admin') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
          <ShieldAlert size={10} />
          ADMIN
        </span>
      );
    }
    if (user.role === 'marketing') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
          <ShieldCheck size={10} />
          MARKETING
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/30">
        <Eye size={10} />
        SALES
      </span>
    );
  };

  return (
    <header className="h-20 bg-white dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800/80 px-4 sm:px-6 flex items-center justify-between backdrop-blur z-10 shrink-0">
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
          <span className="hidden md:inline text-xs text-slate-600 dark:text-slate-400 font-medium">Moto Spec Production</span>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Dark / White Mode Toggle */}
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to White (Light) Mode' : 'Switch to Dark Mode'}
            className="flex items-center gap-1.5 p-2 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 transition-all shadow-sm active:scale-95"
          >
            {theme === 'dark' ? (
              <>
                <Sun size={15} className="text-amber-500" />
                <span className="hidden sm:inline text-amber-700 dark:text-amber-300 font-semibold">Light</span>
              </>
            ) : (
              <>
                <Moon size={15} className="text-indigo-600 dark:text-indigo-400" />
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
            className={`hidden md:flex items-center gap-1.5 p-2 rounded-lg text-xs font-bold transition-all border shadow-sm ${isFullScreen
                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-500/40 hover:bg-amber-100 dark:hover:bg-amber-500/25'
                : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700'
              }`}
          >
            {isFullScreen ? (
              <>
                <Minimize2 size={15} className="text-amber-600 dark:text-amber-400" />
                <span className="text-amber-900 dark:text-amber-300 font-bold">Exit Enlarge</span>
              </>
            ) : (
              <>
                <Maximize2 size={15} className="text-amber-600 dark:text-amber-400" />
                <span className="text-slate-900 dark:text-slate-100 font-bold">Enlarge</span>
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
          className="flex items-center gap-1.5 p-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 !text-white rounded-lg text-xs font-bold transition-all shadow-md shadow-emerald-900/30"
          style={{ color: '#ffffff' }}
        >
          <FileText size={15} style={{ color: '#ffffff', stroke: '#ffffff' }} />
          <span className="hidden sm:inline" style={{ color: '#ffffff' }}>PDF</span>
        </button>

        {/* Quick Action: Auto Backup Modal (Hidden for Sales Team) */}
        {onOpenAutoBackup && !isSales && (
          <button
            type="button"
            onClick={onOpenAutoBackup}
            title="Auto Backup & Daily Sync Tracking"
            className="hidden md:flex items-center gap-1.5 p-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 !text-white rounded-lg text-xs font-bold transition-all shadow-md shadow-blue-900/30"
            style={{ color: '#ffffff' }}
          >
            <HardDrive size={13} style={{ color: '#ffffff', stroke: '#ffffff' }} />
            <span className="hidden sm:inline" style={{ color: '#ffffff' }}>Auto Backup</span>
          </button>
        )}

        {/* User Account & Role Dropdown */}
        {user && (
          <div className="relative pl-2 sm:pl-3 border-l border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setUserMenuOpen((prev) => !prev)}
              className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 transition-all text-left"
              title="User Account Menu"
            >
              <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-emerald-600 to-teal-500 font-bold text-xs flex items-center justify-center uppercase shadow-sm" style={{ color: 'white' }}>
                {user.username.charAt(0)}
              </div>
              <div className="hidden lg:flex flex-col text-left">
                <span className="text-xs font-bold text-slate dark:text-white leading-tight">
                  @{user.username}
                </span>
                <div className="mt-0.5">{getRoleBadge()}</div>
              </div>
            </button>

            {/* Dropdown Menu */}
            {userMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setUserMenuOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-56 z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl py-2 z-40 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800/80">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      @{user.username}
                    </p>
                    <div className="mt-1">{getRoleBadge()}</div>
                  </div>

                  <div className="py-1">
                    {/* Change Password */}
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        if (onOpenChangePassword) onOpenChangePassword();
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <KeyRound size={15} className="text-slate-400" />
                      <span>Change Password</span>
                    </button>

                    {/* Manage Users (Admin only) */}
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          onQuickAction('users');
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Users size={15} className="text-amber-500" />
                        <span>Manage Users</span>
                      </button>
                    )}
                  </div>

                  <div className="pt-1 border-t border-slate-100 dark:border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        logout();
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                    >
                      <LogOut size={15} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
