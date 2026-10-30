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
  Minimize2
} from 'lucide-react';
import { api } from '../api/client.js';

const OPTION_TYPES = ['Exterior', 'Interior', 'Safety', 'Audio', 'Technical', 'N/A'];

// Distinct badge styling for each compared vehicle (Car 1 to Car 4)
const VEHICLE_THEMES = [
  {
    badge: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
    dot: 'bg-blue-400',
    name: 'Car 1',
  },
  {
    badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    dot: 'bg-amber-400',
    name: 'Car 2',
  },
  {
    badge: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    dot: 'bg-purple-400',
    name: 'Car 3',
  },
  {
    badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
    dot: 'bg-cyan-400',
    name: 'Car 4',
  },
];

export default function VehicleComparisonModal({
  isOpen,
  onClose,
  selectedVehicleIds = [],
  onSaveSuccess,
  showToast,
}) {
  const [loading, setLoading] = useState(false);
  const [vehicles, setVehicles] = useState([]);
  const [specs, setSpecs] = useState([]);
  const [initialSpecs, setInitialSpecs] = useState([]);
  const [saveLoading, setSaveLoading] = useState(false);

  // Filters inside modal
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'same' | 'different' | 'highlighted'
  const [syncDictionary, setSyncDictionary] = useState(true);
  const [isFullView, setIsFullView] = useState(false); // Full view / maximize modal toggle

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
      const allCarsHaveIt = vehicles.every((v) => items.some((i) => i.vehicle_model_id === v.id));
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

      // Check which vehicles don't have this option at all
      const missingVehicles = vehicles.filter(
        (v) => !items.some((i) => i.vehicle_model_id === v.id)
      );

      // Single option_type for the option_code (first non-empty or 'N/A')
      const commonType = items[0]?.option_type || 'N/A';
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

  // Filtered matrix based on search text and active tab
  const filteredMatrix = useMemo(() => {
    let result = groupedMatrix;

    if (activeTab === 'same') {
      result = result.filter((g) => g.isSame);
    } else if (activeTab === 'different') {
      result = result.filter((g) => !g.isSame);
    } else if (activeTab === 'highlighted') {
      result = result.filter((g) => g.isAnyHighlighted);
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
  }, [groupedMatrix, activeTab, search]);

  // Handlers for updating in-memory matrix (NO auto-save, manual save only)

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
            className={`bg-slate-900 border border-slate-700/80 flex flex-col shadow-2xl overflow-hidden transition-all duration-200 ${
              isFullView
                ? 'w-full h-full rounded-none border-0'
                : 'rounded-2xl w-full max-w-7xl h-[92vh]'
            }`}
          >
            {/* 1. Modal Header */}
            <div className="px-5 py-4 border-b border-slate-800 bg-slate-900/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <SlidersHorizontal size={20} />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-white tracking-wide">
                      Multi-Vehicle Specification Matrix Comparison
                    </h2>
                    {baseModelPrefix && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-teal-500/20 text-teal-300 border border-teal-500/40">
                        Base Model: {baseModelPrefix}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      {vehicles.length} Trims
                    </span>
                    {hasDirtyChanges && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
                        {dirtyItemsMap.size} Unsaved Change{dirtyItemsMap.size > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">
                    Compare option codes side-by-side. 🟢 Green = identical across all trims, 🔴 Red = variation across trims.
                  </p>
                </div>
              </div>

              {/* Action Buttons: Full View Toggle & Close */}
              <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                <button
                  type="button"
                  onClick={() => setIsFullView(!isFullView)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm ${
                    isFullView
                      ? 'bg-emerald-600/30 border-emerald-500/50 text-emerald-300 hover:bg-emerald-600/40 ring-1 ring-emerald-500/40'
                      : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                  }`}
                  title={isFullView ? 'Exit Full View (restore modal size)' : 'Expand to Full View (fill screen)'}
                >
                  {isFullView ? (
                    <>
                      <Minimize2 size={15} />
                      <span>Exit Full View</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 size={15} />
                      <span>Full View</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleAttemptClose}
                  className="p-2 rounded-xl text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-700 border border-slate-700 transition-colors"
                  title="Close modal"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* 2. Compared Vehicles Bar (Car 1 to Car 4 Badges) */}
            <div className="px-5 py-3 bg-slate-950/60 border-b border-slate-800/80 flex flex-wrap items-center gap-2.5 shrink-0">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 mr-1">
                <Car size={13} className="text-emerald-400" />
                Comparing:
              </span>
              {vehicles.map((v, idx) => {
                const theme = VEHICLE_THEMES[idx % VEHICLE_THEMES.length];
                const sfxPart = v.sfx ? ` • SFX: ${v.sfx}` : '';
                const matPart = v.material_no ? ` • MAT: ${v.material_no}` : '';

                return (
                  <div
                    key={v.id}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold ${theme.badge} shadow-sm`}
                  >
                    <span className={`w-2 h-2 rounded-full ${theme.dot}`} />
                    <span className="font-bold">{theme.name}:</span>
                    <span className="font-mono text-white">{v.katashiki}</span>
                    <span className="text-[11px] opacity-80">{sfxPart}{matPart}</span>
                  </div>
                );
              })}
            </div>

            {/* 3. Filter Controls & Search Bar */}
            <div className="px-5 py-3 bg-slate-900 border-b border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0">
              {/* Filter Tabs */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setActiveTab('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeTab === 'all'
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-900/30'
                      : 'bg-slate-800 text-slate-400 hover:text-white border border-slate-700/60'
                  }`}
                >
                  <Layers size={13} />
                  <span>All Options ({totalCount})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('same')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeTab === 'same'
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-900/30'
                      : 'bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/50 border border-emerald-500/40'
                  }`}
                >
                  <CheckCircle2 size={13} className="text-emerald-400" />
                  <span>🟢 Same Across All ({sameCount})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('different')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeTab === 'different'
                      ? 'bg-rose-600 text-white shadow-md shadow-rose-900/30'
                      : 'bg-rose-950/40 text-rose-300 hover:bg-rose-900/50 border border-rose-500/40'
                  }`}
                >
                  <AlertTriangle size={13} className="text-rose-400" />
                  <span>🔴 Different Trims ({diffCount})</span>
                </button>

                {highlightedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('highlighted')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                      activeTab === 'highlighted'
                        ? 'bg-amber-600 text-white shadow-md shadow-amber-900/30'
                        : 'bg-amber-950/40 text-amber-300 hover:bg-amber-900/50 border border-amber-500/40'
                    }`}
                  >
                    <Sparkles size={13} className="text-amber-400" />
                    <span>Highlighted ({highlightedCount})</span>
                  </button>
                )}
              </div>

              {/* Search Box */}
              <div className="relative w-full md:w-72">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter Code, Value, Description..."
                  className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none transition-colors"
                />
              </div>
            </div>

            {/* 4. Matrix Rows Container */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-950/30">
              {loading ? (
                <div className="h-64 flex flex-col items-center justify-center gap-3 text-slate-400">
                  <RefreshCw size={24} className="animate-spin text-emerald-400" />
                  <p className="text-sm font-semibold">Loading comparison specifications...</p>
                </div>
              ) : filteredMatrix.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center gap-2 text-slate-400 border border-dashed border-slate-800 rounded-2xl">
                  <p className="text-sm font-semibold text-slate-300">No specifications matched your filter.</p>
                  <p className="text-xs">Try selecting 'All Options' or clear your search input.</p>
                </div>
              ) : (
                filteredMatrix.map((group) => {
                  const isSame = group.isSame;

                  return (
                    <div
                      key={group.option_code}
                      className={`rounded-2xl border transition-all ${
                        isSame
                          ? 'border-emerald-500/40 bg-emerald-950/15 hover:border-emerald-500/60 shadow-sm'
                          : 'border-rose-500/40 bg-rose-950/20 hover:border-rose-500/60 shadow-sm'
                      } p-3.5 sm:p-4 space-y-3`}
                    >
                      {/* Row Header: Option Code + Status Pill + Single Option Type dropdown */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-800/60">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span
                            className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold tracking-wide ${
                              isSame
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            }`}
                          >
                            {group.option_code}
                          </span>

                          {isSame ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              <CheckCircle2 size={12} className="text-emerald-400" />
                              IDENTICAL ACROSS ALL ({vehicles.length} CARS)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                              <AlertTriangle size={12} className="text-rose-400" />
                              VARIATION DETECTED ({group.uniqueValuesCount} DIFFERENT VALUES)
                            </span>
                          )}

                          {group.missingVehicles.length > 0 && (
                            <span className="text-[10px] text-amber-400 font-semibold bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                              Missing on {group.missingVehicles.length} car(s)
                            </span>
                          )}
                        </div>

                        {/* SINGLE Option Type dropdown for this entire Option Code */}
                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                            Option Type:
                          </label>
                          <select
                            value={group.commonType}
                            onChange={(e) =>
                              handleUpdateOptionType(group.option_code, e.target.value)
                            }
                            className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border focus:outline-none transition-colors ${
                              group.commonType === 'Exterior'
                                ? 'bg-blue-500/10 text-blue-300 border-blue-500/40'
                                : group.commonType === 'Interior'
                                ? 'bg-purple-500/10 text-purple-300 border-purple-500/40'
                                : group.commonType === 'Safety'
                                ? 'bg-rose-500/10 text-rose-300 border-rose-500/40'
                                : group.commonType === 'Audio'
                                ? 'bg-amber-500/10 text-amber-300 border-amber-500/40'
                                : group.commonType === 'Technical'
                                ? 'bg-teal-500/10 text-teal-300 border-teal-500/40'
                                : 'bg-slate-900 text-slate-300 border-slate-700'
                            }`}
                          >
                            {OPTION_TYPES.map((t) => (
                              <option key={t} value={t} className="bg-slate-900 text-white">
                                {t}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Values & Customer Descriptions Matrix */}
                      <div className="space-y-2.5">
                        {group.valueGroups.map((vg, vIdx) => {
                          return (
                            <div
                              key={`${group.option_code}_${vg.option_value}_${vIdx}`}
                              className={`rounded-xl p-2.5 sm:p-3 border flex flex-col md:flex-row md:items-center gap-3 transition-colors ${
                                isSame
                                  ? 'bg-slate-900/70 border-emerald-500/20'
                                  : 'bg-slate-900/90 border-rose-500/20'
                              }`}
                            >
                              {/* Left: Option Value & Vehicle Chips */}
                              <div className="md:w-5/12 space-y-1.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono text-xs font-bold text-white bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-800 break-words">
                                    {vg.option_value}
                                  </span>

                                  {/* Badges showing which vehicles have this value */}
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {vg.equippedVehicleIds.map((vId) => {
                                      const vehicleIndex = vehicles.findIndex((v) => v.id === vId);
                                      const theme =
                                        VEHICLE_THEMES[vehicleIndex % VEHICLE_THEMES.length];
                                      const v = vehicles[vehicleIndex];

                                      return (
                                        <span
                                          key={vId}
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${theme.badge}`}
                                          title={`${theme.name}: ${v?.katashiki} (${v?.sfx || 'No SFX'})`}
                                        >
                                          <span className={`w-1.5 h-1.5 rounded-full ${theme.dot}`} />
                                          <span>{theme.name}</span>
                                          {v?.sfx && <span className="opacity-75 font-mono">[{v.sfx}]</span>}
                                        </span>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>

                              {/* Middle: Customer Description Input */}
                              <div className="flex-1">
                                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                                  Customer Specification (PDF):
                                </label>
                                <input
                                  type="text"
                                  value={vg.description}
                                  onChange={(e) =>
                                    handleUpdateDescription(
                                      group.option_code,
                                      vg.option_value,
                                      e.target.value
                                    )
                                  }
                                  className="w-full bg-slate-950 border border-slate-700/80 focus:border-emerald-500 rounded-xl px-3 py-1.5 text-xs text-slate-100 font-semibold uppercase focus:outline-none transition-colors"
                                  placeholder="e.g. 18-INCH ALLOY WHEELS WITH SPARE TIRE..."
                                />
                              </div>

                              {/* Right: Highlight Checkbox */}
                              <div className="shrink-0 flex items-center md:flex-col md:items-center justify-between gap-1 pt-1 md:pt-0">
                                <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                                  Highlight
                                </span>
                                <label
                                  className={`inline-flex items-center gap-1.5 cursor-pointer select-none text-xs font-bold px-2.5 py-1.5 rounded-xl border transition-all ${
                                    vg.isHighlighted
                                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-sm shadow-amber-950/50'
                                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700'
                                  }`}
                                  title="Highlight this specification feature on PDF spec sheets"
                                >
                                  <input
                                    type="checkbox"
                                    checked={vg.isHighlighted}
                                    onChange={(e) =>
                                      handleToggleHighlight(
                                        group.option_code,
                                        vg.option_value,
                                        e.target.checked
                                      )
                                    }
                                    className="w-4 h-4 rounded border-amber-500 text-amber-500 focus:ring-amber-500 accent-amber-500 cursor-pointer"
                                  />
                                  <Sparkles size={13} className={vg.isHighlighted ? 'text-amber-400' : 'text-slate-600'} />
                                </label>
                              </div>
                            </div>
                          );
                        })}

                        {/* If any car lacks this option code, show subdued indicator */}
                        {group.missingVehicles.length > 0 && (
                          <div className="rounded-xl p-2 bg-slate-950/50 border border-dashed border-slate-800/80 flex items-center gap-2 text-xs text-slate-500">
                            <span className="font-semibold text-slate-400">Not Equipped On:</span>
                            {group.missingVehicles.map((mv) => {
                              const vIdx = vehicles.findIndex((v) => v.id === mv.id);
                              const theme = VEHICLE_THEMES[vIdx % VEHICLE_THEMES.length];
                              return (
                                <span
                                  key={mv.id}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-900 border border-slate-800 text-slate-400"
                                >
                                  <span className="w-1.5 h-1.5 rounded-full bg-slate-600" />
                                  <span>{theme?.name || 'Car'}: {mv.katashiki}</span>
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
            <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-slate-300">
                  <input
                    type="checkbox"
                    checked={syncDictionary}
                    onChange={(e) => setSyncDictionary(e.target.checked)}
                    className="w-4 h-4 rounded border-emerald-500 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 cursor-pointer"
                  />
                  <span>Sync customer descriptions & option types to Reusable Dictionary</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleAttemptClose}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold border border-slate-700 transition-colors"
                >
                  {hasDirtyChanges ? 'Discard Changes & Close' : 'Close'}
                </button>

                <button
                  type="button"
                  onClick={handleSaveAll}
                  disabled={!hasDirtyChanges || saveLoading}
                  className={`px-5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-lg ${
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
                  <Save size={15} className={saveLoading ? 'animate-spin' : ''} />
                  <span>
                    {saveLoading
                      ? 'Saving to Database...'
                      : hasDirtyChanges
                      ? `Save All Changes (${dirtyItemsMap.size})`
                      : 'No Changes to Save'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;
}
