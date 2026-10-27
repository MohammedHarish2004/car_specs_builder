import React, { useState, useEffect } from 'react';
import {
  Sliders,
  Search,
  Filter,
  Save,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Car,
  Layers,
  ChevronDown,
  Sparkles,
  BookOpen,
  ArrowRight,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { api } from '../api/client';

const OPTION_TYPES = ['Exterior', 'Interior', 'Audio', 'Technical', 'N/A'];

export default function ModelSpecMaster({
  selectedVehicle,
  onNavigate,
  showToast,
  isFullScreen = false,
  onToggleFullScreen
}) {
  // Cascading Filter Selection State
  const [filterOptions, setFilterOptions] = useState({
    years: [],
    katashikis: [],
    sfxCodes: [],
  });

  const [selectedYear, setSelectedYear] = useState('');
  const [selectedKatashiki, setSelectedKatashiki] = useState('');
  const [selectedSfx, setSelectedSfx] = useState('');

  // Loaded Vehicle & Specifications State
  const [vehicle, setVehicle] = useState(null);
  const [specifications, setSpecifications] = useState([]);
  const [originalSpecs, setOriginalSpecs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncDictionary, setSyncDictionary] = useState(true);

  // Table Filters & Search
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');

  // ESC shortcut to exit full screen mode
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isFullScreen && onToggleFullScreen) {
        onToggleFullScreen();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullScreen, onToggleFullScreen]);

  // Load available filters on mount
  const loadFilters = async (overrideParams = {}) => {
    try {
      const res = await api.getSpecFilters({
        modelYear: overrideParams.modelYear !== undefined ? overrideParams.modelYear : selectedYear,
        katashiki: overrideParams.katashiki !== undefined ? overrideParams.katashiki : selectedKatashiki,
      });
      if (res.success) {
        setFilterOptions(res.filters);
        // Default to first year if none selected
        if (!selectedYear && res.filters.years.length > 0) {
          setSelectedYear(res.filters.years[0]);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadFilters();
  }, []);

  // Update dependent dropdowns when Year changes
  useEffect(() => {
    if (selectedYear) {
      loadFilters({ modelYear: selectedYear });
    }
  }, [selectedYear]);

  // If a vehicle was passed from Vehicle Models directory
  useEffect(() => {
    if (selectedVehicle) {
      setSelectedYear(selectedVehicle.model_year);
      setSelectedKatashiki(selectedVehicle.katashiki || '');
      setSelectedSfx(selectedVehicle.sfx_code || '');
      fetchDetails(selectedVehicle.id);
    }
  }, [selectedVehicle]);

  // Fetch Details action
  const fetchDetails = async (explicitVehicleId = null) => {
    try {
      setLoading(true);
      const params = explicitVehicleId
        ? { vehicleId: explicitVehicleId }
        : {
            modelYear: selectedYear,
            katashiki: selectedKatashiki,
            sfxCode: selectedSfx,
          };

      const res = await api.getSpecifications(params);
      if (res.success) {
        setVehicle(res.vehicle);
        setSpecifications(res.specifications.map(s => ({ ...s })));
        setOriginalSpecs(res.specifications.map(s => ({ ...s })));
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Specifications Loaded',
            message: `Retrieved ${res.specifications.length} options for ${res.vehicle.katashiki || res.vehicle.material_code} (${res.vehicle.sfx_code || 'Variant'}).`,
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Fetch Error', message: err.message });
      }
    } finally {
      setLoading(false);
    }
  };

  // Inline edit handlers
  const handleDescriptionChange = (index, value) => {
    setSpecifications(prev => {
      const copy = [...prev];
      copy[index].customer_description = value;
      copy[index]._isDirty = true;
      return copy;
    });
  };

  const handleTypeChange = (index, value) => {
    setSpecifications(prev => {
      const copy = [...prev];
      copy[index].option_type = value;
      copy[index]._isDirty = true;
      return copy;
    });
  };

  // Auto-generate / reset description to concatenated format
  const handleAutoConcatDescription = (index) => {
    setSpecifications(prev => {
      const copy = [...prev];
      const opt = copy[index];
      copy[index].customer_description = `${opt.option_code} - ${opt.option_value}`;
      copy[index]._isDirty = true;
      return copy;
    });
  };

  // Save all specifications
  const handleSave = async () => {
    if (!vehicle) return;
    try {
      setSaving(true);
      const res = await api.saveSpecifications({
        vehicleId: vehicle.id,
        specifications,
        syncDictionary,
      });

      if (res.success) {
        setOriginalSpecs(specifications.map(s => ({ ...s, _isDirty: false })));
        setSpecifications(specifications.map(s => ({ ...s, _isDirty: false })));
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Specifications Saved',
            message: syncDictionary
              ? 'Vehicle specifications saved and synced to Reusable Dictionary.'
              : 'Vehicle specifications saved successfully.',
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Save Failed', message: err.message });
      }
    } finally {
      setSaving(false);
    }
  };

  // Revert unsaved edits
  const handleRevertAll = () => {
    setSpecifications(originalSpecs.map(s => ({ ...s })));
  };

  const hasUnsavedChanges = specifications.some((s, i) => {
    const orig = originalSpecs[i];
    return !orig || s.customer_description !== orig.customer_description || s.option_type !== orig.option_type;
  });

  // Filtered specifications for display
  const filteredSpecs = specifications.filter(spec => {
    const matchesSearch =
      !search ||
      spec.option_code.toLowerCase().includes(search.toLowerCase()) ||
      spec.option_value.toLowerCase().includes(search.toLowerCase()) ||
      (spec.customer_description && spec.customer_description.toLowerCase().includes(search.toLowerCase()));

    const matchesType =
      typeFilter === 'All' ||
      (typeFilter === 'Unassigned' ? spec.option_type === 'N/A' || !spec.option_type : spec.option_type === typeFilter);

    return matchesSearch && matchesType;
  });

  return (
    <div className={`space-y-4 animate-in fade-in duration-200 ${isFullScreen ? 'w-full' : 'max-w-7xl mx-auto'}`}>
      {/* Enterprise Top Selection Panel [MSM Form] */}
      <div className="glass-panel rounded-2xl p-5 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-800 gap-3">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Sliders size={18} className="text-emerald-400" />
              Model Specification Master [MSM]
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Select Model Year, Model Code, Katashiki, and SFX Order to retrieve and edit specification details.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {vehicle && (
              <div className="hidden sm:flex items-center gap-2 mr-1">
                <span className="text-[11px] text-slate-400">Material:</span>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 font-mono font-bold text-xs border border-emerald-500/20">
                  {vehicle.material_code}
                </span>
              </div>
            )}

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
                    <Maximize2 size={14} className="text-emerald-400" />
                    <span>Enlarge Table</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Cascading Keys Selector Form: Model Year + Katashiki + SFX */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
          {/* 1. Model Year */}
          <div>
            <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
              Model Year *
            </label>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-semibold focus:border-emerald-500 focus:outline-none"
            >
              <option value="">-- Select Year --</option>
              {filterOptions.years.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          {/* 2. Katashiki (Full Vehicle Code e.g. GGN125L-DTTHKV) */}
          <div>
            <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
              Katashiki (Vehicle Model) *
            </label>
            <select
              value={selectedKatashiki}
              onChange={(e) => setSelectedKatashiki(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold focus:border-emerald-500 focus:outline-none"
            >
              <option value="">-- Select Katashiki --</option>
              {filterOptions.katashikis.map(k => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>
          </div>

          {/* 3. SFX Order */}
          <div>
            <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
              SFX Order / Code
            </label>
            <select
              value={selectedSfx}
              onChange={(e) => setSelectedSfx(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold focus:border-emerald-500 focus:outline-none"
            >
              <option value="">-- Any / All SFX --</option>
              {filterOptions.sfxCodes.map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          {/* 4. Fetch Details Button */}
          <div>
            <button
              onClick={() => fetchDetails()}
              disabled={loading || !selectedYear || !selectedKatashiki}
              className="w-full py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold transition-all shadow-md shadow-emerald-900/30 flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50"
            >
              <Search size={14} className={loading ? 'animate-spin' : ''} />
              <span>{loading ? 'Fetching...' : 'Fetch Details'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Specifications Table Section */}
      {vehicle && (
        <div className="glass-panel rounded-2xl p-5 space-y-4 shadow-xl">
          {/* Active Vehicle Summary Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold font-mono text-xs">
                {vehicle.material_code}
              </span>
              <div className="flex flex-wrap items-center gap-2 text-slate-300">
                <span>Katashiki: <strong className="text-white font-mono font-bold">{vehicle.katashiki || vehicle.material_code}</strong></span>
                <span className="text-slate-600">•</span>
                <span>Year: <strong className="text-white font-mono">{vehicle.model_year}</strong></span>
                <span className="text-slate-600">•</span>
                <span>SFX: <strong className="text-amber-400 font-mono font-bold">{vehicle.sfx_code || '—'}</strong></span>
              </div>
            </div>
            <div className="text-[11px] text-slate-400 font-medium">
              Total Options: <strong className="text-emerald-400">{specifications.length}</strong>
            </div>
          </div>

          {/* Action & Filter Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
            {/* Search and Option Type Filter Pills */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[220px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter Option Code or Value..."
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Type Filter Pills */}
              <div className="flex rounded-lg bg-slate-950 p-1 border border-slate-800 text-[11px] overflow-x-auto">
                {['All', ...OPTION_TYPES, 'Unassigned'].map(t => (
                  <button
                    key={t}
                    onClick={() => setTypeFilter(t)}
                    className={`px-2.5 py-1 rounded font-semibold transition-all whitespace-nowrap ${
                      typeFilter === t
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* Save & Dictionary Controls */}
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncDictionary}
                  onChange={(e) => setSyncDictionary(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-700 text-emerald-600 focus:ring-emerald-500 bg-slate-900"
                />
                <span className="flex items-center gap-1">
                  <BookOpen size={13} className="text-purple-400" />
                  Save to Reusable Dictionary
                </span>
              </label>

              {hasUnsavedChanges && (
                <button
                  onClick={handleRevertAll}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw size={13} />
                  Revert
                </button>
              )}

              <button
                onClick={handleSave}
                disabled={saving || !hasUnsavedChanges}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 shadow-md ${
                  hasUnsavedChanges
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-900/30'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
                }`}
              >
                <Save size={14} className={saving ? 'animate-spin' : ''} />
                <span>{saving ? 'Saving...' : hasUnsavedChanges ? 'Save Changes' : 'Saved'}</span>
              </button>

              {onToggleFullScreen && (
                <button
                  type="button"
                  onClick={onToggleFullScreen}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 transition-all ${
                    isFullScreen
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                  }`}
                  title={isFullScreen ? 'Exit Full Screen (Esc)' : 'Enlarge view (Hide sidebar & navbar)'}
                >
                  {isFullScreen ? (
                    <>
                      <Minimize2 size={13} className="text-amber-400" />
                      <span>Exit Full Screen</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 size={13} className="text-emerald-400" />
                      <span>Enlarge</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Table */}
          <div className={`overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60 ${isFullScreen ? 'max-h-[calc(100vh-210px)]' : 'max-h-[620px]'} overflow-y-auto`}>
            <table className="w-full min-w-[920px] text-left text-xs">
              <thead className="bg-slate-900/90 text-slate-400 text-[11px] uppercase tracking-wider sticky top-0 z-10 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-3 w-12 text-center shrink-0">Sr #</th>
                  <th className="py-3 px-3 w-36 min-w-[120px] max-w-[150px] text-emerald-400">Option Code</th>
                  <th className="py-3 px-4 w-48 min-w-[160px] max-w-[220px] text-slate-200">Option Value</th>
                  <th className="py-3 px-4 min-w-[300px] text-teal-300">Specification Details (Customer Description)</th>
                  <th className="py-3 px-4 w-36 min-w-[135px] text-center whitespace-nowrap">Option Type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {filteredSpecs.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="py-8 text-center text-slate-400">
                      No options match your search criteria.
                    </td>
                  </tr>
                ) : (
                  filteredSpecs.map((spec, idx) => {
                    const realIndex = specifications.findIndex(s => s.id === spec.id);
                    const isDirty = spec._isDirty;

                    return (
                      <tr
                        key={spec.id || idx}
                        className={`transition-colors group ${
                          isDirty ? 'bg-emerald-950/20' : 'hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-center text-slate-400 font-mono text-[11px] shrink-0">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-emerald-400 font-mono break-words text-xs">
                          {spec.option_code}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-200 w-48 max-w-[220px]">
                          <div
                            className="line-clamp-2 break-words text-xs leading-snug text-slate-200 select-text"
                            title={spec.option_value}
                          >
                            {spec.option_value}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 min-w-[300px]">
                          <div className="flex items-center gap-2 w-full">
                            <input
                              type="text"
                              value={spec.customer_description || ''}
                              onChange={(e) => handleDescriptionChange(realIndex, e.target.value)}
                              className="w-full min-w-[240px] bg-slate-900 border border-slate-700/80 rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 font-medium shadow-inner"
                              placeholder="Enter customer specification description..."
                            />
                            <button
                              type="button"
                              onClick={() => handleAutoConcatDescription(realIndex)}
                              title="Reset to default concatenated Code - Value"
                              className="p-2 text-slate-400 hover:text-emerald-400 rounded-lg hover:bg-slate-800 transition-colors shrink-0 border border-slate-700/60"
                            >
                              <RotateCcw size={13} />
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 w-36 min-w-[135px] shrink-0">
                          <select
                            value={spec.option_type || 'N/A'}
                            onChange={(e) => handleTypeChange(realIndex, e.target.value)}
                            className={`w-full min-w-[120px] border rounded-lg px-2.5 py-1.5 text-xs font-semibold focus:outline-none transition-colors ${
                              spec.option_type === 'Exterior'
                                ? 'bg-blue-500/10 text-blue-300 border-blue-500/30'
                                : spec.option_type === 'Interior'
                                ? 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                                : spec.option_type === 'Audio'
                                ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                                : spec.option_type === 'Technical'
                                ? 'bg-teal-500/10 text-teal-300 border-teal-500/30'
                                : 'bg-slate-900 text-slate-400 border-slate-700'
                            }`}
                          >
                            {OPTION_TYPES.map(t => (
                              <option key={t} value={t} className="bg-slate-900 text-white">{t}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Empty State when no vehicle is fetched yet */}
      {!vehicle && (
        <div className="glass-panel rounded-2xl p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto">
            <Sliders size={28} />
          </div>
          <h3 className="text-base font-bold text-white">Select Vehicle Parameters Above</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Pick your Model Year, Model Code, Katashiki, and SFX Order, then click <strong>Fetch Details</strong> to display and edit customer descriptions.
          </p>
        </div>
      )}
    </div>
  );
}
