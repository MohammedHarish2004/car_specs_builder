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
  Tag,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

const OPTION_TYPES = ['Exterior', 'Interior', 'Safety', 'Audio', 'Technical', 'N/A'];

// Helper for pagination window with jumping 1 2 ... 5 ... 10 pattern
function getPageItems(current, total) {
  if (total <= 6) {
    return Array.from({ length: total }, (_, i) => ({ type: 'page', value: i + 1 }));
  }

  // When near the start (1, 2, 3, 4)
  if (current <= 4) {
    const list = [];
    for (let p = 1; p <= Math.min(4, total); p++) {
      list.push({ type: 'page', value: p });
    }
    list.push({
      type: 'jump-forward',
      value: Math.min(total, current + 5),
    });
    list.push({ type: 'page', value: total });
    return list;
  }

  // When near the end (total - 3 to total)
  if (current >= total - 3) {
    const list = [
      { type: 'page', value: 1 },
      { type: 'page', value: 2 },
      {
        type: 'jump-backward',
        value: Math.max(1, current - 5),
      }
    ];
    for (let p = total - 3; p <= total; p++) {
      list.push({ type: 'page', value: p });
    }
    return list;
  }

  // In the middle: EXACTLY 1 2 ... current ... total (e.g. 1 2 ... 5 ... 10)
  return [
    { type: 'page', value: 1 },
    { type: 'page', value: 2 },
    {
      type: 'jump-backward',
      value: Math.max(1, current - 5),
    },
    { type: 'page', value: current },
    {
      type: 'jump-forward',
      value: Math.min(total, current + 5),
    },
    { type: 'page', value: total },
  ];
}

export default function SpecDictionary({ showToast, isFullScreen = false }) {
  const { canEdit, canDelete } = useAuth();
  const [items, setItems] = useState([]);
  const [originalItems, setOriginalItems] = useState([]);
  const [stats, setStats] = useState({ total: 0, exterior: 0, interior: 0, safety: 0, audio: 0, technical: 0, na: 0 });
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [savingAll, setSavingAll] = useState(false);

  // Pagination state (Backend-powered)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [totalDictionaryItems, setTotalDictionaryItems] = useState(0);
  const [backendTotalPages, setBackendTotalPages] = useState(1);

  // Active filter state
  const [search, setSearch] = useState('');
  const [selectedType, setSelectedType] = useState('All');

  // Keyboard navigation & active row
  const [activeItemIndex, setActiveItemIndex] = useState(0);
  const inputRefs = useRef([]);

  // Single Delete Confirmation State (requires typing/pasting Option Code)
  const [deletingItem, setDeletingItem] = useState(null);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [deletingSingle, setDeletingSingle] = useState(false);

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
    option_type: 'N/A'
  });
  const [addingRule, setAddingRule] = useState(false);

  // Load dictionary records from backend with pagination
  const loadDictionary = async () => {
    try {
      setLoading(true);
      const res = await api.getDictionary({
        search: search.trim(),
        optionType: selectedType,
        page: currentPage,
        limit: pageSize,
      });
      if (res.success) {
        setItems(res.items.map(i => ({ ...i, _isDirty: false })));
        setOriginalItems(JSON.parse(JSON.stringify(res.items)));
        if (res.stats) setStats(res.stats);
        if (typeof res.total === 'number') setTotalDictionaryItems(res.total);
        if (typeof res.totalPages === 'number') setBackendTotalPages(res.totalPages);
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

  // Reset to page 1 when search or type changes
  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedType]);

  // Debounced load dictionary on search, filter, or page change
  useEffect(() => {
    const timer = setTimeout(() => {
      loadDictionary();
    }, 200);
    return () => clearTimeout(timer);
  }, [search, selectedType, currentPage, pageSize]);

  // Real-time synchronization via WebSocket
  useEffect(() => {
    const handler = (e) => {
      if (['dictionary', 'specifications', 'excel'].includes(e.detail?.entity)) {
        loadDictionary();
      }
    };
    window.addEventListener('app:entity_change', handler);
    return () => window.removeEventListener('app:entity_change', handler);
  }, [currentPage, pageSize, search, selectedType]);

  // Computed pagination variables
  const isAllRows = pageSize === 'all';
  const effectivePageSize = isAllRows ? (totalDictionaryItems || 1) : Number(pageSize);
  const totalPages = isAllRows ? 1 : (backendTotalPages || Math.max(1, Math.ceil(totalDictionaryItems / effectivePageSize)));
  const validCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = isAllRows ? 0 : (validCurrentPage - 1) * effectivePageSize;
  const endIndex = isAllRows ? totalDictionaryItems : Math.min(startIndex + items.length, totalDictionaryItems);

  // Unsaved changes tracking for Save All Changes
  const dirtyItems = items.filter(i => i._isDirty);
  const hasUnsavedChanges = dirtyItems.length > 0;

  // Selection toggle handlers (Page-scoped and All)
  const isAllCurrentPageSelected = items.length > 0 && items.every(i => selectedIds.has(i.id));
  const isSomeCurrentPageSelected = items.some(i => selectedIds.has(i.id)) && !isAllCurrentPageSelected;

  const toggleSelectAll = () => {
    if (isAllCurrentPageSelected) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        items.forEach(i => next.delete(i.id));
        return next;
      });
    } else {
      setSelectedIds(prev => {
        const next = new Set(prev);
        items.forEach(i => next.add(i.id));
        return next;
      });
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

  // Up / Down arrow keyboard navigation for dictionary items on current page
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
      if (index === items.length - 1 && validCurrentPage < totalPages) {
        setCurrentPage(p => p + 1);
        setActiveItemIndex(0);
        setTimeout(() => focusDictionaryRow(0), 100);
      } else {
        focusDictionaryRow(index + 1);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (index === 0 && validCurrentPage > 1) {
        setCurrentPage(p => p - 1);
        const lastIdx = effectivePageSize - 1;
        setActiveItemIndex(lastIdx);
        setTimeout(() => focusDictionaryRow(lastIdx), 100);
      } else {
        focusDictionaryRow(index - 1);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        focusDictionaryRow(index - 1);
      } else {
        if (index === items.length - 1 && validCurrentPage < totalPages) {
          setCurrentPage(p => p + 1);
          setActiveItemIndex(0);
          setTimeout(() => focusDictionaryRow(0), 100);
        } else {
          focusDictionaryRow(index + 1);
        }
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

  useEffect(() => {
    inputRefs.current = [];
  }, [validCurrentPage, pageSize]);

  // Global Ctrl+S shortcut to save all dirty items
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        if (hasUnsavedChanges && !savingAll) {
          handleSaveAll();
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [hasUnsavedChanges, savingAll, items]);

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
  const handleDescriptionChange = (id, value) => {
    const upperValue = String(value || '').toUpperCase();
    const orig = originalItems.find(o => o.id === id);
    setItems(prev => prev.map(item => {
      if (item.id !== id) return item;
      const isDirty = orig ? (upperValue !== orig.customer_description || item.option_type !== orig.option_type) : true;
      return { ...item, customer_description: upperValue, _isDirty: isDirty };
    }));
  };

  // Handle inline type change
  const handleTypeChange = (id, value) => {
    const orig = originalItems.find(o => o.id === id);
    setItems(prev => prev.map(item => {
      if (item.id !== id) return item;
      const isDirty = orig ? (item.customer_description !== orig.customer_description || value !== orig.option_type) : true;
      return { ...item, option_type: value, _isDirty: isDirty };
    }));
  };

  // Save all changed items at once
  const handleSaveAll = async () => {
    const dirty = items.filter(i => i._isDirty);
    if (dirty.length === 0) return;

    try {
      setSavingAll(true);

      // Save all modified rules concurrently using individual update calls
      await Promise.all(
        dirty.map(item =>
          api.updateDictionaryItem(item.id, {
            customer_description: item.customer_description,
            option_type: item.option_type
          })
        )
      );

      const savedIds = new Set(dirty.map(d => d.id));
      setItems(prev => prev.map(i => savedIds.has(i.id) ? { ...i, _isDirty: false } : i));
      setOriginalItems(prev => prev.map(o => {
        const updated = dirty.find(d => d.id === o.id);
        return updated ? { ...o, customer_description: updated.customer_description, option_type: updated.option_type } : o;
      }));

      // Refresh dictionary stats to reflect newly saved categories in the top pills
      try {
        const statsRes = await api.getDictionary({ limit: 1 });
        if (statsRes?.stats) {
          setStats(statsRes.stats);
        }
      } catch (e) { }

      if (showToast) {
        showToast({
          type: 'success',
          title: 'All Changes Saved',
          message: `Successfully saved ${dirty.length} dictionary rule(s).`
        });
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Save Failed',
          message: err.message || 'Could not save dictionary rules'
        });
      }
    } finally {
      setSavingAll(false);
    }
  };

  // Open single-rule delete warning modal
  const handleDeleteItem = (item) => {
    if (!item) return;
    setDeletingItem(item);
    setDeleteConfirmInput('');
  };

  // Confirm single-rule delete after exact Option Code match
  const handleConfirmDeleteItem = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!deletingItem) return;
    const expectedCode = String(deletingItem.option_code || '').trim();
    if (deleteConfirmInput.trim() !== expectedCode) return;

    try {
      setDeletingSingle(true);
      const res = await api.deleteDictionaryItem(deletingItem.id);
      if (res.success) {
        const deletedCode = deletingItem.option_code;
        const deletedVal = deletingItem.option_value;
        setItems(prev => prev.filter(i => i.id !== deletingItem.id));
        setOriginalItems(prev => prev.filter(i => i.id !== deletingItem.id));
        setSelectedIds(prev => {
          const next = new Set(prev);
          next.delete(deletingItem.id);
          return next;
        });
        setDeletingItem(null);
        setDeleteConfirmInput('');
        loadDictionary();
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Rule Deleted',
            message: `Deleted rule for ${deletedCode} - ${deletedVal}`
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
    } finally {
      setDeletingSingle(false);
    }
  };

  // Sync all dictionary descriptions to vehicle specifications
  const handleSyncToVehicles = async () => {
    if (!window.confirm('Sync dictionary rules to ALL vehicle specifications in the database? This updates matching Option Code + Option Value pairs across all vehicles with their dictionary description and option type.')) {
      return;
    }
    try {
      setSyncing(true);
      const res = await api.syncDictionaryToSpecs();
      if (res.success) {
        await loadDictionary();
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
            {canEdit && (
              <button
                type="button"
                onClick={handleSaveAll}
                disabled={savingAll || !hasUnsavedChanges}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  hasUnsavedChanges
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-950/40 ring-2 ring-emerald-500/40 animate-pulse'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
                }`}
                title={hasUnsavedChanges ? `Save ${dirtyItems.length} unsaved dictionary rule changes (Ctrl+S)` : 'No unsaved changes'}
              >
                {savingAll ? (
                  <>
                    <RefreshCw size={13} className="animate-spin text-white" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save size={13} />
                    <span>Save All Changes</span>
                    {hasUnsavedChanges && (
                      <span className="w-2 h-2 rounded-full bg-white animate-ping ml-0.5" />
                    )}
                  </>
                )}
              </button>
            )}

            {canEdit && (
              <button
                onClick={() => setShowAddModal(true)}
                className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition-all shadow-md shadow-purple-900/30 flex items-center gap-1.5 active:scale-95"
              >
                <PlusCircle size={14} />
                <span>Add New Rule</span>
              </button>
            )}

            {canEdit && (
              <button
                onClick={handleSyncToVehicles}
                disabled={syncing}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50"
                title="Apply dictionary descriptions to all matching vehicle specs in the database"
              >
                <RefreshCw size={13} className={syncing ? 'animate-spin text-purple-400' : 'text-slate-400'} />
                <span>{syncing ? 'Syncing...' : 'Sync to Vehicles'}</span>
              </button>
            )}

            {!canEdit && (
              <span className="text-xs font-bold text-slate-400 bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-700">
                Sales View (Read Only)
              </span>
            )}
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
              Showing <strong className="text-white">{totalDictionaryItems === 0 ? 0 : startIndex + 1}–{endIndex}</strong> of{' '}
              <strong className="text-white">{totalDictionaryItems}</strong> matching dictionary rules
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
            {canDelete && selectedIds.size > 0 && (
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
            <thead className="bg-slate-900/90 text-slate-400 text-[11px] uppercase tracking-wider  z-10 border-b border-slate-800">
              <tr>
                {canDelete && (
                  <th className="py-3 px-3 w-10 text-center shrink-0">
                    <input
                      type="checkbox"
                      checked={isAllCurrentPageSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = isSomeCurrentPageSelected;
                      }}
                      onChange={toggleSelectAll}
                      title={isAllCurrentPageSelected ? "Deselect Page" : "Select Page"}
                      className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-purple-600 focus:ring-purple-500 accent-purple-600 cursor-pointer"
                    />
                  </th>
                )}
                <th className="py-3 px-3 w-12 text-center shrink-0">Sr #</th>
                <th className="py-3 px-4 w-44 min-w-[140px] text-emerald-400">Option Code</th>
                <th className="py-3 px-4 w-48 min-w-[160px] max-w-[220px] text-slate-200">Option Value</th>
                <th className="py-3 px-4 min-w-[320px] text-teal-300">Specification Details (Customer)</th>
                <th className="py-3 px-4 w-36 min-w-[135px] text-center whitespace-nowrap">Option Type</th>
                <th className="py-3 px-3 w-24 text-center shrink-0">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={canDelete ? 7 : 6} className="py-12 text-center text-slate-400 space-y-2">
                    <p className="font-semibold text-slate-300">No dictionary rules found.</p>
                    <p className="text-xs">Add a new rule or fetch and edit options from Model Specification Master.</p>
                  </td>
                </tr>
              ) : (
                items.map((item, idx) => {
                  const isActive = activeItemIndex === idx;
                  const serialNum = startIndex + idx + 1;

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
                      {canDelete && (
                        <td className="py-2.5 px-3 text-center shrink-0">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(item.id)}
                            onChange={() => toggleSelectItem(item.id)}
                            className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-purple-600 focus:ring-purple-500 accent-purple-600 cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="py-2.5 px-3 text-center text-slate-400 font-mono text-[11px] shrink-0">
                        <div className="flex items-center justify-center gap-1.5">
                          {isActive && (
                            <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse shrink-0" />
                          )}
                          <span>{serialNum}</span>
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
                          readOnly={!canEdit}
                          onFocus={() => setActiveItemIndex(idx)}
                          onKeyDown={(e) => handleDictionaryInputKeyDown(e, idx)}
                          onChange={(e) => canEdit && handleDescriptionChange(item.id, e.target.value.toUpperCase())}
                          className={`w-full bg-slate-900 border rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none font-medium uppercase transition-all ${
                            !canEdit
                              ? 'border-slate-800 cursor-default opacity-85'
                              : isActive
                              ? 'border-purple-500 ring-1 ring-purple-500/40 bg-slate-900/90'
                              : 'border-slate-700/80 focus:border-purple-500'
                          }`}
                        />
                      </td>
                      <td className="py-2.5 px-4 w-36 min-w-[135px] shrink-0">
                        <select
                          value={item.option_type || 'N/A'}
                          disabled={!canEdit}
                          onFocus={() => setActiveItemIndex(idx)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              focusDictionaryRow(idx + 1);
                            }
                          }}
                          onChange={(e) => canEdit && handleTypeChange(item.id, e.target.value)}
                          className={`w-full min-w-[120px] border rounded-lg px-2.5 py-1.5 text-xs font-semibold focus:outline-none transition-colors ${!canEdit ? 'cursor-default opacity-85 ' : ''}${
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
                      <div className="flex items-center justify-center gap-1.5">
                        {canDelete ? (
                          <button
                            onClick={() => handleDeleteItem(item)}
                            title="Delete Rule"
                            className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-red-500/10 transition-colors cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        ) : (
                          <span className="text-slate-600 text-xs">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
            </tbody>
          </table>
        </div>

        {/* Pagination Toolbar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-800/80 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <span>
              Showing <strong className="text-slate-200">{totalDictionaryItems === 0 ? 0 : startIndex + 1}</strong> to{' '}
              <strong className="text-slate-200">{endIndex}</strong> of{' '}
              <strong className="text-slate-200">{totalDictionaryItems}</strong> rules
            </span>
            {totalPages > 1 && (
              <span className="text-slate-500 hidden sm:inline">
                (Page <strong className="text-purple-400">{validCurrentPage}</strong> of{' '}
                <strong className="text-slate-300">{totalPages}</strong>)
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0 flex-wrap sm:flex-nowrap">
            {/* Rows per page selector */}
            <div className="flex items-center gap-1.5 text-slate-400">
              <span className="text-[11px]">Rows per page:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  const val = e.target.value === 'all' ? 'all' : Number(e.target.value);
                  setPageSize(val);
                  setCurrentPage(1);
                }}
                className="bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-purple-500 font-semibold cursor-pointer"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={200}>200</option>
                <option value="all">All</option>
              </select>
            </div>

            {/* Page navigation buttons */}
            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCurrentPage(1)}
                  disabled={validCurrentPage === 1}
                  className="p-1 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  title="First Page"
                >
                  <ChevronsLeft size={15} />
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={validCurrentPage === 1}
                  className="p-1 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  title="Previous Page"
                >
                  <ChevronLeft size={15} />
                </button>

                {/* Page numbers & Jump buttons */}
                <div className="flex items-center gap-1 px-1">
                  {getPageItems(validCurrentPage, totalPages).map((item, idx) => {
                    if (item.type === 'jump-backward') {
                      return (
                        <button
                          key={`jump-back-${idx}`}
                          type="button"
                          onClick={() => setCurrentPage(item.value)}
                          title={`Jump 5 pages back to page ${item.value}`}
                          className="group relative min-w-[28px] h-7 px-1 rounded-lg text-xs font-bold transition-all border border-slate-700/80 bg-slate-900 hover:bg-purple-950/40 hover:border-purple-500/60 text-slate-400 hover:text-purple-300 flex items-center justify-center cursor-pointer"
                        >
                          <span className="group-hover:hidden tracking-widest text-[11px]">...</span>
                          <span className="hidden group-hover:inline text-[11px] font-mono font-bold">«</span>
                        </button>
                      );
                    }
                    if (item.type === 'jump-forward') {
                      return (
                        <button
                          key={`jump-fwd-${idx}`}
                          type="button"
                          onClick={() => setCurrentPage(item.value)}
                          title={`Jump 5 pages forward to page ${item.value}`}
                          className="group relative min-w-[28px] h-7 px-1 rounded-lg text-xs font-bold transition-all border border-slate-700/80 bg-slate-900 hover:bg-purple-950/40 hover:border-purple-500/60 text-slate-400 hover:text-purple-300 flex items-center justify-center cursor-pointer"
                        >
                          <span className="group-hover:hidden tracking-widest text-[11px]">...</span>
                          <span className="hidden group-hover:inline text-[11px] font-mono font-bold">»</span>
                        </button>
                      );
                    }
                    const isCur = item.value === validCurrentPage;
                    return (
                      <button
                        key={`page-${item.value}`}
                        type="button"
                        onClick={() => setCurrentPage(item.value)}
                        className={`min-w-[28px] h-7 px-1.5 rounded-lg text-xs font-bold transition-all border ${
                          isCur
                            ? 'bg-purple-600 border-purple-500 text-white shadow-md shadow-purple-950/40'
                            : 'bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-300'
                        }`}
                      >
                        {item.value}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={validCurrentPage === totalPages}
                  className="p-1 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  title="Next Page"
                >
                  <ChevronRight size={15} />
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={validCurrentPage === totalPages}
                  className="p-1 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  title="Last Page"
                >
                  <ChevronsRight size={15} />
                </button>

                {/* Direct Page Jump Input */}
                <div className="hidden sm:flex items-center gap-1.5 text-slate-400 pl-1.5 border-l border-slate-800">
                  <span className="text-[11px]">Go to:</span>
                  <input
                    type="number"
                    min={1}
                    max={totalPages}
                    placeholder={validCurrentPage}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const val = parseInt(e.target.value, 10);
                        if (!isNaN(val) && val >= 1 && val <= totalPages) {
                          setCurrentPage(val);
                          e.target.value = '';
                        }
                      }
                    }}
                    className="w-12 bg-slate-900 border border-slate-700/80 rounded-lg px-1.5 py-1 text-xs text-center text-slate-200 focus:outline-none focus:border-purple-500 font-semibold"
                    title="Type a page number and press Enter to jump"
                  />
                </div>
              </div>
            )}
          </div>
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

      {/* Single Rule Delete Confirmation Modal (Warning + Type/Paste Option Code) */}
      {canDelete && deletingItem && typeof document !== 'undefined' && createPortal(
        (() => {
          const expectedCode = String(deletingItem.option_code || '').trim();
          const isExactMatch = deleteConfirmInput.trim() === expectedCode;
          return (
            <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
              <form
                onSubmit={handleConfirmDeleteItem}
                className="bg-white dark:bg-slate-900 max-w-md w-full rounded-2xl p-5 sm:p-6 shadow-2xl border border-rose-200 dark:border-rose-500/40 space-y-4 animate-in zoom-in-95"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
                    <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center shrink-0">
                      <AlertCircle size={20} className="text-rose-600 dark:text-rose-400" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">Delete Dictionary Rule</h3>
                      <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold">Shared Across All Vehicles</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDeletingItem(null);
                      setDeleteConfirmInput('');
                    }}
                    disabled={deletingSingle}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="text-xs text-rose-900 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 rounded-xl p-3.5 leading-relaxed font-medium">
                  <strong>Warning:</strong> This rule applies across <strong>all matching vehicles</strong> in the database. Are you sure you want to permanently delete it?
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Option Code to Confirm
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (navigator.clipboard && navigator.clipboard.writeText) {
                          navigator.clipboard.writeText(expectedCode).catch(() => {});
                        }
                      }}
                      className="text-[10px] font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 cursor-pointer"
                      title="Copy Option Code"
                    >
                      <Copy size={11} />
                      <span>Copy</span>
                    </button>
                  </div>
                  <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400 select-all break-words">
                    {expectedCode}
                  </div>
                  <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 break-words">
                    Value: {deletingItem.option_value}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Type or paste <span className="font-mono text-rose-600 dark:text-rose-400 select-all">{expectedCode}</span> to confirm deletion:
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={deleteConfirmInput}
                    onChange={(e) => setDeleteConfirmInput(e.target.value)}
                    placeholder={expectedCode}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-rose-500 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setDeletingItem(null);
                      setDeleteConfirmInput('');
                    }}
                    disabled={deletingSingle}
                    className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold border border-slate-300 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={deletingSingle || !isExactMatch}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 !text-white text-xs font-bold transition-all shadow-md shadow-rose-900/30 flex items-center gap-1.5 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    style={{ color: '#ffffff' }}
                  >
                    <Trash2 size={13} className={deletingSingle ? 'animate-spin' : ''} style={{ color: '#ffffff' }} />
                    <span style={{ color: '#ffffff' }}>{deletingSingle ? 'Deleting...' : 'Delete Rule'}</span>
                  </button>
                </div>
              </form>
            </div>
          );
        })(),
        document.body
      )}

      {/* Bulk Delete Selected Modal */}
      {canDelete && showBulkDeleteModal && typeof document !== 'undefined' && createPortal(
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
              <strong>Warning:</strong> These rules apply across <strong>all matching vehicles</strong>. Are you sure you want to permanently delete <strong className="text-rose-600 dark:text-rose-400 font-bold">{selectedIds.size}</strong> selected dictionary rule{selectedIds.size > 1 ? 's' : ''}? This action cannot be undone.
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
      {canDelete && showDeleteAllModal && typeof document !== 'undefined' && createPortal(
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
