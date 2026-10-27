import React, { useState, useEffect } from 'react';
import {
  BookOpen,
  Search,
  PlusCircle,
  RotateCcw,
  Save,
  Trash2,
  RefreshCw,
  Sliders,
  Filter,
  CheckCircle2,
  AlertCircle,
  X,
  Maximize2,
  Minimize2,
  Tag
} from 'lucide-react';
import { api } from '../api/client';

const OPTION_TYPES = ['Exterior', 'Interior', 'Audio', 'Technical', 'N/A'];

export default function SpecDictionary({ showToast, isFullScreen = false, onToggleFullScreen }) {
  const [items, setItems] = useState([]);
  const [originalItems, setOriginalItems] = useState([]);
  const [stats, setStats] = useState({ total: 0, exterior: 0, interior: 0, audio: 0, technical: 0, na: 0 });
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Active filter state
  const [search, setSearch] = useState('');
  const [selectedType, setSelectedType] = useState('All');

  // Add Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [newRule, setNewRule] = useState({
    option_code: '',
    option_value: '',
    customer_description: '',
    option_type: 'N/A'
  });
  const [addingRule, setAddingRule] = useState(false);

  // Load dictionary records
  const loadDictionary = async () => {
    try {
      setLoading(true);
      const res = await api.getDictionary({
        search,
        optionType: selectedType,
        limit: 500
      });
      if (res.success) {
        setItems(res.items.map(i => ({ ...i, _isDirty: false })));
        setOriginalItems(JSON.parse(JSON.stringify(res.items)));
        if (res.stats) setStats(res.stats);
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Load Failed',
          message: err.message || 'Could not load dictionary items'
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDictionary();
  }, [search, selectedType]);

  // Handle inline description change
  const handleDescriptionChange = (index, value) => {
    const copy = [...items];
    const orig = originalItems.find(o => o.id === copy[index].id);
    copy[index].customer_description = value;
    copy[index]._isDirty = orig ? (value !== orig.customer_description || copy[index].option_type !== orig.option_type) : true;
    setItems(copy);
  };

  // Handle inline type change
  const handleTypeChange = (index, value) => {
    const copy = [...items];
    const orig = originalItems.find(o => o.id === copy[index].id);
    copy[index].option_type = value;
    copy[index]._isDirty = orig ? (copy[index].customer_description !== orig.customer_description || value !== orig.option_type) : true;
    setItems(copy);
  };

  // Save single item
  const handleSaveItem = async (index) => {
    const item = items[index];
    try {
      const res = await api.updateDictionaryItem(item.id, {
        customer_description: item.customer_description,
        option_type: item.option_type
      });
      if (res.success) {
        const copy = [...items];
        copy[index]._isDirty = false;
        setItems(copy);
        setOriginalItems(prev => prev.map(o => o.id === item.id ? { ...o, customer_description: item.customer_description, option_type: item.option_type } : o));
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Rule Updated',
            message: `Updated rule for ${item.option_code} - ${item.option_value}`
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Update Failed',
          message: err.message
        });
      }
    }
  };

  // Delete single item
  const handleDeleteItem = async (id, code, val) => {
    if (!window.confirm(`Are you sure you want to delete the dictionary rule for "${code} - ${val}"?`)) {
      return;
    }
    try {
      const res = await api.deleteDictionaryItem(id);
      if (res.success) {
        setItems(prev => prev.filter(i => i.id !== id));
        setOriginalItems(prev => prev.filter(i => i.id !== id));
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Rule Deleted',
            message: `Deleted rule for ${code} - ${val}`
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Delete Failed',
          message: err.message
        });
      }
    }
  };

  // Sync all dictionary descriptions to vehicle specifications
  const handleSyncToVehicles = async () => {
    if (!window.confirm('Sync dictionary rules to ALL vehicle specifications in the database? This updates matching Option Code + Value across all vehicles with their dictionary description and type.')) {
      return;
    }
    try {
      setSyncing(true);
      const res = await api.syncDictionaryToSpecs();
      if (res.success) {
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Sync Complete',
            message: res.message
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Sync Failed',
          message: err.message
        });
      }
    } finally {
      setSyncing(false);
    }
  };

  // Create new rule
  const handleCreateRule = async (e) => {
    e.preventDefault();
    if (!newRule.option_code || !newRule.option_value || !newRule.customer_description) {
      if (showToast) {
        showToast({
          type: 'warning',
          title: 'Missing Fields',
          message: 'Please fill in Option Code, Option Value, and Customer Description.'
        });
      }
      return;
    }

    try {
      setAddingRule(true);
      const res = await api.addDictionaryItem(newRule);
      if (res.success) {
        setShowAddModal(false);
        setNewRule({
          option_code: '',
          option_value: '',
          customer_description: '',
          option_type: 'N/A'
        });
        loadDictionary();
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Rule Created',
            message: res.message
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Create Failed',
          message: err.message
        });
      }
    } finally {
      setAddingRule(false);
    }
  };

  // Auto-generate customer description in add modal
  const handleNewRuleConcat = () => {
    if (newRule.option_code || newRule.option_value) {
      setNewRule(prev => ({
        ...prev,
        customer_description: `${prev.option_code ? prev.option_code.trim().toUpperCase() : ''} - ${prev.option_value ? prev.option_value.trim() : ''}`
      }));
    }
  };

  return (
    <div className={`space-y-4 animate-in fade-in duration-200 ${isFullScreen ? 'w-full' : 'max-w-7xl mx-auto'}`}>
      {/* Top Header Card */}
      <div className="glass-panel rounded-2xl p-5 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-800 gap-3">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <BookOpen size={18} className="text-purple-400" />
              Specification Dictionary Engine
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Universal rules mapped purely by <strong className="text-emerald-400">Option Code</strong> + <strong className="text-slate-200">Option Value</strong>. Reusable across all vehicles without redundant model keys.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setShowAddModal(true)}
              className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition-all shadow-md shadow-purple-900/30 flex items-center gap-1.5 active:scale-95"
            >
              <PlusCircle size={14} />
              <span>Add New Rule</span>
            </button>

            <button
              onClick={handleSyncToVehicles}
              disabled={syncing}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50"
              title="Apply dictionary descriptions to all matching vehicle specs in the database"
            >
              <RefreshCw size={13} className={syncing ? 'animate-spin text-purple-400' : 'text-slate-400'} />
              <span>{syncing ? 'Syncing...' : 'Sync to Vehicles'}</span>
            </button>

            {onToggleFullScreen && (
              <button
                type="button"
                onClick={onToggleFullScreen}
                className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 text-xs font-semibold transition-all shadow-sm ${
                  isFullScreen
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                    : 'bg-slate-800/90 text-slate-200 border-slate-700 hover:bg-slate-700 hover:text-white'
                }`}
                title={isFullScreen ? 'Exit Full Screen (Esc)' : 'Enlarge view (Hide sidebar & navbar)'}
              >
                {isFullScreen ? (
                  <>
                    <Minimize2 size={14} className="text-amber-400" />
                    <span>Exit Full Screen</span>
                  </>
                ) : (
                  <>
                    <Maximize2 size={14} className="text-purple-400" />
                    <span>Enlarge Table</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Stats Pill Row */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-3">
          <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-center">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-semibold">Total Rules</span>
            <span className="text-base font-bold text-white font-mono">{stats.total || 0}</span>
          </div>
          <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-center">
            <span className="text-[10px] text-blue-300 uppercase tracking-wider block font-semibold">Exterior</span>
            <span className="text-base font-bold text-blue-400 font-mono">{stats.exterior || 0}</span>
          </div>
          <div className="p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-center">
            <span className="text-[10px] text-purple-300 uppercase tracking-wider block font-semibold">Interior</span>
            <span className="text-base font-bold text-purple-400 font-mono">{stats.interior || 0}</span>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-center">
            <span className="text-[10px] text-amber-300 uppercase tracking-wider block font-semibold">Audio</span>
            <span className="text-base font-bold text-amber-400 font-mono">{stats.audio || 0}</span>
          </div>
          <div className="p-2.5 rounded-xl bg-teal-500/10 border border-teal-500/20 text-center">
            <span className="text-[10px] text-teal-300 uppercase tracking-wider block font-semibold">Technical</span>
            <span className="text-base font-bold text-teal-400 font-mono">{stats.technical || 0}</span>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-800/40 border border-slate-800 text-center">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-semibold">N/A</span>
            <span className="text-base font-bold text-slate-300 font-mono">{stats.na || 0}</span>
          </div>
        </div>

        {/* Filter Controls Row */}
        <div className="mt-4 flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-slate-800/80">
          {/* Search Input */}
          <div className="relative min-w-[280px] flex-1 max-w-md">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Option Code, Value, or Customer Description..."
              className="w-full bg-slate-900 border border-slate-700/80 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-purple-500"
            />
          </div>

          {/* Option Type Filter Pills */}
          <div className="flex rounded-lg bg-slate-950 p-1 border border-slate-800 text-[11px] overflow-x-auto">
            {['All', ...OPTION_TYPES].map(t => (
              <button
                key={t}
                onClick={() => setSelectedType(t)}
                className={`px-3 py-1 rounded font-semibold transition-all whitespace-nowrap ${
                  selectedType === t
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Dictionary Table Card */}
      <div className="glass-panel rounded-2xl p-5 shadow-xl space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <div>
            Showing <strong className="text-white">{items.length}</strong> matching dictionary rules
          </div>
          {loading && <span className="text-purple-400 text-xs animate-pulse">Loading dictionary...</span>}
        </div>

        <div className={`overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60 ${isFullScreen ? 'max-h-[calc(100vh-230px)]' : 'max-h-[620px]'} overflow-y-auto`}>
          <table className="w-full min-w-[850px] text-left text-xs">
            <thead className="bg-slate-900/90 text-slate-400 text-[11px] uppercase tracking-wider sticky top-0 z-10 border-b border-slate-800">
              <tr>
                <th className="py-3 px-3 w-12 text-center shrink-0">Sr #</th>
                <th className="py-3 px-4 w-44 min-w-[140px] text-emerald-400">Option Code</th>
                <th className="py-3 px-4 w-48 min-w-[160px] max-w-[220px] text-slate-200">Option Value</th>
                <th className="py-3 px-4 min-w-[320px] text-teal-300">Specification Details (Customer Description)</th>
                <th className="py-3 px-4 w-36 min-w-[135px] text-center whitespace-nowrap">Option Type</th>
                <th className="py-3 px-3 w-24 text-center shrink-0">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {items.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-12 text-center text-slate-400 space-y-2">
                    <p className="font-semibold text-slate-300">No dictionary rules found.</p>
                    <p className="text-xs">Add a new rule or save options from Model Specification Master with "Save to Reusable Dictionary" checked.</p>
                  </td>
                </tr>
              ) : (
                items.map((item, idx) => (
                  <tr
                    key={item.id}
                    className={`transition-colors group ${
                      item._isDirty ? 'bg-purple-950/25' : 'hover:bg-slate-800/30'
                    }`}
                  >
                    <td className="py-2.5 px-3 text-center text-slate-400 font-mono text-[11px] shrink-0">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-emerald-400 font-mono break-words text-xs">
                      {item.option_code}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-200 w-48 max-w-[220px]">
                      <div
                        className="line-clamp-2 break-words text-xs leading-snug text-slate-200 select-text"
                        title={item.option_value}
                      >
                        {item.option_value}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 min-w-[320px]">
                      <input
                        type="text"
                        value={item.customer_description || ''}
                        onChange={(e) => handleDescriptionChange(idx, e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-purple-500 font-medium"
                      />
                    </td>
                    <td className="py-2.5 px-4 w-36 min-w-[135px] shrink-0">
                      <select
                        value={item.option_type || 'N/A'}
                        onChange={(e) => handleTypeChange(idx, e.target.value)}
                        className={`w-full min-w-[120px] border rounded-lg px-2.5 py-1.5 text-xs font-semibold focus:outline-none transition-colors ${
                          item.option_type === 'Exterior'
                            ? 'bg-blue-500/10 text-blue-300 border-blue-500/30'
                            : item.option_type === 'Interior'
                            ? 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                            : item.option_type === 'Audio'
                            ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                            : item.option_type === 'Technical'
                            ? 'bg-teal-500/10 text-teal-300 border-teal-500/30'
                            : 'bg-slate-900 text-slate-400 border-slate-700'
                        }`}
                      >
                        {OPTION_TYPES.map(t => (
                          <option key={t} value={t} className="bg-slate-900 text-white">{t}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3 text-center shrink-0">
                      <div className="flex items-center justify-center gap-1.5">
                        {item._isDirty && (
                          <button
                            onClick={() => handleSaveItem(idx)}
                            title="Save Changes"
                            className="p-1.5 text-white bg-purple-600 hover:bg-purple-500 rounded-lg transition-colors shadow-sm"
                          >
                            <Save size={13} />
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteItem(item.id, item.option_code, item.option_value)}
                          title="Delete Rule"
                          className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-red-500/10 transition-colors"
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

      {/* Add New Rule Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel max-w-md w-full rounded-2xl p-6 shadow-2xl border border-slate-700 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <PlusCircle size={16} className="text-purple-400" />
                Add New Specification Dictionary Rule
              </h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-white transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateRule} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase mb-1">
                  Option Code *
                </label>
                <input
                  type="text"
                  required
                  value={newRule.option_code}
                  onChange={(e) => setNewRule(prev => ({ ...prev, option_code: e.target.value.toUpperCase() }))}
                  placeholder="e.g. COOL BOX"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase mb-1">
                  Option Value *
                </label>
                <input
                  type="text"
                  required
                  value={newRule.option_value}
                  onChange={(e) => setNewRule(prev => ({ ...prev, option_value: e.target.value }))}
                  placeholder="e.g. FRONT COOL BOX"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-300 uppercase">
                    Customer Description *
                  </label>
                  <button
                    type="button"
                    onClick={handleNewRuleConcat}
                    className="text-[10px] text-purple-400 hover:text-purple-300 flex items-center gap-1 font-semibold"
                  >
                    <RotateCcw size={11} />
                    Auto-Generate
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={newRule.customer_description}
                  onChange={(e) => setNewRule(prev => ({ ...prev, customer_description: e.target.value }))}
                  placeholder="e.g. REFRIGERATED FRONT COOL BOX"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:border-purple-500 focus:outline-none font-medium"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase mb-1">
                  Option Type
                </label>
                <select
                  value={newRule.option_type}
                  onChange={(e) => setNewRule(prev => ({ ...prev, option_type: e.target.value }))}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none font-semibold"
                >
                  {OPTION_TYPES.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingRule}
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition-all shadow-md shadow-purple-900/30 flex items-center gap-2 disabled:opacity-50"
                >
                  <Save size={14} className={addingRule ? 'animate-spin' : ''} />
                  <span>{addingRule ? 'Saving...' : 'Save Rule'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
