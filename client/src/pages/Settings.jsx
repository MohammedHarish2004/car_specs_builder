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

export default function SettingsPage({ showToast, onRefreshAll, isFullScreen = false }) {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [backingUp, setBackingUp] = useState(false);
  const [optimizing, setOptimizing] = useState(false);

  const fetchStats = async () => {
    try {
      setLoading(true);
      const res = await api.getSystemStats();
      if (res.success) {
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
      window.location.href = '/api/backup/download';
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
    <div className={`space-y-6 animate-in fade-in duration-200 ${isFullScreen ? 'w-full' : 'max-w-5xl mx-auto'}`}>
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
            className="self-start sm:self-auto px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin text-emerald-400' : ''} />
            <span>Refresh Stats</span>
          </button>
        </div>

        {/* Database & Optimization Section */}
        <div className="mt-6 space-y-4">
          <div className="p-5 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0 mt-0.5">
                <Database size={22} />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-white">SQLite3 Database Engine</h4>
                  <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 text-[10px] font-semibold border border-emerald-500/20">
                    <CheckCircle2 size={11} /> WAL Mode Active
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Storage location: <code className="text-emerald-400 font-mono text-[11px] bg-slate-900 px-1.5 py-0.5 rounded">data/car_spec.sqlite</code>
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-400">
                  <span>Database Size: <strong className="text-white font-mono">{formatBytes(stats?.dbSize)}</strong></span>
                  <span>•</span>
                  <span>Foreign Keys: <strong className="text-emerald-400">Enabled</strong></span>
                </div>
              </div>
            </div>

            <button
              onClick={handleOptimize}
              disabled={optimizing}
              className="px-4 py-2.5 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center justify-center gap-2 transition-all shrink-0 shadow-sm active:scale-98 disabled:opacity-50"
              title="Runs VACUUM and PRAGMA optimize on SQLite database to compact disk storage"
            >
              <Zap size={14} className={optimizing ? 'animate-spin text-amber-400' : 'text-emerald-400'} />
              <span>{optimizing ? 'Compacting Database...' : 'Compact & Optimize Database'}</span>
            </button>
          </div>

          {/* Backup ZIP Export Card */}
          <div className="p-5 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20 shrink-0 mt-0.5">
                <FolderArchive size={22} />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-white">Full Application Backup (ZIP)</h4>
                <p className="text-xs text-slate-400">
                  Bundles the entire SQLite database file and all vehicle colour render images into a portable, compressed archive.
                </p>
                <div className="text-[11px] text-slate-500 pt-0.5">
                  Includes: <span className="text-slate-300">car_spec.sqlite + uploads/colors/</span>
                </div>
              </div>
            </div>

            <button
              onClick={handleBackup}
              disabled={backingUp}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-all shrink-0 shadow-lg shadow-blue-900/30 active:scale-98 disabled:opacity-50"
            >
              <Download size={14} className={backingUp ? 'animate-bounce' : ''} />
              <span>{backingUp ? 'Compiling Archive...' : 'Download Full Backup ZIP'}</span>
            </button>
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
