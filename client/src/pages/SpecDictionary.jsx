import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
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
  Tag
} from 'lucide-react';
import { api } from '../api/client';

const OPTION_TYPES = ['Exterior', 'Interior', 'Safety', 'Audio', 'Technical', 'N/A'];

export default function SpecDictionary({ showToast, isFullScreen = false }) {
  const [items, setItems] = useState([]);
  const [originalItems, setOriginalItems] = useState([]);
  const [stats, setStats] = useState({ total: 0, exterior: 0, interior: 0, safety: 0, audio: 0, technical: 0, na: 0 });
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Active filter state
  const [search, setSearch] = useState('');
  const [selectedType, setSelectedType] = useState('All');

  // Keyboard navigation & active row
  const [activeItemIndex, setActiveItemIndex] = useState(0);
  const inputRefs = useRef([]);

  // Multi-select & Bulk Delete State
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // Delete All State
  const [showDeleteAllModal, setShowDeleteAllModal] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  // Add Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [newRule, setNewRule] = useState({
    option_code: '',
    option_value: '',
    customer_description: '',
    option_type: 'N/A',
    is_highlighted: 0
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
        // Prune any selected IDs no longer in list
        setSelectedIds(prev => new Set([...prev].filter(id => res.items.some(i => i.id === id))));
        inputRefs.current = [];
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

  // Up / Down arrow keyboard navigation for dictionary items
  const focusDictionaryRow = (targetIndex) => {
    if (!items || items.length === 0) return;
    const clampedIndex = Math.max(0, Math.min(targetIndex, items.length - 1));
    setActiveItemIndex(clampedIndex);

    requestAnimationFrame(() => {
      const targetInput = inputRefs.current[clampedIndex];
      if (targetInput) {
        targetInput.focus();
        targetInput.select();
        targetInput.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
  };

  const handleDictionaryInputKeyDown = (e, index) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusDictionaryRow(index + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusDictionaryRow(index - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        focusDictionaryRow(index - 1);
      } else {
        focusDictionaryRow(index + 1);
      }
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      focusDictionaryRow(index + 5);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      focusDictionaryRow(index - 5);
    }
  };

  // Adjust activeItemIndex if items length shrinks
  useEffect(() => {
    if (activeItemIndex >= items.length && items.length > 0) {
      setActiveItemIndex(0);
    }
  }, [items.length]);

  // Global Ctrl+S shortcut to save active dirty item
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        if (items[activeItemIndex]?._isDirty) {
          handleSaveItem(activeItemIndex);
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [items, activeItemIndex]);

  // Selection toggle handlers
  const toggleSelectAll = () => {
    if (selectedIds.size === items.length && items.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map(i => i.id)));
    }
  };

  const toggleSelectItem = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Bulk Delete Selected items
  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    try {
      setBulkDeleting(true);
      const idsArray = Array.from(selectedIds);
      const res = await api.deleteDictionaryBulk(idsArray);
      if (res.success) {
        setSelectedIds(new Set());
        setShowBulkDeleteModal(false);
        loadDictionary();
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Bulk Delete Complete',
            message: res.message || `Deleted ${idsArray.length} dictionary rules.`
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Bulk Delete Failed',
          message: err.message
        });
      }
    } finally {
      setBulkDeleting(false);
    }
  };

  // Delete All items
  const handleDeleteAll = async () => {
    try {
      setDeletingAll(true);
      const res = await api.deleteAllDictionary();
      if (res.success) {
        setSelectedIds(new Set());
        setShowDeleteAllModal(false);
        loadDictionary();
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Dictionary Cleared',
            message: res.message || 'All specification dictionary rules permanently deleted.'
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Delete All Failed',
          message: err.message
        });
      }
    } finally {
      setDeletingAll(false);
    }
  };

  // Handle inline description change
  const handleDescriptionChange = (index, value) => {
    const upperValue = String(value || '').toUpperCase();
    const copy = [...items];
    const orig = originalItems.find(o => o.id === copy[index].id);
    copy[index].customer_description = upperValue;
    copy[index]._isDirty = orig ? (upperValue !== orig.customer_description || copy[index].option_type !== orig.option_type) : true;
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

  // Handle inline highlight toggle with instant persistence
  const handleHighlightChange = async (index, isChecked) => {
    const copy = [...items];
    const item = copy[index];
    const newHighlight = isChecked ? 1 : 0;
    copy[index].is_highlighted = newHighlight;
    setItems([...copy]);

    try {
      await api.updateDictionaryItem(item.id, {
        customer_description: item.customer_description,
        option_type: item.option_type,
        is_highlighted: newHighlight
      });
      setOriginalItems(prev => prev.map(o => o.id === item.id ? { ...o, is_highlighted: newHighlight } : o));
      if (showToast) {
        showToast({
          type: 'info',
          title: newHighlight ? 'Marked as Highlight' : 'Unmarked Highlight',
          message: `${item.option_code} - ${item.option_value} ${newHighlight ? 'will be highlighted in PDF' : 'unhighlighted'}.`
        });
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

  // Save single item
  const handleSaveItem = async (index) => {
    const item = items[index];
    try {
      const res = await api.updateDictionaryItem(item.id, {
        customer_description: item.customer_description,
        option_type: item.option_type,
        is_highlighted: item.is_highlighted ? 1 : 0
      });
      if (res.success) {
        const copy = [...items];
        copy[index]._isDirty = false;
        setItems(copy);
        setOriginalItems(prev => prev.map(o => o.id === item.id ? { ...o, customer_description: item.customer_description, option_type: item.option_type, is_highlighted: item.is_highlighted } : o));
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
          option_type: 'N/A',
          is_highlighted: 0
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
        customer_description: `${prev.option_code ? prev.option_code.trim().toUpperCase() : ''} - ${prev.option_value ? prev.option_value.trim().toUpperCase() : ''}`
      }));
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-200 w-full">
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

          </div>
        </div>

        {/* Stats Pill Row */}
        <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 pt-3">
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
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-center">
            <span className="text-[10px] text-rose-300 uppercase tracking-wider block font-semibold">Safety</span>
            <span className="text-base font-bold text-rose-400 font-mono">{stats.safety || 0}</span>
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
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'Enter') {
                  e.preventDefault();
                  focusDictionaryRow(0);
                }
              }}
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
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-3">
            <span>
              Showing <strong className="text-white">{items.length}</strong> matching dictionary rules
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/80 text-[10px] text-slate-300">
              <span className="font-mono text-purple-400 font-bold">↑</span>
              <span className="font-mono text-purple-400 font-bold">↓</span>
              <span>Arrow Keys Navigate Rules</span>
            </span>
            {selectedIds.size > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 font-bold text-[11px] flex items-center gap-1.5 animate-in fade-in">
                <CheckCircle2 size={12} className="text-purple-400" />
                <span>{selectedIds.size} selected</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {selectedIds.size > 0 && (
              <div className="flex items-center gap-2 animate-in fade-in zoom-in-95">
                <button
                  onClick={() => setShowBulkDeleteModal(true)}
                  className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-rose-900/30 transition-all active:scale-95"
                >
                  <Trash2 size={13} />
                  <span>Delete Selected ({selectedIds.size})</span>
                </button>
                <button
                  onClick={() => setSelectedIds(new Set())}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium border border-slate-700 transition-colors"
                >
                  Deselect
                </button>
              </div>
            )}
            {loading && <span className="text-purple-400 text-xs animate-pulse">Loading dictionary...</span>}
          </div>
        </div>

        <div
          tabIndex={0}
          onKeyDown={(e) => {
            if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              focusDictionaryRow(activeItemIndex + 1);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              focusDictionaryRow(activeItemIndex - 1);
            }
          }}
          className={`overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60 focus:outline-none focus:ring-1 focus:ring-purple-500/30 ${isFullScreen ? 'max-h-[calc(100vh-230px)]' : 'max-h-[620px]'} overflow-y-auto`}
        >
          <table className="w-full min-w-[850px] text-left text-xs">
            <thead className="bg-slate-900/90 text-slate-400 text-[11px] uppercase tracking-wider sticky top-0 z-10 border-b border-slate-800">
              <tr>
                <th className="py-3 px-3 w-10 text-center shrink-0">
                  <input
                    type="checkbox"
                    checked={items.length > 0 && selectedIds.size === items.length}
                    ref={(el) => {
                      if (el) el.indeterminate = selectedIds.size > 0 && selectedIds.size < items.length;
                    }}
                    onChange={toggleSelectAll}
                    title={selectedIds.size === items.length ? "Deselect All" : "Select All"}
                    className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-purple-600 focus:ring-purple-500 accent-purple-600 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-3 w-12 text-center shrink-0">Sr #</th>
                <th className="py-3 px-4 w-44 min-w-[140px] text-emerald-400">Option Code</th>
                <th className="py-3 px-4 w-48 min-w-[160px] max-w-[220px] text-slate-200">Option Value</th>
                <th className="py-3 px-4 min-w-[320px] text-teal-300">Specification Details (Customer)</th>
                <th className="py-3 px-4 w-36 min-w-[135px] text-center whitespace-nowrap">Option Type</th>
                <th className="py-3 px-3 w-28 text-center whitespace-nowrap text-emerald-600 dark:text-emerald-400 font-bold">Highlight</th>
                <th className="py-3 px-3 w-24 text-center shrink-0">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {items.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-12 text-center text-slate-400 space-y-2">
                    <p className="font-semibold text-slate-300">No dictionary rules found.</p>
                    <p className="text-xs">Add a new rule or fetch and edit options from Model Specification Master.</p>
                  </td>
                </tr>
              ) : (
                items.map((item, idx) => {
                  const isActive = activeItemIndex === idx;

                  return (
                    <tr
                      key={item.id}
                      onClick={(e) => {
                        if (e.target.closest('button') || e.target.closest('select') || e.target.closest('input')) {
                          return;
                        }
                        focusDictionaryRow(idx);
                      }}
                      className={`transition-colors group cursor-pointer ${
                        isActive
                          ? 'bg-purple-500/10 ring-1 ring-inset ring-purple-500/40'
                          : selectedIds.has(item.id)
                          ? 'bg-purple-950/40 border-l-2 border-l-purple-500'
                          : item._isDirty
                          ? 'bg-purple-950/25'
                          : 'hover:bg-slate-800/30'
                      }`}
                    >
                      <td className="py-2.5 px-3 text-center shrink-0">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(item.id)}
                          onChange={() => toggleSelectItem(item.id)}
                          className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-purple-600 focus:ring-purple-500 accent-purple-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-center text-slate-400 font-mono text-[11px] shrink-0">
                        <div className="flex items-center justify-center gap-1.5">
                          {isActive && (
                            <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse shrink-0" />
                          )}
                          <span>{idx + 1}</span>
                        </div>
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
                          ref={(el) => {
                            inputRefs.current[idx] = el;
                          }}
                          type="text"
                          value={item.customer_description || ''}
                          onFocus={() => setActiveItemIndex(idx)}
                          onKeyDown={(e) => handleDictionaryInputKeyDown(e, idx)}
                          onChange={(e) => handleDescriptionChange(idx, e.target.value.toUpperCase())}
                          className={`w-full bg-slate-900 border rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none font-medium uppercase transition-all ${
                            isActive
                              ? 'border-purple-500 ring-1 ring-purple-500/40 bg-slate-900/90'
                              : 'border-slate-700/80 focus:border-purple-500'
                          }`}
                        />
                      </td>
                      <td className="py-2.5 px-4 w-36 min-w-[135px] shrink-0">
                        <select
                          value={item.option_type || 'N/A'}
                          onFocus={() => setActiveItemIndex(idx)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              focusDictionaryRow(idx + 1);
                            }
                          }}
                          onChange={(e) => handleTypeChange(idx, e.target.value)}
                          className={`w-full min-w-[120px] border rounded-lg px-2.5 py-1.5 text-xs font-semibold focus:outline-none transition-colors ${
                            item.option_type === 'Exterior'
                              ? 'bg-blue-500/10 text-blue-300 border-blue-500/30'
                              : item.option_type === 'Interior'
                              ? 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                              : item.option_type === 'Safety'
                              ? 'bg-rose-500/10 text-rose-300 border-rose-500/30'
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
                        <label
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 cursor-pointer select-none text-[11px] font-bold px-2 py-1 rounded-lg transition-colors border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(item.is_highlighted)}
                            onChange={(e) => handleHighlightChange(idx, e.target.checked)}
                            className="w-4 h-4 rounded border-emerald-500 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 cursor-pointer"
                          />
                        </label>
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
                );
              })
            )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add New Rule Modal */}
      {showAddModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="glass-panel max-w-md w-full rounded-2xl p-5 sm:p-6 shadow-2xl border border-slate-700 space-y-4 animate-in fade-in zoom-in-95 max-h-[92vh] overflow-y-auto">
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
                  onChange={(e) => setNewRule(prev => ({ ...prev, customer_description: e.target.value.toUpperCase() }))}
                  placeholder="E.G. REFRIGERATED FRONT COOL BOX"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:border-purple-500 focus:outline-none font-medium uppercase"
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

              <div className="pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-bold text-slate-700 dark:text-slate-300 p-2.5 rounded-xl border border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-colors w-full">
                  <input
                    type="checkbox"
                    checked={Boolean(newRule.is_highlighted)}
                    onChange={(e) => setNewRule(prev => ({ ...prev, is_highlighted: e.target.checked ? 1 : 0 }))}
                    className="w-4 h-4 rounded border-emerald-500 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 cursor-pointer"
                  />
                  <div className="flex flex-col">
                    <span className="text-emerald-800 dark:text-emerald-300 font-bold">Highlight</span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">Showcase this key option with highlighting in PDF spec sheets</span>
                  </div>
                </label>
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
        </div>,
        document.body
      )}

      {/* Bulk Delete Selected Modal */}
      {showBulkDeleteModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 max-w-md w-full rounded-2xl p-5 sm:p-6 shadow-2xl border border-rose-200 dark:border-rose-500/30 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center shrink-0">
                <Trash2 size={20} className="text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Delete Selected Rules</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Multi-item permanent deletion</p>
              </div>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              Are you sure you want to permanently delete <strong className="text-rose-600 dark:text-rose-400 font-bold">{selectedIds.size}</strong> selected dictionary rule{selectedIds.size > 1 ? 's' : ''}? This action cannot be undone.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowBulkDeleteModal(false)}
                disabled={bulkDeleting}
                className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold border border-slate-300 dark:border-slate-700 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBulkDelete}
                disabled={bulkDeleting}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 !text-white text-xs font-bold transition-all shadow-md shadow-rose-900/30 flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                style={{ color: '#ffffff' }}
              >
                <Trash2 size={13} className={bulkDeleting ? 'animate-spin' : ''} style={{ color: '#ffffff' }} />
                <span style={{ color: '#ffffff' }}>{bulkDeleting ? 'Deleting...' : `Delete ${selectedIds.size} Rules`}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Delete All Modal */}
      {showDeleteAllModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 max-w-md w-full rounded-2xl p-5 sm:p-6 shadow-2xl border border-rose-200 dark:border-rose-500/50 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/40 flex items-center justify-center shrink-0">
                <AlertCircle size={20} className="text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Delete All Dictionary Rules</h3>
                <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold">Danger: Irreversible Action</p>
              </div>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              Are you sure you want to delete <strong className="text-rose-600 dark:text-rose-400 font-bold">ALL {stats.total || items.length}</strong> rules in the Specification Dictionary?
            </p>
            <div className="text-xs text-rose-900 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 rounded-xl p-3.5 leading-relaxed font-medium">
              This will completely wipe all universal mappings from the dictionary database. Existing vehicle specifications already saved on vehicle models will remain intact.
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowDeleteAllModal(false)}
                disabled={deletingAll}
                className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold border border-slate-300 dark:border-slate-700 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteAll}
                disabled={deletingAll}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 !text-white text-xs font-bold transition-all shadow-md shadow-rose-900/40 flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                style={{ color: '#ffffff' }}
              >
                <Trash2 size={13} className={deletingAll ? 'animate-spin' : ''} style={{ color: '#ffffff' }} />
                <span style={{ color: '#ffffff' }}>{deletingAll ? 'Clearing All...' : 'Confirm Delete All'}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
