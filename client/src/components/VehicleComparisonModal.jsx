import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Save,
  CheckCircle2,
  AlertTriangle,
  Search,
  Filter,
  Layers,
  Sparkles,
  Car,
  Tag,
  SlidersHorizontal,
  RefreshCw,
  Check,
  ChevronDown,
  Maximize2,
  Minimize2,
  FileSpreadsheet
} from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext';

const OPTION_TYPES = ['Exterior', 'Interior', 'Safety', 'Audio', 'Technical', 'N/A'];
const FILTER_OPTION_TYPES = ['All', 'Exterior', 'Interior', 'Safety', 'Audio', 'Technical', 'N/A', 'Unassigned'];

// Distinct badge styling for each compared vehicle (Car 1 to Car 4)
const VEHICLE_THEMES = [
  {
    badge: 'bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-500/40',
    dot: 'bg-blue-600 dark:bg-blue-400',
    name: 'Car 1',
  },
  {
    badge: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40',
    dot: 'bg-amber-600 dark:bg-amber-400',
    name: 'Car 2',
  },
  {
    badge: 'bg-purple-100 text-purple-900 border-purple-300 dark:bg-purple-500/20 dark:text-purple-300 dark:border-purple-500/40',
    dot: 'bg-purple-600 dark:bg-purple-400',
    name: 'Car 3',
  },
  {
    badge: 'bg-cyan-100 text-cyan-900 border-cyan-300 dark:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-500/40',
    dot: 'bg-cyan-600 dark:bg-cyan-400',
    name: 'Car 4',
  },
];

export default function VehicleComparisonModal({
  isOpen,
  onClose,
  selectedVehicleIds = [],
  allSelectedVehicleIds = [],
  onSaveSuccess,
  showToast,
}) {
  const { canEdit } = useAuth();
  const [loading, setLoading] = useState(false);
  const [vehicles, setVehicles] = useState([]);
  const [specs, setSpecs] = useState([]);
  const [initialSpecs, setInitialSpecs] = useState([]);
  const [saveLoading, setSaveLoading] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Filters inside modal
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'same' | 'different' | 'highlighted'
  const [typeFilter, setTypeFilter] = useState('All');
  const [syncDictionary, setSyncDictionary] = useState(true);
  const [isFullView, setIsFullView] = useState(false); // Full view / maximize modal toggle

  const handleExportExcel = async () => {
    const idsToExport = allSelectedVehicleIds && allSelectedVehicleIds.length > 0
      ? allSelectedVehicleIds
      : selectedVehicleIds;

    if (!idsToExport || idsToExport.length === 0) {
      if (showToast) {
        showToast({
          type: 'warning',
          title: 'No Vehicles Selected',
          message: 'No vehicles are selected for Excel export.',
        });
      }
      return;
    }

    try {
      setExportingExcel(true);
      const blob = await api.exportMatrixExcel(idsToExport);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const baseName = baseModelPrefix || 'Vehicles';
      a.download = `${baseName}_Comparison_Matrix_${idsToExport.length}_Cars_${Date.now()}.xlsx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      if (showToast) {
        showToast({
          type: 'success',
          title: 'Excel Export Complete',
          message: `Successfully exported specifications matrix for ${idsToExport.length} vehicle${idsToExport.length > 1 ? 's' : ''} to Excel.`,
        });
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Export Failed',
          message: err.message || 'Failed to export Excel matrix.',
        });
      }
    } finally {
      setExportingExcel(false);
    }
  };

  // Load comparison specifications whenever modal opens
  useEffect(() => {
    if (!isOpen || !selectedVehicleIds || selectedVehicleIds.length < 2) return;

    let isMounted = true;
    const fetchComparisonData = async () => {
      try {
        setLoading(true);
        const res = await api.compareVehiclesSpecs(selectedVehicleIds);
        if (res.success && isMounted) {
          setVehicles(res.vehicles || []);
          const loadedSpecs = (res.specifications || []).map((s) => ({
            ...s,
            customer_description: (s.customer_description || `${s.option_code} - ${s.option_value}`).trim().toUpperCase(),
            option_type: s.option_type || 'N/A',
            is_highlighted: Boolean(s.is_highlighted),
          }));
          setSpecs(loadedSpecs);
          setInitialSpecs(JSON.parse(JSON.stringify(loadedSpecs)));
        }
      } catch (err) {
        if (showToast) {
          showToast({
            type: 'error',
            title: 'Failed to load comparison',
            message: err.message || 'Could not fetch specifications for selected vehicles.',
          });
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchComparisonData();

    return () => {
      isMounted = false;
    };
  }, [isOpen, JSON.stringify(selectedVehicleIds)]);

  // Track dirty changes by item ID
  const dirtyItemsMap = useMemo(() => {
    const dirty = new Map();
    const initialMap = new Map(initialSpecs.map((s) => [s.id, s]));

    for (const spec of specs) {
      const orig = initialMap.get(spec.id);
      if (!orig) continue;

      const isChanged =
        spec.customer_description !== orig.customer_description ||
        spec.option_type !== orig.option_type ||
        spec.is_highlighted !== orig.is_highlighted;

      if (isChanged) {
        dirty.set(spec.id, spec);
      }
    }
    return dirty;
  }, [specs, initialSpecs]);

  const hasDirtyChanges = dirtyItemsMap.size > 0;

  // Active Base Model prefix (part before '-')
  const baseModelPrefix = useMemo(() => {
    if (!vehicles || vehicles.length === 0) return '';
    const v = vehicles[0];
    return v.katashiki && v.katashiki.includes('-')
      ? v.katashiki.split('-')[0].trim()
      : (v.katashiki || '').trim();
  }, [vehicles]);

  // Active Model Year of the compared vehicles
  const comparisonModelYear = useMemo(() => {
    if (!vehicles || vehicles.length === 0) return null;
    return vehicles[0]?.model_year ? String(vehicles[0].model_year).trim() : null;
  }, [vehicles]);

  // Group specs by option_code
  const groupedMatrix = useMemo(() => {
    if (!specs || specs.length === 0) return [];

    const map = new Map();
    for (const item of specs) {
      if (!map.has(item.option_code)) {
        map.set(item.option_code, []);
      }
      map.get(item.option_code).push(item);
    }

    const groups = [];
    for (const [code, items] of map.entries()) {
      // Collect unique option_values for this code
      const uniqueVals = Array.from(new Set(items.map((i) => (i.option_value || '').trim())));

      // Are all vehicles present and sharing the exact same value?
      const allCarsHaveIt = vehicles.length > 0 && vehicles.every((v) => items.some((i) => String(i.vehicle_model_id) === String(v.id)));
      const isSame = allCarsHaveIt && uniqueVals.length === 1;

      // Group items by option_value
      const valueGroups = [];
      for (const val of uniqueVals) {
        const valItems = items.filter((i) => (i.option_value || '').trim() === val);
        const equippedVehicleIds = valItems.map((i) => i.vehicle_model_id);
        const isHighlighted = valItems.some((i) => i.is_highlighted);
        const description = valItems[0]?.customer_description || `${code} - ${val}`;

        valueGroups.push({
          option_value: val,
          items: valItems,
          equippedVehicleIds,
          isHighlighted,
          description,
        });
      }

      if (valueGroups.length === 0) {
        valueGroups.push({
          option_value: '',
          items: items,
          equippedVehicleIds: items.map((i) => i.vehicle_model_id),
          isHighlighted: items.some((i) => i.is_highlighted),
          description: items[0]?.customer_description || `${code}`,
        });
      }

      // Check which vehicles don't have this option at all
      const missingVehicles = vehicles.filter(
        (v) => !items.some((i) => String(i.vehicle_model_id) === String(v.id))
      );

      // Common option_type for the option_code across compared vehicles
      const commonType =
        items.find((i) => i.option_type && i.option_type !== 'N/A' && i.option_type !== 'Unassigned')?.option_type ||
        items[0]?.option_type ||
        'N/A';
      const isAnyHighlighted = items.some((i) => i.is_highlighted);

      groups.push({
        option_code: code,
        isSame,
        commonType,
        uniqueValuesCount: uniqueVals.length,
        valueGroups,
        missingVehicles,
        isAnyHighlighted,
        items,
      });
    }

    return groups.sort((a, b) => a.option_code.localeCompare(b.option_code));
  }, [specs, vehicles]);

  // Tab counts
  const totalCount = groupedMatrix.length;
  const sameCount = groupedMatrix.filter((g) => g.isSame).length;
  const diffCount = groupedMatrix.filter((g) => !g.isSame).length;
  const highlightedCount = groupedMatrix.filter((g) => g.isAnyHighlighted).length;

  // Option Type counts
  const getTypeCount = (t) => {
    let base = groupedMatrix;
    if (activeTab === 'same') base = base.filter((g) => g.isSame);
    else if (activeTab === 'different') base = base.filter((g) => !g.isSame);
    else if (activeTab === 'highlighted') base = base.filter((g) => g.isAnyHighlighted);

    if (t === 'All') return base.length;
    if (t === 'Unassigned') {
      return base.filter(
        (g) => !g.commonType || g.commonType === 'N/A' || g.commonType === 'Unassigned' || g.commonType.trim() === ''
      ).length;
    }
    if (t === 'N/A') {
      return base.filter(
        (g) => !g.commonType || g.commonType === 'N/A' || g.commonType.trim() === ''
      ).length;
    }
    return base.filter((g) => g.commonType === t).length;
  };

  // Filtered matrix based on search text, active tab, and typeFilter
  const filteredMatrix = useMemo(() => {
    let result = groupedMatrix;

    if (activeTab === 'same') {
      result = result.filter((g) => g.isSame);
    } else if (activeTab === 'different') {
      result = result.filter((g) => !g.isSame);
    } else if (activeTab === 'highlighted') {
      result = result.filter((g) => g.isAnyHighlighted);
    }

    if (typeFilter && typeFilter !== 'All') {
      if (typeFilter === 'Unassigned') {
        result = result.filter(
          (g) => !g.commonType || g.commonType === 'N/A' || g.commonType === 'Unassigned' || g.commonType.trim() === ''
        );
      } else if (typeFilter === 'N/A') {
        result = result.filter(
          (g) => !g.commonType || g.commonType === 'N/A' || g.commonType.trim() === ''
        );
      } else {
        result = result.filter((g) => g.commonType === typeFilter);
      }
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter((g) => {
        if (g.option_code.toLowerCase().includes(q)) return true;
        if (g.commonType.toLowerCase().includes(q)) return true;
        return g.valueGroups.some(
          (vg) =>
            vg.option_value.toLowerCase().includes(q) ||
            vg.description.toLowerCase().includes(q)
        );
      });
    }

    return result;
  }, [groupedMatrix, activeTab, typeFilter, search]);

  // Handlers for updating in-memory matrix (NO auto-save, manual save only)

  // Safe vehicle theme retriever preventing any out-of-bounds or negative index crashes
  const getVehicleTheme = (idx) => {
    const safeIdx = Math.max(0, idx !== undefined && !isNaN(idx) ? idx : 0);
    return VEHICLE_THEMES[safeIdx % VEHICLE_THEMES.length] || VEHICLE_THEMES[0];
  };

  // Get vehicle chip label: Material Code + SFX if material code entered; otherwise Car N + SFX
  const getVehicleChipLabel = (v, idx) => {
    const safeIdx = Math.max(0, idx !== undefined && !isNaN(idx) ? idx : 0);
    const theme = getVehicleTheme(safeIdx);
    if (!v) return theme.name;
    const sfxPart = v.sfx ? ` [${v.sfx}]` : '';
    if (v.material_no && String(v.material_no).trim() !== '') {
      return `${v.material_no.trim()}${sfxPart}`;
    }
    return `${theme.name}${sfxPart}`;
  };

  // 1. Update Option Type for an entire option_code (Single dropdown for all variants)
  const handleUpdateOptionType = (optionCode, newType) => {
    setSpecs((prev) =>
      prev.map((item) =>
        item.option_code === optionCode ? { ...item, option_type: newType } : item
      )
    );
  };

  // 2. Update Customer Description for a specific option_code + option_value
  const handleUpdateDescription = (optionCode, optionValue, newDesc) => {
    const upper = newDesc.toUpperCase();
    setSpecs((prev) =>
      prev.map((item) => {
        if (
          item.option_code === optionCode &&
          (item.option_value || '').trim() === (optionValue || '').trim()
        ) {
          return { ...item, customer_description: upper };
        }
        return item;
      })
    );
  };

  // 3. Toggle highlight for a specific option_code + option_value
  const handleToggleHighlight = (optionCode, optionValue, checked) => {
    setSpecs((prev) =>
      prev.map((item) => {
        if (
          item.option_code === optionCode &&
          (item.option_value || '').trim() === (optionValue || '').trim()
        ) {
          return { ...item, is_highlighted: checked };
        }
        return item;
      })
    );
  };

  // 4. Manual Save All Changes
  const handleSaveAll = async () => {
    if (!hasDirtyChanges) return;

    try {
      setSaveLoading(true);
      const updates = Array.from(dirtyItemsMap.values()).map((item) => ({
        id: item.id,
        vehicle_model_id: item.vehicle_model_id,
        option_code: item.option_code,
        option_value: item.option_value,
        customer_description: item.customer_description,
        option_type: item.option_type,
        is_highlighted: item.is_highlighted ? 1 : 0,
      }));

      const res = await api.saveCompareSpecs({
        updates,
        syncDictionary,
      });

      if (res.success) {
        setInitialSpecs(JSON.parse(JSON.stringify(specs)));
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Batch Specs Saved',
            message: `Successfully updated ${updates.length} specifications across the ${vehicles.length} compared vehicles.`,
          });
        }
        if (onSaveSuccess) onSaveSuccess();
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Save Failed',
          message: err.message || 'Failed to save batch specification changes.',
        });
      }
    } finally {
      setSaveLoading(false);
    }
  };

  // Handle modal close with unsaved changes prompt
  const handleAttemptClose = () => {
    if (hasDirtyChanges) {
      const confirmDiscard = window.confirm(
        `You have ${dirtyItemsMap.size} unsaved change(s) in this comparison matrix.\n\nAre you sure you want to discard them and close?`
      );
      if (!confirmDiscard) return;
    }
    onClose();
  };

  if (!isOpen) return null;

  return typeof document !== 'undefined'
    ? createPortal(
        <div
          className={`fixed inset-0 z-[9990] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center ${
            isFullView ? 'p-0' : 'p-2 sm:p-4'
          } animate-in fade-in transition-all duration-200`}
        >
          <div
            className={`bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700/80 flex flex-col shadow-2xl overflow-hidden transition-all duration-200 ${
              isFullView
                ? 'w-full h-full rounded-none border-0'
                : 'rounded-2xl w-full max-w-7xl h-[92vh]'
            }`}
          >
            {/* 1. Modal Header */}
            <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                  <SlidersHorizontal size={15} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white tracking-wide truncate">
                      Multi-Vehicle Specification Matrix Comparison
                    </h2>
                    {baseModelPrefix && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-teal-100 text-teal-800 border border-teal-300 dark:bg-teal-500/20 dark:text-teal-300 dark:border-teal-500/40">
                        Base: {baseModelPrefix}
                      </span>
                    )}
                    {comparisonModelYear && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-indigo-100 text-indigo-800 border border-indigo-300 dark:bg-indigo-500/20 dark:text-indigo-300 dark:border-indigo-500/40">
                        MY: {comparisonModelYear}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40">
                      {vehicles.length} Trims
                    </span>
                    {hasDirtyChanges && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40 animate-pulse">
                        {dirtyItemsMap.size} Unsaved Change{dirtyItemsMap.size > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Action Buttons: Export Excel, Full View Toggle & Close */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={exportingExcel}
                  className="px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500 shadow-emerald-950/40 cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  title={`Export Excel specifications matrix (${allSelectedVehicleIds?.length > selectedVehicleIds.length ? allSelectedVehicleIds.length : selectedVehicleIds.length} vehicle(s))`}
                >
                  <FileSpreadsheet size={13} className={exportingExcel ? 'animate-spin' : ''} />
                  <span>
                    {exportingExcel
                      ? 'Exporting...'
                      : allSelectedVehicleIds?.length > selectedVehicleIds.length
                      ? `Export Excel (${allSelectedVehicleIds.length})`
                      : 'Export Excel'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsFullView(!isFullView)}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm ${
                    isFullView
                      ? 'bg-emerald-600/30 border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/40 ring-1 ring-emerald-500/40'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-950 border-slate-300 dark:bg-slate-800/80 dark:hover:bg-slate-700 dark:text-slate-300 dark:hover:text-white dark:border-slate-700'
                  }`}
                  title={isFullView ? 'Exit Full View (restore modal size)' : 'Expand to Full View (fill screen)'}
                >
                  {isFullView ? (
                    <>
                      <Minimize2 size={13} />
                      <span>Exit Full View</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 size={13} />
                      <span>Full View</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleAttemptClose}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 dark:text-slate-400 dark:hover:text-white dark:bg-slate-800/80 dark:hover:bg-slate-700 dark:border-slate-700 transition-colors"
                  title="Close modal"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* 2. Compared Vehicles Bar (Car 1 to Car 4 Badges) */}
            <div className="px-4 py-1.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center gap-2 shrink-0">
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1 mr-1">
                <Car size={12} className="text-emerald-600 dark:text-emerald-400" />
                Comparing:
              </span>
              {vehicles.map((v, idx) => {
                const theme = VEHICLE_THEMES[idx % VEHICLE_THEMES.length];
                const sfxPart = v.sfx ? ` • SFX: ${v.sfx}` : '';
                const myPart = v.model_year ? ` • MY: ${v.model_year}` : '';
                const hasMat = v.material_no && String(v.material_no).trim() !== '';
                const label = hasMat ? v.material_no.trim() : theme.name;

                return (
                  <div
                    key={v.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${theme.badge} shadow-sm`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${theme.dot}`} />
                    <span className="font-bold">{label}:</span>
                    <span className="font-mono text-slate-900 dark:text-white font-bold">{v.katashiki}</span>
                    <span className="text-[10px] opacity-80">{sfxPart}</span>
                    {myPart && (
                      <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 opacity-90">
                        {myPart}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 3. Filter Controls & Search Bar */}
            <div className="px-4 py-2 bg-slate-100/80 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-col gap-2 shrink-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                {/* Filter Tabs */}
                <div className="flex items-center gap-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setActiveTab('all')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${
                      activeTab === 'all'
                        ? 'bg-slate-900 text-white dark:bg-emerald-600 shadow-md'
                        : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700/60 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Layers size={12} />
                    <span>All ({totalCount})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('same')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${
                      activeTab === 'same'
                        ? 'bg-emerald-600 text-white shadow-md shadow-emerald-900/30'
                        : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50 dark:border-emerald-500/40'
                    }`}
                  >
                    <CheckCircle2 size={12} className="text-emerald-600 dark:text-emerald-400" />
                    <span>Identical ({sameCount})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('different')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${
                      activeTab === 'different'
                        ? 'bg-rose-600 text-white shadow-md shadow-rose-900/30'
                        : 'bg-rose-50 text-rose-800 hover:bg-rose-100 border border-rose-300 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/50 dark:border-rose-500/40'
                    }`}
                  >
                    <AlertTriangle size={12} className="text-rose-600 dark:text-rose-400" />
                    <span>Variations ({diffCount})</span>
                  </button>

                  {highlightedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('highlighted')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${
                        activeTab === 'highlighted'
                          ? 'bg-amber-600 text-white shadow-md shadow-amber-900/30'
                          : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-900/50 dark:border-amber-500/40'
                      }`}
                    >
                      <Sparkles size={12} className="text-amber-600 dark:text-amber-400" />
                      <span>Highlighted ({highlightedCount})</span>
                    </button>
                  )}
                </div>

                {/* Search Box */}
                <div className="relative w-full sm:w-64">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-400"
                  />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter Code, Value, Description..."
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700/80 focus:border-emerald-500 rounded-lg pl-8 pr-2.5 py-0.5 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition-colors h-7"
                  />
                </div>
              </div>

              {/* Option Type Filter Pills Bar (Common Option Type across compared vehicles) */}
              <div className="flex items-center gap-2 overflow-x-auto pt-1.5 border-t border-slate-200/80 dark:border-slate-800/80">
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1">
                  <Tag size={11} className="text-emerald-500 dark:text-emerald-400" />
                  <span>Option Type:</span>
                </span>
                <div className="flex items-center rounded-xl bg-slate-950 p-1 border border-slate-800 text-[11px] overflow-x-auto">
                  {FILTER_OPTION_TYPES.map((t) => {
                    const count = getTypeCount(t);
                    const isSelected = typeFilter === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTypeFilter(t)}
                        className={`px-3 py-1 rounded-lg font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-600 text-white font-bold shadow-sm'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <span>{t}</span>
                        <span
                          className={`text-[10px] font-mono ${
                            isSelected ? 'text-emerald-100 font-bold' : 'text-slate-500 font-medium'
                          }`}
                        >
                          ({count})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 4. Matrix Rows Container */}
            <div className="flex-1 overflow-y-auto px-3 py-1 space-y-1 bg-slate-50 dark:bg-slate-950/40">
              {/* Sticky Table Column Header */}
              <div className="sticky top-0 z-10 -mx-3 px-3 py-1.5 bg-slate-100/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
                <div className="w-44 sm:w-52 shrink-0 text-emerald-700 dark:text-emerald-400">Option Code</div>
                <div className="w-52 sm:w-60 shrink-0 text-slate-700 dark:text-slate-300">Option Value & Trim / Mat. No</div>
                <div className="flex-1 min-w-[200px] text-teal-700 dark:text-teal-300">Customer Specification (PDF Spec Sheet)</div>
                <div className="w-28 shrink-0 text-center">Option Type</div>
                <div className="w-14 shrink-0 text-center text-amber-700 dark:text-amber-400">Highlight</div>
              </div>

              {loading ? (
                <div className="h-64 flex flex-col items-center justify-center gap-3 text-slate-400">
                  <RefreshCw size={24} className="animate-spin text-emerald-400" />
                  <p className="text-sm font-semibold">Loading comparison specifications...</p>
                </div>
              ) : filteredMatrix.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center gap-2 text-slate-400 border border-dashed border-slate-800 rounded-2xl my-4">
                  <p className="text-sm font-semibold text-slate-300">No specifications matched your filter.</p>
                  <p className="text-xs">Try selecting 'All Options' or clear your search input.</p>
                </div>
              ) : (
                filteredMatrix.map((group) => {
                  const isSame = group.isSame;

                  // 🟢 CASE 1: All compared cars have the exact same value -> SINGLE COMPACT ROW!
                  if (isSame) {
                    const vg = group.valueGroups[0] || {
                      option_value: '',
                      equippedVehicleIds: [],
                      description: '',
                      isHighlighted: false,
                    };

                    return (
                      <div
                        key={group.option_code}
                        className="rounded-lg border border-emerald-300 dark:border-emerald-500/25 bg-emerald-50/70 hover:bg-emerald-100/60 dark:bg-emerald-950/15 dark:hover:bg-emerald-950/25 hover:border-emerald-400 dark:hover:border-emerald-500/40 px-2.5 py-1.5 flex items-center gap-2 transition-colors min-h-[30px]"
                      >
                        {/* 1. Option Code */}
                        <div className="w-44 sm:w-52 shrink-0">
                          <div
                            className="font-mono font-bold text-xs text-emerald-800 dark:text-emerald-400 truncate leading-none"
                            title={group.option_code}
                          >
                            {group.option_code}
                          </div>
                        </div>

                        {/* 2. Value & Vehicle Chips (shows Material Code with SFX, or Car N with SFX) */}
                        <div className="w-52 sm:w-60 shrink-0 flex items-center gap-1 flex-wrap">
                          <span className="font-mono text-[11px] font-bold text-slate-900 dark:text-white bg-white dark:bg-slate-950 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-800 leading-tight shadow-xs">
                            {vg.option_value}
                          </span>
                          {(vg.equippedVehicleIds || []).map((vId, chipIdx) => {
                            const vIdx = vehicles.findIndex((v) => String(v.id) === String(vId));
                            const v = vIdx >= 0 ? vehicles[vIdx] : null;
                            const theme = getVehicleTheme(vIdx >= 0 ? vIdx : chipIdx);
                            const label = getVehicleChipLabel(v, vIdx >= 0 ? vIdx : chipIdx);

                            return (
                              <span
                                key={vId || chipIdx}
                                className={`inline-flex items-center gap-1 px-1.5 py-0 rounded text-[9px] font-bold border ${theme.badge} leading-tight`}
                                title={`${theme.name}: ${v?.katashiki || 'Vehicle'} (SFX: ${v?.sfx || '-'}, MY: ${v?.model_year || '-'})`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${theme.dot}`} />
                                <span>{label}</span>
                              </span>
                            );
                          })}
                        </div>

                        {/* 3. Customer Specification Input */}
                        <div className="flex-1 min-w-[200px]">
                          <input
                            type="text"
                            value={vg.description}
                            readOnly={!canEdit}
                            onChange={(e) =>
                              canEdit && handleUpdateDescription(group.option_code, vg.option_value, e.target.value)
                            }
                            className={`w-full bg-white dark:bg-slate-950 border ${canEdit ? 'border-slate-300 dark:border-slate-700/80 focus:border-emerald-500' : 'border-slate-200 dark:border-slate-800 cursor-default opacity-85'} rounded px-2 py-0.5 text-xs text-slate-900 dark:text-slate-100 font-medium uppercase focus:outline-none transition-colors h-6`}
                            placeholder={canEdit ? 'e.g. CUSTOMER SPECIFICATION...' : '—'}
                          />
                        </div>

                        {/* 4. Single Option Type Dropdown */}
                        <div className="w-28 shrink-0">
                          <select
                            value={group.commonType}
                            disabled={!canEdit}
                            onChange={(e) => canEdit && handleUpdateOptionType(group.option_code, e.target.value)}
                            className={`w-full text-[11px] font-semibold px-1.5 py-0.5 rounded border focus:outline-none transition-colors h-6 ${!canEdit ? 'cursor-default opacity-85 ' : ''}${
                              group.commonType === 'Exterior'
                                ? 'bg-blue-50 text-blue-900 border-blue-300 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/40'
                                : group.commonType === 'Interior'
                                ? 'bg-purple-50 text-purple-900 border-purple-300 dark:bg-purple-500/10 dark:text-purple-300 dark:border-purple-500/40'
                                : group.commonType === 'Safety'
                                ? 'bg-rose-50 text-rose-900 border-rose-300 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/40'
                                : group.commonType === 'Audio'
                                ? 'bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/40'
                                : group.commonType === 'Technical'
                                ? 'bg-teal-50 text-teal-900 border-teal-300 dark:bg-teal-500/10 dark:text-teal-300 dark:border-teal-500/40'
                                : 'bg-white text-slate-800 border-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {OPTION_TYPES.map((t) => (
                              <option key={t} value={t} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                                {t}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* 5. Highlight Checkbox */}
                        <div className="w-14 shrink-0 flex items-center justify-center">
                          <label
                            className={`inline-flex items-center justify-center ${canEdit ? 'cursor-pointer' : 'cursor-default opacity-80'} select-none px-1.5 py-0.5 rounded border transition-all h-6 ${
                              vg.isHighlighted
                                ? 'bg-amber-100 text-amber-900 border-amber-400 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/50 shadow-sm'
                                : 'bg-white text-slate-400 border-slate-300 hover:border-slate-400 dark:bg-slate-950 dark:text-slate-500 dark:border-slate-800 dark:hover:border-slate-700'
                            }`}
                            title={canEdit ? 'Highlight this specification on PDF spec sheet' : 'Highlight indicator'}
                          >
                            <input
                              type="checkbox"
                              checked={vg.isHighlighted}
                              disabled={!canEdit}
                              onChange={(e) =>
                                canEdit && handleToggleHighlight(group.option_code, vg.option_value, e.target.checked)
                              }
                              className="w-3.5 h-3.5 rounded border-amber-500 text-amber-600 focus:ring-amber-500 accent-amber-500 cursor-pointer"
                            />
                            <Sparkles
                              size={11}
                              className={`ml-1 ${vg.isHighlighted ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400 dark:text-slate-600'}`}
                            />
                          </label>
                        </div>
                      </div>
                    );
                  }

                  // 🔴 CASE 2: Variation across trims -> Compact group with single-line variation sub-rows
                  return (
                    <div
                      key={group.option_code}
                      className="rounded-lg border border-rose-300 dark:border-rose-500/30 bg-rose-50/70 hover:bg-rose-100/50 dark:bg-rose-950/15 hover:border-rose-400 dark:hover:border-rose-500/40 p-1.5 space-y-1 transition-all"
                    >
                      {/* Variation Header: Option Code + Variation Badge + Single Option Type dropdown */}
                      <div className="flex items-center justify-between gap-2 pb-1 border-b border-rose-200 dark:border-rose-500/20">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-1.5 py-0.2 rounded text-[11px] font-mono font-bold bg-rose-100 text-rose-900 border border-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40">
                            {group.option_code}
                          </span>
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-rose-100 text-rose-800 border border-rose-300 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30">
                            <AlertTriangle size={10} className="text-rose-600 dark:text-rose-400" />
                            VARIATION ({group.uniqueValuesCount} VALUES)
                          </span>
                          {group.missingVehicles.length > 0 && (
                            <span className="text-[9px] text-amber-800 dark:text-amber-400 font-semibold bg-amber-100 dark:bg-amber-500/10 px-1 py-0.2 rounded border border-amber-300 dark:border-amber-500/20">
                              Missing on {group.missingVehicles.length} car(s)
                            </span>
                          )}
                        </div>

                        {/* SINGLE Option Type dropdown for this entire Option Code */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">Option Type:</span>
                          <select
                            value={group.commonType}
                            disabled={!canEdit}
                            onChange={(e) => canEdit && handleUpdateOptionType(group.option_code, e.target.value)}
                            className={`text-[11px] font-semibold px-1.5 py-0.5 rounded border focus:outline-none transition-colors h-6 ${!canEdit ? 'cursor-default opacity-85 ' : ''}${
                              group.commonType === 'Exterior'
                                ? 'bg-blue-50 text-blue-900 border-blue-300 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/40'
                                : group.commonType === 'Interior'
                                ? 'bg-purple-50 text-purple-900 border-purple-300 dark:bg-purple-500/10 dark:text-purple-300 dark:border-purple-500/40'
                                : group.commonType === 'Safety'
                                ? 'bg-rose-50 text-rose-900 border-rose-300 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/40'
                                : group.commonType === 'Audio'
                                ? 'bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/40'
                                : group.commonType === 'Technical'
                                ? 'bg-teal-50 text-teal-900 border-teal-300 dark:bg-teal-500/10 dark:text-teal-300 dark:border-teal-500/40'
                                : 'bg-white text-slate-800 border-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {OPTION_TYPES.map((t) => (
                              <option key={t} value={t} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                                {t}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Compact Variation Sub-rows */}
                      <div className="space-y-0.5">
                        {group.valueGroups.map((vg, vIdx) => (
                          <div
                            key={`${group.option_code}_${vg.option_value}_${vIdx}`}
                            className="rounded px-2 py-1.5 bg-white dark:bg-slate-900/90 border border-rose-200 dark:border-rose-500/20 flex items-center gap-2 min-h-[28px]"
                          >
                            {/* Option Code placeholder for column alignment */}
                            <div className="w-44 sm:w-52 shrink-0 text-[10px] text-slate-500 dark:text-slate-400 font-mono italic">
                              ↳ {group.option_code}
                            </div>

                            {/* Value & Car Badges */}
                            <div className="w-52 sm:w-60 shrink-0 flex items-center gap-1 flex-wrap">
                              <span className="font-mono text-[11px] font-bold text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-950 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-800 break-words leading-tight shadow-xs">
                                {vg.option_value}
                              </span>
                              {(vg.equippedVehicleIds || []).map((vId, chipIdx) => {
                                const vIdx = vehicles.findIndex((v) => String(v.id) === String(vId));
                                const v = vIdx >= 0 ? vehicles[vIdx] : null;
                                const theme = getVehicleTheme(vIdx >= 0 ? vIdx : chipIdx);
                                const label = getVehicleChipLabel(v, vIdx >= 0 ? vIdx : chipIdx);

                                return (
                                  <span
                                    key={vId || chipIdx}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0 rounded text-[9px] font-bold border ${theme.badge} leading-tight`}
                                    title={`${theme.name}: ${v?.katashiki || 'Vehicle'} (SFX: ${v?.sfx || '-'}, MY: ${v?.model_year || '-'})`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${theme.dot}`} />
                                    <span>{label}</span>
                                  </span>
                                );
                              })}
                            </div>

                            {/* Customer Specification Input */}
                            <div className="flex-1 min-w-[200px]">
                              <input
                                type="text"
                                value={vg.description}
                                readOnly={!canEdit}
                                onChange={(e) =>
                                  canEdit && handleUpdateDescription(group.option_code, vg.option_value, e.target.value)
                                }
                                className={`w-full bg-white dark:bg-slate-950 border ${canEdit ? 'border-slate-300 dark:border-slate-700/80 focus:border-rose-500' : 'border-slate-200 dark:border-slate-800 cursor-default opacity-85'} rounded px-2 py-0.5 text-xs text-slate-900 dark:text-slate-100 font-medium uppercase focus:outline-none transition-colors h-6`}
                                placeholder={canEdit ? 'e.g. VARIATION SPECIFICATION...' : '—'}
                              />
                            </div>

                            {/* Blank placeholder aligned with Option Type */}
                            <div className="w-28 shrink-0 text-center text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                              (Above)
                            </div>

                            {/* Highlight Checkbox */}
                            <div className="w-14 shrink-0 flex items-center justify-center">
                              <label
                                className={`inline-flex items-center justify-center ${canEdit ? 'cursor-pointer' : 'cursor-default opacity-80'} select-none px-1.5 py-0.5 rounded border transition-all h-6 ${
                                  vg.isHighlighted
                                    ? 'bg-amber-100 text-amber-900 border-amber-400 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/50 shadow-sm'
                                    : 'bg-white text-slate-400 border-slate-300 hover:border-slate-400 dark:bg-slate-950 dark:text-slate-500 dark:border-slate-800 dark:hover:border-slate-700'
                                }`}
                                title={canEdit ? 'Highlight on PDF' : 'Highlight indicator'}
                              >
                                <input
                                  type="checkbox"
                                  checked={vg.isHighlighted}
                                  disabled={!canEdit}
                                  onChange={(e) =>
                                    canEdit && handleToggleHighlight(group.option_code, vg.option_value, e.target.checked)
                                  }
                                  className="w-3.5 h-3.5 rounded border-amber-500 text-amber-600 focus:ring-amber-500 accent-amber-500 cursor-pointer"
                                />
                                <Sparkles
                                  size={11}
                                  className={`ml-1 ${vg.isHighlighted ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400 dark:text-slate-600'}`}
                                />
                              </label>
                            </div>
                          </div>
                        ))}

                        {/* If any car lacks this option code, show subdued indicator */}
                        {group.missingVehicles.length > 0 && (
                          <div className="rounded px-2 py-0.5 bg-slate-100 dark:bg-slate-950/50 border border-dashed border-slate-300 dark:border-slate-800/80 flex items-center gap-1.5 text-[10px] text-slate-600 dark:text-slate-500">
                            <span className="font-semibold text-slate-600 dark:text-slate-400 text-[10px]">Not Equipped:</span>
                            {(group.missingVehicles || []).map((mv, mvIdx) => {
                              const vIdx = vehicles.findIndex((v) => String(v.id) === String(mv.id));
                              const theme = getVehicleTheme(vIdx >= 0 ? vIdx : mvIdx);
                              const label = getVehicleChipLabel(mv, vIdx >= 0 ? vIdx : mvIdx);
                              return (
                                <span
                                  key={mv.id || mvIdx}
                                  className="inline-flex items-center gap-1 px-1.5 py-0 rounded text-[9px] font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                                >
                                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-600" />
                                  <span>{label}</span>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* 5. Sticky Bottom Action Footer (Manual Save Only - NO Auto-Save) */}
            <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-3">
                {canEdit ? (
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={syncDictionary}
                      onChange={(e) => setSyncDictionary(e.target.checked)}
                      className="w-4 h-4 rounded border-emerald-500 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 cursor-pointer"
                    />
                    <span>Sync customer descriptions & option types to Reusable Dictionary</span>
                  </label>
                ) : (
                  <span className="text-[11px] text-slate-500 font-medium italic">
                    Sales Team View: Read-only specification comparison matrix
                  </span>
                )}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleAttemptClose}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-950 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:hover:text-white dark:border-slate-700 text-xs font-semibold transition-colors"
                >
                  {hasDirtyChanges ? 'Discard Changes & Close' : 'Close'}
                </button>

                {canEdit && (
                  <button
                    type="button"
                    onClick={handleSaveAll}
                    disabled={!hasDirtyChanges || saveLoading}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-lg ${
                      hasDirtyChanges
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-950/50 cursor-pointer ring-2 ring-emerald-500/50 animate-pulse'
                        : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                    }`}
                    title={
                      hasDirtyChanges
                        ? `Save ${dirtyItemsMap.size} modified specifications to database`
                        : 'No changes to save'
                    }
                  >
                    <Save size={14} className={saveLoading ? 'animate-spin' : ''} />
                    <span>
                      {saveLoading
                        ? 'Saving...'
                        : hasDirtyChanges
                        ? `Save All Changes (${dirtyItemsMap.size})`
                        : 'No Changes to Save'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;
}
