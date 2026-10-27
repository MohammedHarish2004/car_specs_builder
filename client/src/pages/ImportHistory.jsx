import React, { useState, useEffect } from 'react';
import {
  History,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Eye,
  Trash2,
  X,
  RefreshCw,
  Search
} from 'lucide-react';
import { api } from '../api/client';

export default function ImportHistory({ showToast, isFullScreen = false }) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedAudit, setSelectedAudit] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [clearingAll, setClearingAll] = useState(false);

  const fetchHistory = async () => {
    try {
      setLoading(true);
      const res = await api.getImportHistory();
      if (res.success) {
        setHistory(res.data);
      }
    } catch (err) {
      if (showToast) showToast({ type: 'error', title: 'Error', message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  const handleDeleteEntry = async (id) => {
    try {
      const res = await api.deleteImportHistory(id);
      if (res.success) {
        setHistory(prev => prev.filter(item => item.id !== id));
        setDeletingId(null);
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Entry Deleted',
            message: 'Import history audit log removed successfully.',
          });
        }
      }
    } catch (err) {
      if (showToast) showToast({ type: 'error', title: 'Delete Failed', message: err.message });
    }
  };

  const handleClearAll = async () => {
    try {
      const res = await api.clearImportHistory();
      if (res.success) {
        setHistory([]);
        setClearingAll(false);
        if (showToast) {
          showToast({
            type: 'success',
            title: 'History Cleared',
            message: 'All import history audit records have been cleared.',
          });
        }
      }
    } catch (err) {
      if (showToast) showToast({ type: 'error', title: 'Clear Failed', message: err.message });
    }
  };

  const filteredHistory = history.filter(item =>
    !search ||
    item.filename.toLowerCase().includes(search.toLowerCase()) ||
    (item.worksheet_name && item.worksheet_name.toLowerCase().includes(search.toLowerCase())) ||
    item.status.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-6xl mx-auto animate-in fade-in duration-200">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 glass-panel rounded-2xl p-5">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <History size={20} className="text-emerald-400" />
            Excel Import Audit History
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Audit trail of imported workbooks, worksheet names, status, and row-level validation logs.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative min-w-[220px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search filename or status..."
              className="w-full bg-slate-900 border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <button
            onClick={fetchHistory}
            className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl border border-slate-700 transition-colors"
            title="Refresh History"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin text-emerald-400' : ''} />
          </button>

          {history.length > 0 && (
            <button
              onClick={() => setClearingAll(true)}
              className="px-3 py-2 text-xs font-semibold text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 rounded-xl transition-colors flex items-center gap-1.5"
            >
              <Trash2 size={13} /> Clear All
            </button>
          )}
        </div>
      </div>

      {/* History Table */}
      <div className="glass-panel rounded-2xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/60 border-b border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-3.5 px-4">Filename</th>
                <th className="py-3.5 px-4">Worksheet</th>
                <th className="py-3.5 px-4">Date & Time</th>
                <th className="py-3.5 px-4">Imported Specs</th>
                <th className="py-3.5 px-4">Total Rows</th>
                <th className="py-3.5 px-4">Errors / Skips</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan="8" className="py-10 text-center text-slate-400">
                    <div className="inline-flex items-center gap-2">
                      <RefreshCw size={15} className="animate-spin text-emerald-400" />
                      Loading import history...
                    </div>
                  </td>
                </tr>
              ) : filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-10 text-center text-slate-400">
                    No import history records found.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-800/40 transition-colors group">
                    <td className="py-3.5 px-4 font-semibold text-white flex items-center gap-2">
                      <FileSpreadsheet size={15} className="text-emerald-400 shrink-0" />
                      <span className="truncate max-w-xs">{item.filename}</span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-300">
                      {item.worksheet_name || '—'}
                    </td>
                    <td className="py-3.5 px-4 text-slate-400 font-mono text-[11px]">
                      {new Date(item.imported_at).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-emerald-400 font-mono">
                      {item.imported_records}
                    </td>
                    <td className="py-3.5 px-4 text-slate-300 font-mono">
                      {item.total_rows}
                    </td>
                    <td className="py-3.5 px-4">
                      {item.error_count > 0 ? (
                        <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20 font-bold font-mono">
                          {item.error_count} issues
                        </span>
                      ) : (
                        <span className="text-slate-400 font-mono">0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold font-mono border ${
                          item.status === 'SUCCESS'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : item.status === 'PARTIAL'
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                            : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setSelectedAudit(item)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition-colors inline-flex items-center gap-1"
                          title="Inspect details"
                        >
                          <Eye size={12} /> Inspect
                        </button>
                        <button
                          onClick={() => setDeletingId(item.id)}
                          className="p-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 transition-colors"
                          title="Delete history entry"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspect Audit Modal */}
      {selectedAudit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <FileSpreadsheet size={18} className="text-emerald-400" />
                <h3 className="text-sm font-bold text-white">Import Audit Log Details</h3>
              </div>
              <button
                onClick={() => setSelectedAudit(null)}
                className="text-slate-400 hover:text-slate-200 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-400">File Name</span>
                <div className="font-semibold text-white truncate mt-0.5">{selectedAudit.filename}</div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-400">Worksheet</span>
                <div className="font-semibold text-white truncate mt-0.5">{selectedAudit.worksheet_name || 'Default'}</div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-400">Imported Specs</span>
                <div className="font-semibold text-emerald-400 font-mono mt-0.5">{selectedAudit.imported_records}</div>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-400">Status</span>
                <div className="font-semibold text-teal-300 font-mono mt-0.5">{selectedAudit.status}</div>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold text-slate-300 mb-2">
                Validation & Error Logs ({selectedAudit.errors?.length || 0})
              </h4>
              {selectedAudit.errors && selectedAudit.errors.length > 0 ? (
                <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2 text-xs">
                  {selectedAudit.errors.map((err, i) => (
                    <div key={i} className="flex items-start justify-between py-1.5 border-b border-slate-800/60 last:border-0">
                      <div>
                        <span className="font-mono text-emerald-400 font-semibold">Row #{err.row}</span>
                        <span className="text-slate-300 ml-2">
                          {err.materialCode || 'N/A'} • {err.optionCode} = {err.optionValue}
                        </span>
                      </div>
                      <span className="text-rose-400 font-semibold text-[11px] shrink-0 ml-3">
                        {Array.isArray(err.issues) ? err.issues.join(', ') : 'Validation error'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-slate-400 bg-slate-950/40 rounded-xl border border-slate-800">
                  <CheckCircle2 size={22} className="text-emerald-400 mx-auto mb-1.5" />
                  Clean import. No validation errors or dropped rows recorded.
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setSelectedAudit(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Close Audit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Single Entry Confirmation Modal */}
      {deletingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-base font-bold text-white mb-2 flex items-center gap-2">
              <Trash2 size={16} className="text-rose-400" />
              Delete Import History Record?
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed mb-6">
              This will remove this specific log entry from your import audit history. The imported vehicles and specifications in your database will not be deleted.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                onClick={() => setDeletingId(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDeleteEntry(deletingId)}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-900/30"
              >
                Delete Entry
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear All Confirmation Modal */}
      {clearingAll && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-base font-bold text-white mb-2 flex items-center gap-2">
              <Trash2 size={16} className="text-rose-400" />
              Clear Entire Import History?
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed mb-6">
              This will delete all import audit records. Your imported vehicle models and specifications will remain safely in the database.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                onClick={() => setClearingAll(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={handleClearAll}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-900/30"
              >
                Clear All History
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
