import React, { useState, useEffect } from 'react';
import {
  Settings as SettingsIcon,
  Database,
  HardDrive,
  RefreshCw,
  Download,
  CheckCircle2,
  Cpu,
  Car,
  Sliders,
  BookOpen,
  Image,
  FolderArchive,
  Sparkles,
  Zap
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function SettingsPage({ showToast, onRefreshAll, isFullScreen = false, onOpenAutoBackup }) {
  const { isAdmin } = useAuth();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [backingUp, setBackingUp] = useState(false);
  const [optimizing, setOptimizing] = useState(false);

  const fetchStats = async () => {
    try {
      setLoading(true);
      const res = await api.getSystemStats();
      if (res.success && res.stats) {
        setStats(res.stats);
      }
    } catch (err) {
      console.error('Failed to load system stats:', err);
      if (showToast) {
        showToast({ type: 'error', title: 'Stats Error', message: err.message });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const handleBackup = async () => {
    try {
      setBackingUp(true);
      const token = localStorage.getItem('motospec_token') || localStorage.getItem('motospec_one_token');
      const downloadUrl = token ? `/api/backup/download?token=${encodeURIComponent(token)}` : '/api/backup/download';
      window.location.href = downloadUrl;
      if (showToast) {
        showToast({
          type: 'success',
          title: 'Archive Export Started',
          message: 'Downloading full SQLite database & vehicle colour images archive.',
        });
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Backup Failed', message: err.message });
      }
    } finally {
      setTimeout(() => setBackingUp(false), 2500);
    }
  };

  const handleOptimize = async () => {
    try {
      setOptimizing(true);
      const res = await api.optimizeDatabase();
      if (res.success) {
        await fetchStats();
        if (onRefreshAll) onRefreshAll();
        if (showToast) {
          const savedKb = (res.reclaimedBytes / 1024).toFixed(1);
          showToast({
            type: 'success',
            title: 'Database Optimized',
            message: `SQLite storage compacted. Reclaimed ${savedKb} KB.`,
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Optimization Failed', message: err.message });
      }
    } finally {
      setOptimizing(false);
    }
  };

  const formatBytes = (bytes) => {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 w-full">
      {/* Header Panel */}
      <div className="glass-panel rounded-2xl p-6 shadow-xl border border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <span className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <SettingsIcon size={22} />
            </span>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">System Settings & Data Engine</h2>
              <p className="text-xs text-slate-400">
                Manage persistent storage, compact SQLite database, and export backups.
              </p>
            </div>
          </div>

          <button
            onClick={fetchStats}
            disabled={loading}
            className="self-start sm:self-auto px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 shadow-sm"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'} />
            <span>Refresh Stats</span>
          </button>
        </div>

        {/* Database & Optimization Section */}
        <div className="mt-6 space-y-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0 mt-0.5">
                <Database size={22} />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">SQLite3 Database Engine</h4>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Database File: <code className="text-emerald-800 dark:text-emerald-400 font-mono text-[11px] bg-slate-100 dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800 break-all">{stats?.dbPath || 'car_spec.sqlite'}</code>
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-600 dark:text-slate-400">
                  <span>Database Size: <strong className="text-slate-900 dark:text-slate-100 font-mono font-extrabold">{formatBytes(stats?.dbSize)}</strong></span>
                </div>
              </div>
            </div>

            <button
              onClick={handleOptimize}
              disabled={optimizing}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-bold flex items-center justify-center gap-2 transition-all shrink-0 shadow-md shadow-emerald-900/20 active:scale-98 disabled:opacity-50"
              style={{ color: '#ffffff' }}
              title="Runs VACUUM and PRAGMA optimize on SQLite database to compact disk storage"
            >
              <Zap size={14} className={optimizing ? 'animate-spin text-amber-300' : ''} style={{ color: '#ffffff', stroke: '#ffffff' }} />
              <span style={{ color: '#ffffff' }}>{optimizing ? 'Compacting Database...' : 'Compact & Optimize Database'}</span>
            </button>
          </div>

          {/* Backup ZIP Export Card */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 shrink-0 mt-0.5">
                <FolderArchive size={22} />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">Full Application Backup (ZIP)</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Bundles the entire SQLite database file and all vehicle colour render images into a portable, compressed archive.
                </p>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5 space-y-0.5">
                  <div>Includes: <span className="text-slate-800 dark:text-slate-300 font-medium">SQLite Database + Vehicle Renders</span></div>
                  {stats?.uploadsDir && (
                    <div className="text-[10px] text-slate-500 font-mono">
                      Uploads Directory: <code className="text-blue-600 dark:text-blue-400 break-all">{stats.uploadsDir}</code>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <button
              onClick={handleBackup}
              disabled={backingUp}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 !text-white text-xs font-bold flex items-center justify-center gap-2 transition-all shrink-0 shadow-lg shadow-blue-900/30 active:scale-98 disabled:opacity-50"
              style={{ color: '#ffffff' }}
            >
              <Download size={14} className={backingUp ? 'animate-bounce' : ''} style={{ color: '#ffffff', stroke: '#ffffff' }} />
              <span style={{ color: '#ffffff' }}>{backingUp ? 'Compiling Archive...' : 'Download Full Backup ZIP'}</span>
            </button>
          </div>

          {/* Auto Backup & Daily Sync Tracking Card */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 shrink-0 mt-0.5">
                <SettingsIcon size={22} />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">Auto Backup & Daily Sync Tracking</h4>
                  <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-100/80 dark:bg-blue-500/10 text-blue-800 dark:text-blue-300 text-[10px] font-bold border border-blue-300 dark:border-blue-500/30">
                    Runs Daily at 12:00 AM
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Select a backup destination folder. The root SQLite database and all vehicle images in <code>uploads/</code> are synchronized automatically every night with daily change tracking.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenAutoBackup}
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 !text-white text-xs font-bold flex items-center justify-center gap-2 transition-all shrink-0 shadow-lg shadow-blue-900/30 active:scale-98"
              style={{ color: '#ffffff' }}
            >
              <HardDrive size={14} style={{ color: '#ffffff', stroke: '#ffffff' }} />
              <span style={{ color: '#ffffff' }}>Manage Auto Backup</span>
            </button>
          </div>

          {/* Active Storage Directory & Uploads (Permanent & Locked on Installation) */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0">
                  <HardDrive size={22} />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">Active Storage Directory</h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Storage location is configured during installation and permanently locked.
                  </p>
                </div>
              </div>
              <span className="self-start sm:self-auto px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 flex items-center gap-1.5 shrink-0 shadow-sm">
                🔒 Permanent (Locked)
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                  SQLite Database File
                </span>
                <code className="text-xs font-mono text-emerald-600 dark:text-emerald-400 break-all select-all font-semibold">
                  {stats?.dbPath || 'car_spec.sqlite'}
                </code>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                  Uploads Directory
                </span>
                <code className="text-xs font-mono text-blue-600 dark:text-blue-400 break-all select-all font-semibold">
                  {stats?.uploadsDir || 'uploads'}
                </code>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Live Data Breakdown & Storage Footprint */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="glass-panel rounded-xl p-4 border border-slate-800 space-y-1">
          <div className="flex items-center gap-2 text-slate-400 text-xs font-semibold">
            <Car size={15} className="text-blue-400" />
            <span>Vehicle Models</span>
          </div>
          <div className="text-2xl font-extrabold text-white font-mono">
            {stats?.vehicleCount ?? 0}
          </div>
          <div className="text-[10px] text-slate-500">Unique Katashiki codes</div>
        </div>

        <div className="glass-panel rounded-xl p-4 border border-slate-800 space-y-1">
          <div className="flex items-center gap-2 text-slate-400 text-xs font-semibold">
            <Sliders size={15} className="text-emerald-400" />
            <span>Specifications</span>
          </div>
          <div className="text-2xl font-extrabold text-white font-mono">
            {stats?.specCount ?? 0}
          </div>
          <div className="text-[10px] text-slate-500">Active model options</div>
        </div>

        <div className="glass-panel rounded-xl p-4 border border-slate-800 space-y-1">
          <div className="flex items-center gap-2 text-slate-400 text-xs font-semibold">
            <BookOpen size={15} className="text-purple-400" />
            <span>Dictionary Rules</span>
          </div>
          <div className="text-2xl font-extrabold text-white font-mono">
            {stats?.dictCount ?? 0}
          </div>
          <div className="text-[10px] text-slate-500">Auto-match mappings</div>
        </div>

        <div className="glass-panel rounded-xl p-4 border border-slate-800 space-y-1">
          <div className="flex items-center gap-2 text-slate-400 text-xs font-semibold">
            <Image size={15} className="text-amber-400" />
            <span>Renders & Images</span>
          </div>
          <div className="text-2xl font-extrabold text-white font-mono">
            {stats?.imageCount ?? 0}
          </div>
          <div className="text-[10px] text-slate-500">
            {formatBytes(stats?.uploadsSize)} on disk
          </div>
        </div>
      </div>

    </div>
  );
}
