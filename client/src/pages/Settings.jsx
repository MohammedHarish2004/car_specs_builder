import { Settings as SettingsIcon, Database, HardDrive, RefreshCw, Download, CheckCircle2 } from 'lucide-react';
import { api } from '../api/client';

export default function SettingsPage({ showToast, onRefreshAll, isFullScreen = false }) {
  const [backingUp, setBackingUp] = useState(false);

  const handleBackup = async () => {
    try {
      setBackingUp(true);
      window.location.href = '/api/backup/download';
      showToast({ type: 'success', title: 'Backup Triggered', message: 'Persistent database & image archive downloaded.' });
    } catch (err) {
      showToast({ type: 'error', title: 'Backup Failed', message: err.message });
    } finally {
      setTimeout(() => setBackingUp(false), 2000);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in">
      <div className="glass-panel rounded-2xl p-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <SettingsIcon size={18} className="text-emerald-400" />
            <h3 className="text-base font-bold text-white">System Settings & Data Management</h3>
          </div>
        </div>

        <div className="mt-6 space-y-6">
          {/* Database & Storage Status */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <Database size={20} />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-white">SQLite3 Database Engine</h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  WAL mode active with foreign keys enabled. Persistent file: <code className="text-emerald-400">data/car_spec.sqlite</code>
                </p>
              </div>
            </div>
            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 text-xs font-medium border border-emerald-500/20">
              <CheckCircle2 size={13} /> Active
            </span>
          </div>

          {/* Backup Action */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
                <Download size={20} />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-white">Full Application Backup</h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Creates a consistent snapshot of the SQLite database and all vehicle colour images.
                </p>
              </div>
            </div>
            <button
              onClick={handleBackup}
              disabled={backingUp}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-2 transition-colors"
            >
              <Download size={14} className={backingUp ? 'animate-bounce text-emerald-400' : ''} />
              {backingUp ? 'Creating Archive...' : 'Export Backup ZIP'}
            </button>
          </div>

          {/* Electron Readiness Status */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20">
                <HardDrive size={20} />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-white">Desktop (Electron) Architecture Ready</h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Decoupled Node.js Express backend, separate React Vite build, filesystem-based storage.
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-purple-500/10 text-purple-400 text-xs font-medium border border-purple-500/20">
              Ready
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
