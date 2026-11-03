import React, { useState, useEffect } from 'react';
import {
  Settings as SettingsIcon,
  Folder,
  Play,
  CheckCircle2,
  Clock,
  FileText,
  Trash2,
  RefreshCw,
  X,
  Check,
  AlertCircle,
  HardDrive
} from 'lucide-react';
import { api } from '../api/client';
import { subscribeToEntity } from '../api/socket';

export default function AutoBackupModal({ isOpen, onClose, showToast }) {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [config, setConfig] = useState(null);
  const [latestRun, setLatestRun] = useState(null);
  const [isDbSynced, setIsDbSynced] = useState(false);
  const [historyLogs, setHistoryLogs] = useState([]);
  const [showFolderInputModal, setShowFolderInputModal] = useState(false);
  const [manualFolderInput, setManualFolderInput] = useState('');
  const [savingFolder, setSavingFolder] = useState(false);

  const fetchBackupStatus = async () => {
    try {
      setLoading(true);
      const res = await api.getAutoBackupStatus();
      if (res.success) {
        setConfig(res.config);
        setLatestRun(res.latestRun);
        setIsDbSynced(res.isDbSyncedInBackup);
        setHistoryLogs((res.historyLogs || []).slice(0, 10));
        if (res.config?.backupDir) {
          setManualFolderInput(res.config.backupDir);
        }
      }
    } catch (err) {
      console.error('Failed to load auto backup status:', err);
      if (showToast) {
        showToast({ type: 'error', title: 'Backup Error', message: err.message });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchBackupStatus();

      // Subscribe to real-time backup sync events
      const unsubscribe = subscribeToEntity('backup', (payload) => {
        if (payload.action === 'sync_completed' || payload.action === 'config_update') {
          fetchBackupStatus();
        }
      });

      return () => {
        unsubscribe();
      };
    }
  }, [isOpen]);

  // Format date helper: "Nov 3, 2026, 03:13 PM"
  const formatDateTime = (dateString) => {
    if (!dateString) return 'Never';
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return dateString;

    const datePart = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    const timePart = d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return `${datePart}, ${timePart}`;
  };

  // Change backup directory
  const handleChangeFolder = async () => {
    // If in Electron app, use native folder dialog
    if (window.electronAPI && typeof window.electronAPI.invoke === 'function') {
      try {
        const res = await window.electronAPI.invoke('select-auto-backup-folder');
        if (res && res.path) {
          await saveNewFolder(res.path);
        }
      } catch (err) {
        console.error('Electron folder selection error:', err);
        setShowFolderInputModal(true);
      }
    } else {
      // In web browser, show modal input prompt
      setShowFolderInputModal(true);
    }
  };

  const saveNewFolder = async (folderPath) => {
    if (!folderPath || !folderPath.trim()) return;
    try {
      setSavingFolder(true);
      const res = await api.setAutoBackupFolder(folderPath.trim());
      if (res.success) {
        setConfig(res.config);
        setShowFolderInputModal(false);
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Backup Folder Saved',
            message: `Auto backup directory set to ${folderPath.trim()}`,
          });
        }
        await fetchBackupStatus();
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Folder Error', message: err.message });
      }
    } finally {
      setSavingFolder(false);
    }
  };

  // Trigger manual "Sync & Backup Now"
  const handleSyncNow = async () => {
    if (!config?.backupDir) {
      if (showToast) {
        showToast({
          type: 'warning',
          title: 'Select Folder',
          message: 'Please select a backup directory before running sync.',
        });
      }
      return;
    }

    try {
      setSyncing(true);
      const res = await api.syncAutoBackupNow();
      if (res.success) {
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Auto backup executed successfully',
            message: `Synced ${res.result?.dbName || 'database'} and uploads folder. (+${res.result?.backedUp ?? 0} backed up)`,
          });
        }
        await fetchBackupStatus();
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Backup Failed', message: err.message });
      }
    } finally {
      setSyncing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
      {/* Modal Dialog Card */}
      <div className="relative w-full max-w-4xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header Section */}
        <div className="p-5 sm:p-6 pb-4 border-b border-slate-100 dark:border-slate-800/80 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-100 dark:border-blue-500/20 shrink-0 shadow-sm">
              <SettingsIcon size={22} />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                Auto Backup Status & Daily Tracking
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                Daily sync runs every night at 12:00 AM. Track backed up and deleted files day by day.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            title="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* Backup Directory Bar */}
          <div className="rounded-2xl p-4 sm:p-5 bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                BACKUP DIRECTORY
              </span>
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0 shadow-xs">
                  <Folder size={16} />
                </div>
                <code className="text-xs sm:text-sm font-bold font-mono text-slate-800 dark:text-slate-200 truncate select-all">
                  {config?.backupDir || 'Select a destination folder to activate automatic backups'}
                </code>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleChangeFolder}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 transition shadow-sm"
              >
                Change Folder
              </button>

              <button
                type="button"
                onClick={handleSyncNow}
                disabled={syncing || !config?.backupDir}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 transition shadow-md shadow-blue-600/25 active:scale-95 disabled:opacity-50"
                style={{ color: '#ffffff' }}
              >
                {syncing ? (
                  <RefreshCw size={14} className="animate-spin text-white" />
                ) : (
                  <Play size={13} fill="currentColor" className="text-white" />
                )}
                <span>{syncing ? 'Backing up...' : 'Sync & Backup Now'}</span>
              </button>
            </div>
          </div>

          {/* 4 Summary Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* 1. Database Card */}
            <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/60 flex flex-col justify-between">
              <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-400 text-xs font-bold">
                <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400" />
                <span>Database ('.sqlite')</span>
              </div>
              <div className="mt-3">
                <div className="text-xl font-extrabold text-emerald-900 dark:text-emerald-200">
                  {isDbSynced || latestRun?.dbSynced ? 'Synced' : 'Pending'}
                </div>
                <div className="text-[11px] font-mono font-medium text-emerald-700 dark:text-emerald-400/90 truncate mt-0.5">
                  {config?.dbName || 'car_spec.sqlite'}
                </div>
              </div>
            </div>

            {/* 2. Latest Run Card */}
            <div className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-800/60 flex flex-col justify-between">
              <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-400 text-xs font-bold">
                <Clock size={15} className="text-blue-600 dark:text-blue-400" />
                <span>Latest Run</span>
              </div>
              <div className="mt-3">
                <div className="text-sm font-extrabold text-blue-950 dark:text-blue-100 truncate">
                  {formatDateTime(latestRun?.runAt)}
                </div>
                <div className="text-[11px] font-bold text-blue-700 dark:text-blue-400 mt-0.5 uppercase tracking-wide">
                  {latestRun?.status || 'READY'}
                </div>
              </div>
            </div>

            {/* 3. Backed Up Card */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-xs font-bold">
                <FileText size={15} className="text-slate-500" />
                <span>Backed Up</span>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-black text-slate-900 dark:text-white font-mono">
                  +{latestRun?.backedUp ?? 0}
                </div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                  {latestRun?.skipped ?? 0} already saved
                </div>
              </div>
            </div>

            {/* 4. Deleted from Backup Card */}
            <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/60 flex flex-col justify-between">
              <div className="flex items-center gap-1.5 text-amber-800 dark:text-amber-400 text-xs font-bold">
                <Trash2 size={15} className="text-amber-600 dark:text-amber-400" />
                <span>Deleted from Backup</span>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-black text-amber-900 dark:text-amber-200 font-mono">
                  -{latestRun?.deleted ?? 0}
                </div>
                <div className="text-[11px] font-medium text-amber-800/80 dark:text-amber-400/80 mt-0.5">
                  Unwanted docs removed
                </div>
              </div>
            </div>
          </div>

          {/* Daily History Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                DAILY HISTORY LOGS (LAST 10 DAYS)
              </h3>
              <button
                type="button"
                onClick={fetchBackupStatus}
                disabled={loading}
                className="text-xs font-bold text-blue-600 hover:text-blue-500 dark:text-blue-400 flex items-center gap-1 transition"
              >
                <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>
            </div>

            {/* Logs Table */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-3 px-4">DATE & TIME</th>
                      <th className="py-3 px-3">STATUS</th>
                      <th className="py-3 px-3">DB SYNCED</th>
                      <th className="py-3 px-3">BACKED UP</th>
                      <th className="py-3 px-3">SKIPPED</th>
                      <th className="py-3 px-3">DELETED FROM BACKUP</th>
                      <th className="py-3 px-4">DETAILS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {historyLogs.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="py-8 text-center text-slate-400 dark:text-slate-500 font-medium">
                          No backup runs recorded yet. Click "Sync & Backup Now" to perform the first sync.
                        </td>
                      </tr>
                    ) : (
                      historyLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition">
                          <td className="py-3.5 px-4 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            {formatDateTime(log.runAt)}
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                                log.status === 'SUCCESS'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-300/60'
                                  : 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300 border border-rose-300/60'
                              }`}
                            >
                              {log.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            {log.dbSynced ? '✓ Yes' : '✗ No'}
                          </td>
                          <td className="py-3.5 px-3 font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                            +{log.backedUp ?? 0}
                          </td>
                          <td className="py-3.5 px-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {log.skipped ?? 0}
                          </td>
                          <td className="py-3.5 px-3 font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                            {log.deleted ?? 0}
                          </td>
                          <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 italic">
                            {log.details || 'No deleted files'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 bg-slate-50/80 dark:bg-slate-950/80 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-4">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Sync automatically executes every night at 12:00 AM.
          </span>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition"
          >
            Close
          </button>
        </div>
      </div>

      {/* Manual Folder Input Modal (Web Fallback) */}
      {showFolderInputModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Folder className="text-blue-600" size={20} />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Set Backup Folder Path
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowFolderInputModal(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400">
              Enter the absolute folder path on the server host where backups will be stored.
              The database will be saved in the root, and images in the <code>uploads/</code> subfolder.
            </p>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase text-slate-400">
                Directory Path
              </label>
              <input
                type="text"
                value={manualFolderInput}
                onChange={(e) => setManualFolderInput(e.target.value)}
                placeholder="e.g. C:\Users\User\Downloads\BK or /var/backups"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowFolderInputModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => saveNewFolder(manualFolderInput)}
                disabled={savingFolder || !manualFolderInput.trim()}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-md transition disabled:opacity-50"
              >
                {savingFolder ? 'Saving...' : 'Save Folder'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

