import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Car,
  Search,
  Filter,
  Sliders,
  Palette,
  Edit2,
  Trash2,
  ExternalLink,
  Plus,
  RefreshCw,
  CheckCircle2,
  Clock,
  Layers,
  Save,
  Check,
  FileText,
  Sparkles,
  RotateCcw,
  GripVertical,
  ArrowUpRight,
  ArrowDownLeft
} from 'lucide-react';
import { api } from '../api/client';
import SearchableSelect from '../components/SearchableSelect';
import VehicleComparisonModal from '../components/VehicleComparisonModal';

export default function VehicleModels({ onSelectVehicle, showToast, isFullScreen = false }) {
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedBaseModel, setSelectedBaseModel] = useState('');
  const [selectedKatashiki, setSelectedKatashiki] = useState('');
  const [selectedSfx, setSelectedSfx] = useState('');
  const [onlyMaterialNo, setOnlyMaterialNo] = useState(true); // Default active: show only rows with Material Code
  const [filters, setFilters] = useState({
    years: [],
    katashikis: [],
    baseModels: [],
    sfxList: [],
    vehicleModels: []
  });

  // 4-Car Specification Comparison & Batch Editor State (Min 2, Max 4)
  const [selectedVehicleIds, setSelectedVehicleIds] = useState([]);
  const [selectedCarsCache, setSelectedCarsCache] = useState({}); // { [vehicleId]: carObject }
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);

  // Floating Comparison Dock placement: 'bottom' | 'top' or manual drag coordinates
  const [dockCorner, setDockCorner] = useState('bottom'); // 'bottom' | 'top'
  const [dockPos, setDockPos] = useState(null); // { left: number, top: number } | null
  const [isDraggingDock, setIsDraggingDock] = useState(false);
  const dragStartRef = React.useRef({ mouseX: 0, mouseY: 0, dockLeft: 0, dockTop: 0 });

  const handleDragStart = (e) => {
    e.preventDefault();
    setIsDraggingDock(true);
    const clientX = e.clientX ?? (e.touches && e.touches[0]?.clientX) ?? 0;
    const clientY = e.clientY ?? (e.touches && e.touches[0]?.clientY) ?? 0;

    const dockElem = document.getElementById('comparison-floating-dock');
    const rect = dockElem ? dockElem.getBoundingClientRect() : { left: 100, top: 100 };

    dragStartRef.current = {
      mouseX: clientX,
      mouseY: clientY,
      dockLeft: rect.left,
      dockTop: rect.top,
    };
  };

  React.useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isDraggingDock) return;
      const clientX = e.clientX ?? (e.touches && e.touches[0]?.clientX) ?? 0;
      const clientY = e.clientY ?? (e.touches && e.touches[0]?.clientY) ?? 0;

      const deltaX = clientX - dragStartRef.current.mouseX;
      const deltaY = clientY - dragStartRef.current.mouseY;

      const newLeft = Math.max(10, Math.min(window.innerWidth - 200, dragStartRef.current.dockLeft + deltaX));
      const newTop = Math.max(10, Math.min(window.innerHeight - 60, dragStartRef.current.dockTop + deltaY));

      setDockPos({ left: newLeft, top: newTop });
    };

    const handleMouseUp = () => {
      if (isDraggingDock) {
        setIsDraggingDock(false);
      }
    };

    if (isDraggingDock) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      window.addEventListener('touchmove', handleMouseMove);
      window.addEventListener('touchend', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('touchmove', handleMouseMove);
      window.removeEventListener('touchend', handleMouseUp);
    };
  }, [isDraggingDock]);

  const toggleDockCorner = () => {
    setDockPos(null); // Reset manual coordinates
    setDockCorner((prev) => (prev === 'bottom' ? 'top' : 'bottom'));
  };

  // Helper to retrieve car object by ID from cache or current vehicles list
  const getCarById = (id) => {
    return (
      selectedCarsCache[id] ||
      vehicles.find((v) => v.id === id) ||
      null
    );
  };

  // Active Base Model (part before '-') of the selected vehicle(s)
  const activeBaseModel = React.useMemo(() => {
    if (selectedVehicleIds.length === 0) return null;
    const firstCar = getCarById(selectedVehicleIds[0]);
    if (!firstCar) return null;
    return firstCar.katashiki && firstCar.katashiki.includes('-')
      ? firstCar.katashiki.split('-')[0].trim()
      : (firstCar.katashiki || '').trim();
  }, [selectedVehicleIds, vehicles, selectedCarsCache]);

  // When comparison selection is active, block changing model or filters
  const isComparisonActive = selectedVehicleIds.length > 0;

  const handleBlockedFilterClick = (e) => {
    if (isComparisonActive) {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (showToast) {
        showToast({
          type: 'warning',
          title: 'Model Change Not Allowed',
          message: 'While comparing, changing model is not allowed. Clear selected vehicles first.',
        });
      }
      return true;
    }
    return false;
  };

  const handleToggleVehicleSelection = (vehicleId) => {
    const targetCar = getCarById(vehicleId) || vehicles.find((v) => v.id === vehicleId);
    if (!targetCar) return;

    const targetBaseModel = targetCar.katashiki && targetCar.katashiki.includes('-')
      ? targetCar.katashiki.split('-')[0].trim()
      : (targetCar.katashiki || '').trim();

    setSelectedVehicleIds((prev) => {
      if (prev.includes(vehicleId)) {
        return prev.filter((id) => id !== vehicleId);
      } else {
        // Enforce strict Base Model rule: Only vehicles with the SAME first half before '-' are allowed!
        if (prev.length > 0 && activeBaseModel && targetBaseModel !== activeBaseModel) {
          if (showToast) {
            showToast({
              type: 'warning',
              title: 'Different Model Not Allowed',
              message: `Comparison is only allowed between cars with the same Base Model (${activeBaseModel}). ${targetCar.katashiki} is ${targetBaseModel}.`,
            });
          }
          return prev;
        }

        if (prev.length >= 4) {
          if (showToast) {
            showToast({
              type: 'warning',
              title: 'Maximum Reached',
              message: 'Comparison is limited to a maximum of 4 vehicles.',
            });
          }
          return prev;
        }

        // Cache the newly selected vehicle object
        setSelectedCarsCache((cache) => ({ ...cache, [targetCar.id]: targetCar }));
        return [...prev, vehicleId];
      }
    });
  };

  const handleClearSelection = () => {
    setSelectedVehicleIds([]);
    setSelectedCarsCache({});
  };

  const handleOpenComparison = () => {
    if (selectedVehicleIds.length < 2) {
      if (showToast) {
        showToast({
          type: 'warning',
          title: 'Select at least 2 vehicles',
          message: 'Please select between 2 and 4 vehicles to compare.',
        });
      }
      return;
    }
    setIsCompareModalOpen(true);
  };

  // Edit Modal State
  const [editingVehicle, setEditingVehicle] = useState(null);
  const [editForm, setEditForm] = useState({
    model_year: '',
    katashiki: '',
    sfx: '',
    material_no: '',
    car_name: '',
    car_description: '',
  });
  const [saveLoading, setSaveLoading] = useState(false);

  // Delete Confirmation State
  const [deletingId, setDeletingId] = useState(null);

  // Saving state tracker for inline row edits: { [vehicleId]: boolean }
  const [savingRows, setSavingRows] = useState({});

  const fetchVehicles = async () => {
    try {
      setLoading(true);
      const res = await api.getVehicles({
        search,
        modelYear: selectedYear,
        baseModel: selectedBaseModel,
        katashiki: selectedKatashiki,
        sfx: selectedSfx,
        hasMaterialNo: onlyMaterialNo ? 'true' : '',
      });
      if (res.success) {
        setVehicles(res.data);
      }
    } catch (err) {
      if (showToast) showToast({ type: 'error', title: 'Error', message: err.message });
    } finally {
      setLoading(false);
    }
  };

  const fetchFilters = async () => {
    try {
      const res = await api.getVehicleFilters();
      if (res.success) {
        setFilters(res.filters);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchFilters();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchVehicles();
    }, 200);
    return () => clearTimeout(timer);
  }, [search, selectedYear, selectedBaseModel, selectedKatashiki, selectedSfx, onlyMaterialNo]);

  // Master vehicles list used for populating cascading dropdowns
  const masterList = (filters.vehicleModels && filters.vehicleModels.length > 0)
    ? filters.vehicleModels
    : vehicles.map((v) => ({
        ...v,
        base_model: v.katashiki && v.katashiki.includes('-')
          ? v.katashiki.split('-')[0].trim()
          : (v.katashiki || '').trim(),
        sfx: (v.sfx || '').trim(),
        material_no: (v.material_no || '').trim()
      }));

  // Filtered master list according to Material Code toggle (affects ALL cascading dropdowns)
  const scopedMasterList = onlyMaterialNo
    ? masterList.filter((v) => v.material_no && String(v.material_no).trim() !== '')
    : masterList;

  // Auto-validate active filters when toggle changes so user isn't stuck on an invalid option
  useEffect(() => {
    if (onlyMaterialNo) {
      if (selectedKatashiki) {
        const stillValid = scopedMasterList.some((v) => v.katashiki === selectedKatashiki);
        if (!stillValid) setSelectedKatashiki('');
      }
      if (selectedBaseModel) {
        const stillValid = scopedMasterList.some((v) => v.base_model === selectedBaseModel);
        if (!stillValid) setSelectedBaseModel('');
      }
      if (selectedSfx) {
        const stillValid = scopedMasterList.some((v) => v.sfx === selectedSfx);
        if (!stillValid) setSelectedSfx('');
      }
      if (selectedYear) {
        const stillValid = scopedMasterList.some((v) => String(v.model_year) === String(selectedYear));
        if (!stillValid) setSelectedYear('');
      }
    }
  }, [onlyMaterialNo]);

  // 1. Model Year Options (Scoped to Material Code toggle)
  const availableYears = Array.from(
    new Set(scopedMasterList.map((v) => String(v.model_year)).filter(Boolean))
  ).sort((a, b) => b.localeCompare(a));

  const yearOptions = [
    { value: '', label: 'All Model Years' },
    ...availableYears.map((y) => ({
      value: String(y),
      label: String(y),
    })),
  ];

  // 2. Base Model Options (1st digit/prefix, e.g. GGN225L)
  const availableBaseModels = Array.from(
    new Set(
      scopedMasterList
        .filter((v) => !selectedYear || String(v.model_year) === String(selectedYear))
        .map((v) => v.base_model)
        .filter(Boolean)
    )
  ).sort();

  const baseModelOptions = [
    { value: '', label: 'All Base Models' },
    ...availableBaseModels.map((bm) => {
      // Count unique Katashikis (Full Models) under this base model, skipping duplicates!
      const uniqueKatashikis = new Set(
        scopedMasterList
          .filter(
            (v) => (!selectedYear || String(v.model_year) === String(selectedYear)) && v.base_model === bm
          )
          .map((v) => v.katashiki?.trim())
          .filter(Boolean)
      );
      const count = uniqueKatashikis.size;
      return {
        value: bm,
        label: `${bm} (${count})`,
      };
    }),
  ];

  // 3. Full Katashiki Options (2nd box with both numbers, e.g. GGN225L-DTTHKV)
  // If selectedBaseModel is chosen, ONLY show Katashikis starting with that base model!
  const availableKatashikis = Array.from(
    new Set(
      scopedMasterList
        .filter((v) => {
          if (selectedYear && String(v.model_year) !== String(selectedYear)) return false;
          if (selectedBaseModel && v.base_model !== selectedBaseModel) return false;
          return true;
        })
        .map((v) => v.katashiki?.trim())
        .filter(Boolean)
    )
  ).sort();

  const katashikiOptions = [
    {
      value: '',
      label: selectedBaseModel ? `All ${selectedBaseModel} Models` : 'All Full Models (Both Numbers)'
    },
    ...availableKatashikis.map((k) => {
      // Count unique SFX numbers under this Katashiki (Full Model)
      const matchingVehicles = scopedMasterList.filter((v) => {
        if (selectedYear && String(v.model_year) !== String(selectedYear)) return false;
        if (selectedBaseModel && v.base_model !== selectedBaseModel) return false;
        return v.katashiki === k;
      });
      const uniqueSfx = new Set(
        matchingVehicles
          .map((v) => v.sfx?.trim())
          .filter(Boolean)
      );
      const sfxCount = uniqueSfx.size;
      return {
        value: k,
        label: `${k} (${sfxCount})`,
      };
    }),
  ];

  // 4. SFX Options (SearchableSelect) with concatenated Material No.
  const availableSfxList = Array.from(
    new Set(
      scopedMasterList
        .filter((v) => {
          if (selectedYear && String(v.model_year) !== String(selectedYear)) return false;
          if (selectedBaseModel && v.base_model !== selectedBaseModel) return false;
          if (selectedKatashiki && v.katashiki !== selectedKatashiki) return false;
          return true;
        })
        .map((v) => v.sfx?.trim())
        .filter(Boolean)
    )
  ).sort();

  const sfxOptions = [
    { value: '', label: 'All SFX Nos.' },
    ...availableSfxList.map((s) => {
      const matchingVehicles = scopedMasterList.filter((v) => {
        if (selectedYear && String(v.model_year) !== String(selectedYear)) return false;
        if (selectedBaseModel && v.base_model !== selectedBaseModel) return false;
        if (selectedKatashiki && v.katashiki !== selectedKatashiki) return false;
        return v.sfx?.trim() === s;
      });
      const matNos = Array.from(
        new Set(
          matchingVehicles
            .map((v) => v.material_no?.trim())
            .filter(Boolean)
        )
      );
      const matSuffix = matNos.length > 0 ? ` - ${matNos.join(', ')}` : '';
      return {
        value: s,
        label: `SFX: ${s}${matSuffix}`,
      };
    }),
  ];

  const handleYearChange = (newYear) => {
    setSelectedYear(newYear);
    if (newYear) {
      if (selectedKatashiki) {
        const stillValid = scopedMasterList.some(
          (v) => String(v.model_year) === String(newYear) && v.katashiki === selectedKatashiki
        );
        if (!stillValid) setSelectedKatashiki('');
      }
      if (selectedBaseModel) {
        const stillValid = scopedMasterList.some(
          (v) => String(v.model_year) === String(newYear) && v.base_model === selectedBaseModel
        );
        if (!stillValid) setSelectedBaseModel('');
      }
      if (selectedSfx) {
        const stillValid = scopedMasterList.some(
          (v) => String(v.model_year) === String(newYear) && v.sfx === selectedSfx
        );
        if (!stillValid) setSelectedSfx('');
      }
    }
  };

  const handleBaseModelChange = (newBaseModel) => {
    setSelectedBaseModel(newBaseModel);
    if (selectedKatashiki && newBaseModel) {
      const match = scopedMasterList.find((v) => v.katashiki === selectedKatashiki);
      if (match && match.base_model !== newBaseModel) {
        setSelectedKatashiki('');
      }
    }
    if (selectedSfx && newBaseModel) {
      const sfxValid = scopedMasterList.some(
        (v) => v.base_model === newBaseModel && v.sfx === selectedSfx
      );
      if (!sfxValid) setSelectedSfx('');
    }
  };

  const handleKatashikiChange = (newKatashiki) => {
    setSelectedKatashiki(newKatashiki);
    if (newKatashiki) {
      const match = scopedMasterList.find((v) => v.katashiki === newKatashiki);
      const prefix = match ? match.base_model : (newKatashiki.includes('-') ? newKatashiki.split('-')[0].trim() : '');
      if (prefix && prefix !== selectedBaseModel) {
        setSelectedBaseModel(prefix);
      }
      if (selectedSfx) {
        const sfxValid = scopedMasterList.some(
          (v) => v.katashiki === newKatashiki && v.sfx === selectedSfx
        );
        if (!sfxValid) setSelectedSfx('');
      }
    }
  };

  const handleClearAllFilters = () => {
    setSearch('');
    setSelectedYear('');
    setSelectedBaseModel('');
    setSelectedKatashiki('');
    setSelectedSfx('');
  };

  const hasActiveFilters = Boolean(
    search || selectedYear || selectedBaseModel || selectedKatashiki || selectedSfx
  );

  // Handle local typing in table row for Car Name & Description
  const handleRowChange = (id, field, value) => {
    setVehicles((prev) =>
      prev.map((v) => (v.id === id ? { ...v, [field]: value, isDirty: true } : v))
    );
  };

  // Save Car Name, Description & Material No. for a specific row
  const handleSaveCarDetails = async (v) => {
    try {
      setSavingRows((prev) => ({ ...prev, [v.id]: true }));
      const res = await api.updateCarDetails(v.id, {
        car_name: v.car_name || '',
        car_description: v.car_description || '',
        material_no: v.material_no || '',
        sfx: v.sfx || '',
      });
      if (res.success) {
        setVehicles((prev) =>
          prev.map((item) =>
            item.id === v.id ? { ...item, isDirty: false, justSaved: true } : item
          )
        );
        fetchFilters(); // Refresh filters so SFX - Material No. updates in cascading select
        setTimeout(() => {
          setVehicles((prev) =>
            prev.map((item) => (item.id === v.id ? { ...item, justSaved: false } : item))
          );
        }, 2500);

        if (showToast) {
          showToast({
            type: 'success',
            title: 'Car Details Saved',
            message: `Updated "${v.car_name || v.katashiki}" details successfully.`
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Save Failed', message: err.message });
      }
    } finally {
      setSavingRows((prev) => ({ ...prev, [v.id]: false }));
    }
  };

  const handleOpenEdit = (v) => {
    setEditingVehicle(v);
    setEditForm({
      model_year: v.model_year,
      katashiki: v.katashiki || '',
      sfx: v.sfx || '',
      material_no: v.material_no || '',
      car_name: v.car_name || '',
      car_description: v.car_description || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingVehicle) return;
    try {
      setSaveLoading(true);
      const res = await api.updateVehicle(editingVehicle.id, editForm);
      if (res.success) {
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Vehicle Updated',
            message: 'Vehicle metadata and car details saved successfully.'
          });
        }
        setEditingVehicle(null);
        fetchVehicles();
      }
    } catch (err) {
      if (showToast) showToast({ type: 'error', title: 'Update Failed', message: err.message });
    } finally {
      setSaveLoading(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      const res = await api.deleteVehicle(id);
      if (res.success) {
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Vehicle Deleted',
            message: 'Vehicle and associated records removed.'
          });
        }
        setDeletingId(null);
        fetchVehicles();
      }
    } catch (err) {
      if (showToast) showToast({ type: 'error', title: 'Delete Failed', message: err.message });
    }
  };

  const displayVehicles = onlyMaterialNo
    ? vehicles.filter((v) => v.material_no && String(v.material_no).trim() !== '')
    : vehicles;

  return (
    <div className="space-y-5 animate-in fade-in duration-200 pb-44">
      {/* Header & Cascading Filter Controls */}
      <div className="glass-panel rounded-2xl p-5 shadow-xl border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3.5 border-b border-slate-800/80">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Car size={18} className="text-emerald-400" />
              Vehicle Model Directory
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Type marketing <strong className="text-amber-400">Car Name</strong> and{' '}
              <strong className="text-amber-400">Car Description</strong> directly in each row to display on customer PDF spec sheets.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            {/* Material Code Only Toggle Button (Default Active) */}
            <button
              type="button"
              onClick={(e) => {
                if (handleBlockedFilterClick(e)) return;
                setOnlyMaterialNo((prev) => !prev);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all border shadow-sm active:scale-95 ${
                onlyMaterialNo
                  ? 'bg-emerald-600 hover:bg-emerald-500 !text-white border-emerald-500 shadow-emerald-900/30'
                  : 'bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-400 border-slate-300 dark:border-slate-700'
              } ${isComparisonActive ? 'opacity-60 cursor-not-allowed' : ''}`}
              style={onlyMaterialNo ? { color: '#ffffff' } : {}}
              title={
                isComparisonActive
                  ? 'While comparing, changing model or filters is not allowed. Clear comparison first.'
                  : onlyMaterialNo
                  ? 'Filter is ACTIVE: Showing ONLY vehicles with Material Code entered. Click to show all.'
                  : 'Showing ALL vehicles. Click to show only vehicles with Material Code.'
              }
            >
              <div
                className={`w-2 h-2 rounded-full ${
                  onlyMaterialNo ? 'bg-white animate-pulse' : 'bg-slate-400 dark:bg-slate-600'
                }`}
                style={onlyMaterialNo ? { backgroundColor: '#ffffff' } : {}}
              />
              <span style={onlyMaterialNo ? { color: '#ffffff' } : {}}>
                Material Code:{' '}
                <strong style={onlyMaterialNo ? { color: '#ffffff' } : {}}>
                  {onlyMaterialNo ? 'Entered Only' : 'All Cars'}
                </strong>
              </span>
            </button>

            {/* Compare & Batch Edit Button (if 2+ vehicles selected) */}
            {selectedVehicleIds.length >= 2 && (
              <button
                type="button"
                onClick={handleOpenComparison}
                className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-md shadow-emerald-950/40 flex items-center gap-1.5 transition-all ring-2 ring-emerald-500/40 animate-pulse"
                title="Compare and batch edit specifications across selected vehicles"
              >
                <Sliders size={13} />
                <span>Compare & Batch Edit ({selectedVehicleIds.length})</span>
              </button>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={(e) => {
                  if (handleBlockedFilterClick(e)) return;
                  handleClearAllFilters();
                }}
                className={`px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition-colors shadow-sm ${
                  isComparisonActive ? 'opacity-60 cursor-not-allowed' : ''
                }`}
                title={
                  isComparisonActive
                    ? 'While comparing, changing model is not allowed. Clear comparison first.'
                    : 'Reset all active filters'
                }
              >
                <RotateCcw size={13} className="text-amber-400" />
                <span>Reset Filters</span>
              </button>
            )}
            <div className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-400 font-medium">
              Showing <strong className="text-emerald-400 font-bold">{displayVehicles.length}</strong> vehicles
            </div>
            <button
              type="button"
              onClick={() => {
                fetchVehicles();
                fetchFilters();
              }}
              className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl border border-slate-700 transition-colors"
              title="Refresh Table & Filters"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin text-emerald-400' : ''} />
            </button>
          </div>
        </div>

        {/* 5-Column Search & Cascading Filter Controls Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 items-end">
          {/* 1. Global Search */}
          <div
            onClickCapture={isComparisonActive ? handleBlockedFilterClick : undefined}
            className={isComparisonActive ? 'cursor-not-allowed opacity-60' : ''}
            title={isComparisonActive ? 'While comparing, changing model is not allowed. Clear comparison first.' : ''}
          >
            <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
              Search Text
            </label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                disabled={isComparisonActive}
                onChange={(e) => {
                  if (isComparisonActive) return;
                  setSearch(e.target.value);
                }}
                placeholder="Search Katashiki, SFX, Name..."
                className={`w-full bg-slate-900 border border-slate-700/80 focus:border-emerald-500 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none transition-colors ${
                  isComparisonActive ? 'cursor-not-allowed' : ''
                }`}
              />
            </div>
          </div>

          {/* 2. Model Year Filter */}
          <div
            onClickCapture={isComparisonActive ? handleBlockedFilterClick : undefined}
            className={isComparisonActive ? 'cursor-not-allowed opacity-60' : ''}
            title={isComparisonActive ? 'While comparing, changing model is not allowed. Clear comparison first.' : ''}
          >
            <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
              Model Year
            </label>
            <SearchableSelect
              options={yearOptions}
              value={selectedYear}
              onChange={(val) => {
                if (isComparisonActive) {
                  handleBlockedFilterClick();
                  return;
                }
                handleYearChange(val);
              }}
              placeholder="All Model Years"
              isClearable={!isComparisonActive}
              isDisabled={isComparisonActive}
            />
          </div>

          {/* 3. Base Model / Prefix Filter (e.g. GGN225L) */}
          <div
            onClickCapture={isComparisonActive ? handleBlockedFilterClick : undefined}
            className={isComparisonActive ? 'cursor-not-allowed opacity-60' : ''}
            title={isComparisonActive ? 'While comparing, changing model is not allowed. Clear comparison first.' : ''}
          >
            <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1 flex items-center justify-between">
              <span>1. Base Model</span>
              <span className="text-[10px] text-emerald-400 font-mono font-bold">e.g. GGN225L</span>
            </label>
            <SearchableSelect
              options={baseModelOptions}
              value={selectedBaseModel}
              onChange={(val) => {
                if (isComparisonActive) {
                  handleBlockedFilterClick();
                  return;
                }
                handleBaseModelChange(val);
              }}
              placeholder="All Base Models"
              isClearable={!isComparisonActive}
              isDisabled={isComparisonActive}
              isMono={true}
            />
          </div>

          {/* 4. Full Katashiki Filter (e.g. GGN225L-DTTHKV) */}
          <div
            onClickCapture={isComparisonActive ? handleBlockedFilterClick : undefined}
            className={isComparisonActive ? 'cursor-not-allowed opacity-60' : ''}
            title={isComparisonActive ? 'While comparing, changing model is not allowed. Clear comparison first.' : ''}
          >
            <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1 flex items-center justify-between">
              <span>2. Full Model</span>
              <span className="text-[10px] text-teal-400 font-mono font-bold">Both Numbers</span>
            </label>
            <SearchableSelect
              options={katashikiOptions}
              value={selectedKatashiki}
              onChange={(val) => {
                if (isComparisonActive) {
                  handleBlockedFilterClick();
                  return;
                }
                handleKatashikiChange(val);
              }}
              placeholder="All Full Models"
              isClearable={!isComparisonActive}
              isDisabled={isComparisonActive}
              isMono={true}
            />
          </div>

          {/* 5. SFX No. Filter (SearchableSelect) */}
          <div
            onClickCapture={isComparisonActive ? handleBlockedFilterClick : undefined}
            className={isComparisonActive ? 'cursor-not-allowed opacity-60' : ''}
            title={isComparisonActive ? 'While comparing, changing model is not allowed. Clear comparison first.' : ''}
          >
            <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1 flex items-center justify-between">
              <span>3. SFX No.</span>
              <span className="text-[10px] text-amber-400 font-mono font-bold">e.g. L8</span>
            </label>
            <SearchableSelect
              options={sfxOptions}
              value={selectedSfx}
              onChange={(val) => {
                if (isComparisonActive) {
                  handleBlockedFilterClick();
                  return;
                }
                setSelectedSfx(val);
              }}
              placeholder="All SFX Nos."
              isClearable={!isComparisonActive}
              isDisabled={isComparisonActive}
              isMono={true}
            />
          </div>
        </div>
      </div>

      {/* Vehicles Table */}
      <div className="glass-panel rounded-2xl overflow-hidden shadow-2xl border border-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 border-b border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-3.5 px-3 w-12 text-center">
                  <span className="text-emerald-400 font-bold" title="Select 2 to 4 cars to compare & batch edit">
                    Compare
                  </span>
                </th>
                <th className="py-3.5 px-4 min-w-[140px]">Katashiki (Model)</th>
                <th className="py-3.5 px-3 min-w-[85px] text-center">
                  <span className="text-amber-300 font-bold">SFX No.</span>
                </th>
                <th className="py-3.5 px-3 min-w-[150px]">
                  <span className="flex items-center gap-1.5 text-amber-300">
                    <Layers size={13} />
                    Material No.
                  </span>
                </th>
                <th className="py-3.5 px-3 min-w-[220px]">
                  <span className="flex items-center gap-1.5 text-amber-300">
                    <FileText size={13} />
                    Car Marketing Name (PDF)
                  </span>
                </th>
                <th className="py-3.5 px-3 min-w-[280px]">
                  <span className="flex items-center gap-1.5 text-amber-300">
                    <Sparkles size={13} />
                    Car Description (PDF Summary)
                  </span>
                </th>
                <th className="py-3.5 px-3 text-center min-w-[70px]">Year</th>
                <th className="py-3.5 px-3 min-w-[120px]">Specs & Options</th>
                <th className="py-3.5 px-3 min-w-[110px]">Paints</th>
                <th className="py-3.5 px-4 text-right min-w-[130px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan="10" className="py-12 text-center text-slate-400">
                    <div className="inline-flex items-center gap-2">
                      <RefreshCw size={16} className="animate-spin text-emerald-400" />
                      Loading vehicle models...
                    </div>
                  </td>
                </tr>
              ) : displayVehicles.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-12 text-center text-slate-400 space-y-1">
                    <p className="font-semibold text-slate-300">
                      {onlyMaterialNo
                        ? 'No vehicle records found with a Material Code entered.'
                        : 'No vehicle records found matching your filters.'}
                    </p>
                    {onlyMaterialNo && (
                      <p className="text-xs text-slate-500">
                        Turn off the &quot;Material Code: Entered Only&quot; toggle above to view and assign Material Codes to all cars.
                      </p>
                    )}
                  </td>
                </tr>
              ) : (
                displayVehicles.map((v) => {
                  const isSaving = savingRows[v.id];
                  const isSelected = selectedVehicleIds.includes(v.id);
                  const isLimitReached = selectedVehicleIds.length >= 4;

                  const vBaseModel = v.katashiki && v.katashiki.includes('-')
                    ? v.katashiki.split('-')[0].trim()
                    : (v.katashiki || '').trim();

                  const isDifferentBaseModel = Boolean(activeBaseModel && vBaseModel !== activeBaseModel);
                  const isCheckboxDisabled = (!isSelected && isLimitReached) || (!isSelected && isDifferentBaseModel);

                  let checkboxTooltip = 'Select vehicle for multi-car comparison';
                  if (!isSelected) {
                    if (isDifferentBaseModel) {
                      checkboxTooltip = `Not allowed: Different Base Model (${vBaseModel}). Only "${activeBaseModel}" can be compared together.`;
                    } else if (isLimitReached) {
                      checkboxTooltip = 'Maximum 4 vehicles allowed for comparison';
                    }
                  }

                  return (
                    <tr
                      key={v.id}
                      className={`hover:bg-slate-800/30 transition-colors group ${
                        isSelected
                          ? 'bg-emerald-950/20'
                          : isDifferentBaseModel
                          ? 'opacity-60'
                          : ''
                      }`}
                    >
                      {/* Compare Selection Checkbox (Min 2, Max 4 - Strict Same Base Model) */}
                      <td className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={isCheckboxDisabled}
                          onChange={() => handleToggleVehicleSelection(v.id)}
                          className={`w-4 h-4 rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-emerald-500 accent-emerald-500 cursor-pointer ${
                            isDifferentBaseModel && !isSelected
                              ? 'opacity-20 cursor-not-allowed'
                              : isCheckboxDisabled
                              ? 'opacity-30 cursor-not-allowed'
                              : ''
                          }`}
                          title={checkboxTooltip}
                        />
                      </td>

                      {/* Model No (Katashiki) */}
                      <td className="py-3 px-4 font-mono">
                        <div className="font-bold text-white text-xs">
                          {v.katashiki && v.katashiki.includes('-') ? (
                            <div className="flex items-center gap-0.5">
                              <span className="text-emerald-400 font-bold">{v.katashiki.split('-')[0]}</span>
                              <span className="text-slate-300">-{v.katashiki.split('-').slice(1).join('-')}</span>
                            </div>
                          ) : (
                            <span>{v.katashiki || '-'}</span>
                          )}
                        </div>
                      </td>

                      {/* SFX No */}
                      <td className="py-3 px-3 text-center">
                        {v.sfx ? (
                          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono font-bold text-xs inline-block shadow-sm">
                            {v.sfx}
                          </span>
                        ) : (
                          <span className="text-slate-600 font-mono text-xs">—</span>
                        )}
                      </td>

                      {/* Manual Typing: Material No. */}
                      <td className="py-2.5 px-3">
                        <div className="relative">
                          <input
                            type="text"
                            value={v.material_no || ''}
                            onChange={(e) => handleRowChange(v.id, 'material_no', e.target.value)}
                            onBlur={() => v.isDirty && handleSaveCarDetails(v)}
                            placeholder="e.g. MAT-10294"
                            className="w-full bg-slate-950/90 border border-slate-700 focus:border-amber-500 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none transition-colors font-mono font-medium shadow-inner"
                          />
                        </div>
                      </td>

                      {/* Manual Typing: Car Name for PDF */}
                      <td className="py-2.5 px-3">
                        <div className="relative">
                          <input
                            type="text"
                            value={v.car_name || ''}
                            onChange={(e) => handleRowChange(v.id, 'car_name', e.target.value)}
                            onBlur={() => v.isDirty && handleSaveCarDetails(v)}
                            placeholder="e.g. Hilux 4.0L V6 4x4 GR-Sport"
                            className="w-full bg-slate-950/90 border border-slate-700 focus:border-amber-500 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none transition-colors font-medium shadow-inner"
                          />
                        </div>
                      </td>

                      {/* Manual Typing: Car Description for PDF */}
                      <td className="py-2.5 px-3">
                        <div className="relative">
                          <textarea
                            rows={2}
                            value={v.car_description || ''}
                            onChange={(e) => handleRowChange(v.id, 'car_description', e.target.value)}
                            onBlur={() => v.isDirty && handleSaveCarDetails(v)}
                            placeholder="e.g. Premium dual-cab 4x4 pickup engineered for extreme reliability and executive luxury..."
                            className="w-full bg-slate-950/90 border border-slate-700 focus:border-amber-500 rounded-lg px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none transition-colors  overflow-hidden shadow-inner"
                          />
                        </div>
                      </td>

                      {/* Year */}
                      <td className="py-3 px-3 text-center font-mono text-slate-300 font-semibold text-xs">
                        {v.model_year}
                      </td>

                      {/* Specs */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="font-bold text-white">{v.specs_count}</span>
                          <span className="text-slate-500 text-[11px]">/ {v.technical_count}</span>
                        </div>
                        <div className="w-20 bg-slate-800 h-1 rounded-full overflow-hidden mt-1">
                          <div
                            className="h-full bg-emerald-500 rounded-full"
                            style={{ width: `${v.completion_status}%` }}
                          />
                        </div>
                      </td>

                      {/* Colour Renders */}
                      <td className="py-3 px-3">
                        <button
                          onClick={() => onSelectVehicle(v, 'color-images')}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold transition-all"
                        >
                          <Palette size={12} className="text-amber-400" />
                          <span>{v.colors_count} Paints</span>
                        </button>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Save Button for Row edits */}
                          {v.isDirty && (
                            <button
                              onClick={() => handleSaveCarDetails(v)}
                              disabled={isSaving}
                              title="Save Car Name & Description"
                              className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 shadow-md shadow-emerald-900/40 animate-pulse transition-all"
                            >
                              <Save size={12} />
                              <span>Save</span>
                            </button>
                          )}

                          {v.justSaved && (
                            <span
                              className="px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-[11px] font-bold flex items-center gap-1"
                              title="Saved to Database"
                            >
                              <Check size={12} />
                              <span>Saved</span>
                            </span>
                          )}

                          <button
                            onClick={() => onSelectVehicle(v, 'spec-master')}
                            title="Open Specification Master"
                            className="p-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 transition-colors"
                          >
                            <Sliders size={13} />
                          </button>

                          <button
                            onClick={() => onSelectVehicle(v, 'pdf-generator')}
                            title="Generate Customer PDF"
                            className="p-1.5 rounded-lg bg-teal-500/10 hover:bg-teal-500/20 text-teal-400 border border-teal-500/20 transition-colors"
                          >
                            <FileText size={13} />
                          </button>

                          <button
                            onClick={() => handleOpenEdit(v)}
                            title="Edit Vehicle Metadata"
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
                          >
                            <Edit2 size={13} />
                          </button>

                          <button
                            onClick={() => setDeletingId(v.id)}
                            title="Delete Vehicle"
                            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 transition-colors"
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

      {/* Edit Vehicle Metadata Modal */}
      {editingVehicle && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Edit2 size={16} className="text-emerald-400" />
              Edit Vehicle Metadata & PDF Details
            </h3>

            <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
              {/* Car Name & Car Description for PDF */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-amber-500/30 space-y-3">
                <div>
                  <label className="block text-amber-300 font-bold mb-1 flex items-center gap-1.5">
                    <FileText size={13} />
                    Car Marketing Name (PDF Title)
                  </label>
                  <input
                    type="text"
                    value={editForm.car_name}
                    onChange={(e) => setEditForm({ ...editForm, car_name: e.target.value })}
                    placeholder="e.g. Toyota Hilux 4.0L V6 4x4 GR-Sport"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white font-medium focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-amber-300 font-bold mb-1 flex items-center gap-1.5">
                    <Sparkles size={13} />
                    Car Marketing Description (PDF Summary)
                  </label>
                  <textarea
                    rows={2}
                    value={editForm.car_description}
                    onChange={(e) => setEditForm({ ...editForm, car_description: e.target.value })}
                    placeholder="e.g. Executive dual-cab pickup combining legendary durability with luxury interior comfort..."
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white font-medium focus:border-amber-500 focus:outline-none resize-none"
                  />
                </div>
              </div>

              {/* Model Year, Katashiki (Model), SFX No., and Material No. */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Model Year *</label>
                  <input
                    type="text"
                    required
                    value={editForm.model_year}
                    onChange={(e) => setEditForm({ ...editForm, model_year: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Katashiki (Model) *</label>
                  <input
                    type="text"
                    required
                    value={editForm.katashiki}
                    onChange={(e) => setEditForm({ ...editForm, katashiki: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-amber-300 font-semibold mb-1">SFX No. (Order)</label>
                  <input
                    type="text"
                    value={editForm.sfx || ''}
                    onChange={(e) => setEditForm({ ...editForm, sfx: e.target.value.toUpperCase() })}
                    placeholder="e.g. CM, CS"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono font-bold focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-amber-300 font-semibold mb-1">Material No.</label>
                  <input
                    type="text"
                    value={editForm.material_no || ''}
                    onChange={(e) => setEditForm({ ...editForm, material_no: e.target.value })}
                    placeholder="e.g. MAT-10294"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono font-bold focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingVehicle(null)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveLoading}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 !text-white font-semibold flex items-center gap-2 shadow-md shadow-emerald-900/30"
                  style={{ color: '#ffffff' }}
                >
                  {saveLoading ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Confirmation Modal */}
      {deletingId && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Trash2 size={16} className="text-rose-400" />
              Delete Vehicle Model
            </h3>
            <p className="text-xs text-slate-300">
              Are you sure you want to delete this vehicle model? All associated specifications,
              dictionary mappings, and colour image records for this vehicle will be permanently deleted.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                onClick={() => setDeletingId(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(deletingId)}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 !text-white text-xs font-bold shadow-md shadow-rose-900/30"
                style={{ color: '#ffffff' }}
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Floating Comparison Dock (Visible when 1+ vehicles selected) - Movable & Top Corner Toggle */}
      {selectedVehicleIds.length > 0 && (
        <div
          id="comparison-floating-dock"
          style={
            dockPos
              ? { left: `${dockPos.left}px`, top: `${dockPos.top}px`, position: 'fixed' }
              : undefined
          }
          className={`${
            dockPos
              ? 'z-[9900]'
              : dockCorner === 'top'
              ? 'fixed top-4 right-4 z-[9900]'
              : 'fixed bottom-6 left-1/2 -translate-x-1/2 z-[9900]'
          } bg-slate-900/95 backdrop-blur-md border border-slate-700/90 rounded-2xl px-4 py-2.5 shadow-2xl shadow-black/90 flex flex-wrap items-center justify-between gap-3 max-w-[96vw] animate-in slide-in-from-bottom-3 transition-shadow ${
            isDraggingDock ? 'ring-2 ring-emerald-500 shadow-emerald-950/80 cursor-grabbing' : ''
          }`}
        >
          {/* Drag Handle to move dock anywhere */}
          <div
            onMouseDown={handleDragStart}
            onTouchStart={handleDragStart}
            className="cursor-grab active:cursor-grabbing p-1 text-slate-400 hover:text-white shrink-0 rounded-lg hover:bg-slate-800 transition-colors"
            title="Click and drag to move this dock anywhere on screen"
          >
            <GripVertical size={16} />
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <div className="flex flex-col">
              <span className="text-xs font-bold text-white whitespace-nowrap">
                {selectedVehicleIds.length} of 4 Selected
              </span>
              {activeBaseModel && (
                <span className="text-[10px] text-emerald-400 font-mono font-bold tracking-tight">
                  Base Model: {activeBaseModel}
                </span>
              )}
            </div>
          </div>

          {/* Fully visible chips with no overflow clipping */}
          <div className="flex items-center gap-2 flex-wrap">
            {selectedVehicleIds.map((id, idx) => {
              const car = getCarById(id);
              if (!car) return null;
              return (
                <span
                  key={id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-800/90 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-mono whitespace-nowrap shadow-sm transition-colors"
                >
                  <span className="text-[10px] font-bold text-slate-400 font-sans">#{idx + 1}</span>
                  <span className="font-bold text-emerald-400">{car.katashiki}</span>
                  {car.sfx && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold text-[11px] border border-amber-500/30">
                      {car.sfx}
                    </span>
                  )}
                  {car.material_no && (
                    <span className="text-[10px] text-slate-400 font-mono">
                      {car.material_no}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleVehicleSelection(id);
                    }}
                    className="ml-1 w-4 h-4 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 transition-colors"
                    title="Remove from comparison"
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {/* Position Toggle Button: Move to Top Corner / Move to Bottom */}
            <button
              type="button"
              onClick={toggleDockCorner}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold border border-slate-700 transition-colors shrink-0 flex items-center gap-1"
              title={dockCorner === 'bottom' ? 'Dock to Top Corner' : 'Dock to Bottom Center'}
            >
              {dockCorner === 'bottom' ? (
                <>
                  <ArrowUpRight size={13} className="text-emerald-400" />
                  <span className="text-[11px] hidden sm:inline">Top Corner</span>
                </>
              ) : (
                <>
                  <ArrowDownLeft size={13} className="text-teal-400" />
                  <span className="text-[11px] hidden sm:inline">Bottom</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleClearSelection}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold border border-slate-700 transition-colors shrink-0"
            >
              Clear
            </button>

            <button
              type="button"
              disabled={selectedVehicleIds.length < 2}
              onClick={handleOpenComparison}
              className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-lg shrink-0 whitespace-nowrap ${
                selectedVehicleIds.length >= 2
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-emerald-950/50 ring-2 ring-emerald-500/50 animate-pulse cursor-pointer'
                  : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
              }`}
            >
              <Sliders size={13} />
              <span>
                {selectedVehicleIds.length < 2
                  ? 'Select 1 More Car'
                  : `Compare & Batch Edit (${selectedVehicleIds.length} Cars)`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* 4-Car Specification Comparison & Batch Matrix Modal (Single Modal) */}
      <VehicleComparisonModal
        isOpen={isCompareModalOpen}
        onClose={() => setIsCompareModalOpen(false)}
        selectedVehicleIds={selectedVehicleIds}
        onSaveSuccess={() => {
          fetchVehicles();
        }}
        showToast={showToast}
      />
    </div>
  );
}
