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
  ArrowDownLeft,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FileSpreadsheet,
  CheckSquare,
  X,
  Copy
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import SearchableSelect from '../components/SearchableSelect';
import VehicleComparisonModal from '../components/VehicleComparisonModal';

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

export default function VehicleModels({ onSelectVehicle, showToast, isFullScreen = false }) {
  const { canEdit, canDelete } = useAuth();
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
  const [isDockMinimized, setIsDockMinimized] = useState(false);
  const dragStartRef = React.useRef({ mouseX: 0, mouseY: 0, dockLeft: 0, dockTop: 0, width: 400, height: 60 });

  const handleDragStart = (e) => {
    // Ignore drags initiated on interactive elements
    if (e.target && e.target.closest('button, input, textarea, a, select')) return;
    if (e.type === 'mousedown' && e.button !== 0) return; // Only primary mouse button
    setIsDraggingDock(true);
    const clientX = e.clientX ?? (e.touches && e.touches[0]?.clientX) ?? 0;
    const clientY = e.clientY ?? (e.touches && e.touches[0]?.clientY) ?? 0;

    const dockElem = document.getElementById('comparison-floating-dock');
    const rect = dockElem ? dockElem.getBoundingClientRect() : { left: 100, top: 100, width: 620, height: 100 };

    dragStartRef.current = {
      mouseX: clientX,
      mouseY: clientY,
      dockLeft: rect.left,
      dockTop: rect.top,
      width: rect.width || 620,
      height: rect.height || 100,
    };
  };

  React.useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isDraggingDock) return;
      const clientX = e.clientX ?? (e.touches && e.touches[0]?.clientX) ?? 0;
      const clientY = e.clientY ?? (e.touches && e.touches[0]?.clientY) ?? 0;

      const deltaX = clientX - dragStartRef.current.mouseX;
      const deltaY = clientY - dragStartRef.current.mouseY;

      const dockW = dragStartRef.current.width || 620;
      const dockH = dragStartRef.current.height || 100;

      const maxLeft = Math.max(10, window.innerWidth - dockW - 10);
      const maxTop = Math.max(70, window.innerHeight - dockH - 10);

      const newLeft = Math.max(10, Math.min(maxLeft, dragStartRef.current.dockLeft + deltaX));
      const newTop = Math.max(70, Math.min(maxTop, dragStartRef.current.dockTop + deltaY));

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

  // Active Model Year of the selected vehicle(s) - all compared vehicles must have the same Model Year!
  const activeModelYear = React.useMemo(() => {
    if (selectedVehicleIds.length === 0) return null;
    const firstCar = getCarById(selectedVehicleIds[0]);
    if (!firstCar) return null;
    return firstCar.model_year ? String(firstCar.model_year).trim() : null;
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

    const targetModelYear = targetCar.model_year ? String(targetCar.model_year).trim() : '';

    // If starting a new comparison (first vehicle selected), clear search and variant-specific filters
    // so ALL available vehicles sharing the same Base Model & Model Year are immediately displayed!
    if (!selectedVehicleIds.includes(vehicleId) && selectedVehicleIds.length === 0) {
      setSearch('');
      setSelectedKatashiki('');
      setSelectedSfx('');
      setSelectedBaseModel(targetBaseModel);
      setSelectedYear(targetModelYear);
      setCurrentPage(1);
    }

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

        // Enforce strict Model Year rule: Only vehicles with the SAME Model Year are allowed!
        if (prev.length > 0 && activeModelYear && targetModelYear !== activeModelYear) {
          if (showToast) {
            showToast({
              type: 'warning',
              title: 'Different Model Year Not Allowed',
              message: `Comparison is only allowed between vehicles with the same Model Year (${activeModelYear}). Selected vehicle has Model Year ${targetModelYear || 'N/A'}.`,
            });
          }
          return prev;
        }

        // Cache the newly selected vehicle object (infinite number of vehicles supported for Excel export)
        setSelectedCarsCache((cache) => ({ ...cache, [targetCar.id]: targetCar }));
        return [...prev, vehicleId];
      }
    });
  };

  const handleClearSelection = () => {
    setSelectedVehicleIds([]);
    setSelectedCarsCache({});
  };

  // Excel Export Handler (infinite number of vehicles supported)
  const [exportingExcel, setExportingExcel] = useState(false);

  const handleExportExcel = async (ids = selectedVehicleIds) => {
    const idsToExport = Array.isArray(ids) && ids.length > 0 ? ids : selectedVehicleIds;
    if (!idsToExport || idsToExport.length === 0) {
      if (showToast) {
        showToast({
          type: 'warning',
          title: 'No Vehicles Selected',
          message: 'Please select at least one vehicle to export to Excel.',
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
      const baseName = activeBaseModel || 'Vehicles';
      a.download = `${baseName}_Comparison_Matrix_${idsToExport.length}_Cars_${Date.now()}.xlsx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      if (showToast) {
        showToast({
          type: 'success',
          title: 'Excel Export Successful',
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

  const handleOpenComparison = () => {
    if (selectedVehicleIds.length < 2) {
      if (showToast) {
        showToast({
          type: 'warning',
          title: 'Select at least 2 vehicles',
          message: 'Please select at least 2 vehicles to compare.',
        });
      }
      return;
    }

    if (selectedVehicleIds.length > 4) {
      if (showToast) {
        showToast({
          type: 'info',
          title: 'Comparing First 4 Vehicles',
          message: `Batch edit is limited to 4 vehicles on screen. Comparing the first 4 of ${selectedVehicleIds.length} selected vehicles. Use Excel Export to export all ${selectedVehicleIds.length} vehicles without limit.`,
        });
      }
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

  // Multi-Select & Bulk Delete State
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // Multi-select helpers for Bulk Delete
  const isAllCurrentPageSelected = vehicles.length > 0 && vehicles.every((v) => selectedIds.has(v.id));
  const isSomeCurrentPageSelected = vehicles.some((v) => selectedIds.has(v.id)) && !isAllCurrentPageSelected;

  const toggleSelectAll = () => {
    if (isAllCurrentPageSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        vehicles.forEach((v) => next.delete(v.id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        vehicles.forEach((v) => next.add(v.id));
        return next;
      });
    }
  };

  const toggleSelectItem = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    try {
      setBulkDeleting(true);
      const idsArray = Array.from(selectedIds);
      const res = await api.deleteVehicleBulk(idsArray);
      if (res.success) {
        setSelectedIds(new Set());
        setShowBulkDeleteModal(false);
        fetchVehicles();
        fetchFilters();
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Bulk Delete Complete',
            message: res.message || `Deleted ${idsArray.length} vehicle models.`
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

  // Saving state tracker for inline row edits: { [vehicleId]: boolean }
  const [savingRows, setSavingRows] = useState({});

  // Pagination State & Logic (Backend-powered)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25); // 10, 25, 50, 100, or 'all'
  const [totalVehicles, setTotalVehicles] = useState(0);
  const [backendTotalPages, setBackendTotalPages] = useState(1);

  const fetchVehicles = async () => {
    try {
      setLoading(true);
      const res = await api.getVehicles({
        search: search.trim(),
        modelYear: (isComparisonActive && activeModelYear) ? activeModelYear : selectedYear,
        baseModel: (isComparisonActive && activeBaseModel) ? activeBaseModel : selectedBaseModel,
        katashiki: isComparisonActive ? '' : selectedKatashiki,
        sfx: isComparisonActive ? '' : selectedSfx,
        hasMaterialNo: !canEdit ? 'true' : (onlyMaterialNo ? 'true' : ''),
        page: currentPage,
        limit: pageSize,
      });
      if (res.success) {
        setVehicles((prev) => {
          const dirtyRows = prev.filter((p) => p.isDirty);
          if (dirtyRows.length === 0) return res.data || [];
          const list = [...(res.data || [])];
          for (const item of dirtyRows) {
            const idx = list.findIndex((v) => v.id === item.id);
            if (idx >= 0) {
              list[idx] = { ...list[idx], ...item };
            } else {
              // Preserve rows that are currently being edited so they don't vanish while typing
              list.push(item);
            }
          }
          return list;
        });
        if (typeof res.total === 'number') setTotalVehicles(res.total);
        if (typeof res.totalPages === 'number') setBackendTotalPages(res.totalPages);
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

  // Real-time synchronization via WebSocket
  useEffect(() => {
    const handler = (e) => {
      if (['vehicles', 'excel'].includes(e.detail?.entity)) {
        fetchVehicles();
        fetchFilters();
      }
    };
    window.addEventListener('app:entity_change', handler);
    return () => window.removeEventListener('app:entity_change', handler);
  }, [currentPage, pageSize, search, selectedYear, selectedBaseModel, selectedKatashiki, selectedSfx, onlyMaterialNo, isComparisonActive, activeBaseModel, activeModelYear]);

  // Reset to page 1 whenever filters, search, or comparison state changes
  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedYear, selectedBaseModel, selectedKatashiki, selectedSfx, onlyMaterialNo, isComparisonActive]);

  // Debounced vehicle fetching when filters or pagination change
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchVehicles();
    }, 200);
    return () => clearTimeout(timer);
  }, [
    search,
    selectedYear,
    selectedBaseModel,
    selectedKatashiki,
    selectedSfx,
    onlyMaterialNo,
    isComparisonActive,
    activeBaseModel,
    activeModelYear,
    currentPage,
    pageSize,
  ]);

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
  const scopedMasterList = (!canEdit || onlyMaterialNo)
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
    if (isComparisonActive) {
      setSelectedKatashiki('');
      setSelectedSfx('');
      if (activeBaseModel) setSelectedBaseModel(activeBaseModel);
      if (activeModelYear) setSelectedYear(activeModelYear);
    } else {
      setSelectedYear('');
      setSelectedBaseModel('');
      setSelectedKatashiki('');
      setSelectedSfx('');
    }
  };

  const hasActiveFilters = isComparisonActive
    ? Boolean(search || selectedKatashiki || selectedSfx)
    : Boolean(search || selectedYear || selectedBaseModel || selectedKatashiki || selectedSfx);

  // Handle local typing in table row for Car Name & Description
  const handleRowChange = (id, field, value) => {
    setVehicles((prev) =>
      prev.map((v) => (v.id === id ? { ...v, [field]: value, isDirty: true } : v))
    );
  };

  // Save Car Name, Description & Material No. for a specific row
  const handleSaveCarDetails = async (v) => {
    if (!v || savingRows[v.id]) return;
    try {
      setSavingRows((prev) => ({ ...prev, [v.id]: true }));
      const res = await api.updateCarDetails(v.id, {
        car_name: v.car_name || '',
        car_description: v.car_description || '',
        material_no: v.material_no || '',
        sfx: v.sfx || '',
      });
      if (res.success) {
        const isMaterialRemoved = (!v.material_no || String(v.material_no).trim() === '') && (!canEdit || onlyMaterialNo);

        if (isMaterialRemoved) {
          // If Material Code was cleared while "Entered Only" filter is active,
          // hide that car immediately after saving and refresh backend counts
          setVehicles((prev) => prev.filter((item) => item.id !== v.id));
          fetchVehicles();
        } else {
          setVehicles((prev) =>
            prev.map((item) =>
              item.id === v.id ? { ...item, isDirty: false, justSaved: true } : item
            )
          );
          setTimeout(() => {
            setVehicles((prev) =>
              prev.map((item) => (item.id === v.id ? { ...item, justSaved: false } : item))
            );
          }, 2500);
        }

        fetchFilters(); // Refresh filters so SFX - Material No. updates in cascading select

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

  // Backend-driven pagination calculation
  const totalItems = totalVehicles;
  const effectivePageSize = pageSize === 'all' ? (totalItems || 1) : Number(pageSize);
  const totalPages = pageSize === 'all' ? 1 : (backendTotalPages || Math.max(1, Math.ceil(totalItems / effectivePageSize)));
  const startIndex = pageSize === 'all' ? 0 : (currentPage - 1) * effectivePageSize;
  const endIndex = pageSize === 'all' ? totalItems : Math.min(startIndex + vehicles.length, totalItems);

  // In backend pagination, vehicles returned by the backend is already the paginated set.
  // Rows being actively edited (isDirty) are preserved so they never vanish while typing.
  // Once saved, if Material Code is empty and "Material Code: Entered Only" is active, the row is hidden.
  const displayVehicles = (!canEdit || onlyMaterialNo)
    ? vehicles.filter((v) => v.isDirty || (v.material_no && String(v.material_no).trim() !== ''))
    : vehicles;
  const paginatedVehicles = displayVehicles;

  // Toggle selection of all currently displayed variants sharing the active base model
  const isAllBaseModelSelected = React.useMemo(() => {
    if (!displayVehicles || displayVehicles.length === 0 || selectedVehicleIds.length === 0) return false;
    return displayVehicles.every((v) => selectedVehicleIds.includes(v.id));
  }, [displayVehicles, selectedVehicleIds]);

  const handleToggleSelectAllBaseModel = () => {
    if (!displayVehicles || displayVehicles.length === 0) return;

    if (isAllBaseModelSelected) {
      // Deselect all displayed vehicles
      setSelectedVehicleIds((prev) => prev.filter((id) => !displayVehicles.some((v) => v.id === id)));
    } else {
      // Filter displayed vehicles that match active or target base model & model year
      const firstCar = displayVehicles[0];
      const targetBase = firstCar?.katashiki && firstCar.katashiki.includes('-')
        ? firstCar.katashiki.split('-')[0].trim()
        : (firstCar?.katashiki || '').trim();
      const targetMY = firstCar?.model_year ? String(firstCar.model_year).trim() : '';

      const matching = displayVehicles.filter((v) => {
        const bm = v.katashiki && v.katashiki.includes('-')
          ? v.katashiki.split('-')[0].trim()
          : (v.katashiki || '').trim();
        const my = v.model_year ? String(v.model_year).trim() : '';
        const matchBase = activeBaseModel ? bm === activeBaseModel : bm === targetBase;
        const matchYear = activeModelYear ? my === activeModelYear : my === targetMY;
        return matchBase && matchYear;
      });

      if (matching.length === 0) return;

      const newCache = { ...selectedCarsCache };
      const idsToAdd = [];
      for (const v of matching) {
        newCache[v.id] = v;
        if (!selectedVehicleIds.includes(v.id)) {
          idsToAdd.push(v.id);
        }
      }

      setSelectedCarsCache(newCache);
      setSelectedVehicleIds((prev) => [...prev, ...idsToAdd]);
    }
  };

  // Auto-clamp currentPage if it exceeds totalPages
  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);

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
            {/* Material Code filter toggle: fixed active for sales, toggleable for admin/marketing */}
            {!canEdit ? (
              <div
                className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 shadow-sm"
                title="Sales View: Showing only vehicle models with an assigned Material Code."
              >
                <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>
                  Material Code: <strong className="text-white">Assigned Only</strong>
                </span>
              </div>
            ) : (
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
            )}

            {/* Export Excel Button (if 1+ vehicles selected - infinite limit) */}
            {selectedVehicleIds.length > 0 && (
              <button
                type="button"
                onClick={() => handleExportExcel()}
                disabled={exportingExcel}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold shadow-md shadow-emerald-950/40 flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                title={`Export matrix Excel for all ${selectedVehicleIds.length} selected vehicles (infinite limit)`}
              >
                <FileSpreadsheet size={13} className={exportingExcel ? 'animate-spin' : ''} />
                <span>{exportingExcel ? 'Exporting...' : `Export Excel (${selectedVehicleIds.length})`}</span>
              </button>
            )}

            {/* Compare & Batch Edit Button (if 2+ vehicles selected) */}
            {selectedVehicleIds.length >= 2 && (
              <button
                type="button"
                onClick={handleOpenComparison}
                className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-md shadow-emerald-950/40 flex items-center gap-1.5 transition-all ring-2 ring-emerald-500/40 animate-pulse"
                title={selectedVehicleIds.length > 4 ? `Batch edit displays up to 4 vehicles on screen. Comparing first 4 of ${selectedVehicleIds.length} selected vehicles.` : "Compare and batch edit specifications across selected vehicles"}
              >
                <Sliders size={13} />
                <span>
                  {selectedVehicleIds.length > 4
                    ? `Compare First 4 Cars`
                    : `Compare & Batch Edit (${selectedVehicleIds.length})`}
                </span>
              </button>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                title="Reset active filters"
              >
                <RotateCcw size={13} className="text-amber-400" />
                <span>Reset Filters</span>
              </button>
            )}
            {/* Bulk Delete Selected Button (if canDelete & selectedIds.size > 0) */}
            {canDelete && selectedIds.size > 0 && (
              <div className="flex items-center gap-2 animate-in fade-in zoom-in-95">
                <button
                  type="button"
                  onClick={() => setShowBulkDeleteModal(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-rose-900/30 transition-all active:scale-95 cursor-pointer"
                >
                  <Trash2 size={13} />
                  <span>Delete Selected ({selectedIds.size})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium border border-slate-700 transition-colors cursor-pointer"
                >
                  Deselect
                </button>
              </div>
            )}

            <div className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-400 font-medium">
              Showing <strong className="text-emerald-400 font-bold">{totalItems}</strong> vehicles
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
          <div>
            <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 flex items-center justify-between">
              <span>Search Text</span>
              {isComparisonActive && activeBaseModel && (
                <span className="text-[10px] text-emerald-400 font-normal">
                  in {activeBaseModel}
                </span>
              )}
            </label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  isComparisonActive && activeBaseModel
                    ? `Search within ${activeBaseModel}...`
                    : "Search Katashiki, SFX, Name..."
                }
                className="w-full bg-slate-900 border border-slate-700/80 focus:border-emerald-500 rounded-xl pl-9 pr-8 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 rounded-full transition-colors cursor-pointer"
                  title="Clear search text"
                >
                  <X size={13} />
                </button>
              )}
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
                {canDelete && (
                  <th className="py-3.5 px-3 w-10 text-center shrink-0">
                    <input
                      type="checkbox"
                      checked={isAllCurrentPageSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = isSomeCurrentPageSelected;
                      }}
                      onChange={toggleSelectAll}
                      title={isAllCurrentPageSelected ? "Deselect Page" : "Select All on Page"}
                      className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-rose-600 focus:ring-rose-500 accent-rose-600 cursor-pointer"
                    />
                  </th>
                )}
                <th className="py-3.5 px-3 w-12 text-center">
                  {isComparisonActive ? (
                    <div className="flex flex-col items-center justify-center gap-0.5">
                      <input
                        type="checkbox"
                        checked={isAllBaseModelSelected}
                        onChange={handleToggleSelectAllBaseModel}
                        title={isAllBaseModelSelected ? "Deselect All Variants" : "Select All Variants for Excel Export"}
                        className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-emerald-500 accent-emerald-500 cursor-pointer"
                      />
                      <span className="text-[9px] text-emerald-400 font-bold leading-none">ALL</span>
                    </div>
                  ) : (
                    <span className="text-emerald-400 font-bold" title="Select vehicles to compare & export to Excel">
                      Compare
                    </span>
                  )}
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
                {/* Car Description column commented out as requested. Uncomment in future if needed
                <th className="py-3.5 px-3 min-w-[280px]">
                  <span className="flex items-center gap-1.5 text-amber-300">
                    <Sparkles size={13} />
                    Car Description (PDF Summary)
                  </span>
                </th>
                */}
                <th className="py-3.5 px-3 text-center min-w-[70px]">Year</th>
                <th className="py-3.5 px-3 min-w-[120px]">Specs & Options</th>
                <th className="py-3.5 px-3 min-w-[110px]">Colors</th>
                <th className="py-3.5 px-4 text-right min-w-[130px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={canDelete ? 10 : 9} className="py-12 text-center text-slate-400">
                    <div className="inline-flex items-center gap-2">
                      <RefreshCw size={16} className="animate-spin text-emerald-400" />
                      Loading vehicle models...
                    </div>
                  </td>
                </tr>
              ) : displayVehicles.length === 0 ? (
                <tr>
                  <td colSpan={canDelete ? 10 : 9} className="py-12 text-center text-slate-400 space-y-1">
                    <p className="font-semibold text-slate-300">
                      {isComparisonActive
                        ? `No other vehicles match Base Model "${activeBaseModel}" and Model Year "${activeModelYear}".`
                        : onlyMaterialNo
                        ? 'No vehicle records found with a Material Code entered.'
                        : 'No vehicle records found matching your filters.'}
                    </p>
                    {onlyMaterialNo && !isComparisonActive && (
                      <p className="text-xs text-slate-500">
                        Turn off the &quot;Material Code: Entered Only&quot; toggle above to view and assign Material Codes to all cars.
                      </p>
                    )}
                  </td>
                </tr>
              ) : (
                paginatedVehicles.map((v) => {
                  const isSaving = savingRows[v.id];
                  const isSelected = selectedVehicleIds.includes(v.id);
                  const isBulkSelected = selectedIds.has(v.id);
                  const checkboxTooltip = isSelected
                    ? 'Selected (click to deselect)'
                    : 'Select vehicle for Excel export & comparison';

                  return (
                    <tr
                      key={v.id}
                      className={`hover:bg-slate-800/30 transition-colors group ${
                        isBulkSelected
                          ? 'bg-rose-950/20 border-l-2 border-l-rose-500'
                          : isSelected
                          ? 'bg-emerald-950/20'
                          : ''
                      }`}
                    >
                      {/* Bulk Selection Checkbox */}
                      {canDelete && (
                        <td className="py-3 px-3 text-center shrink-0" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isBulkSelected}
                            onChange={() => toggleSelectItem(v.id)}
                            className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-rose-600 focus:ring-rose-500 accent-rose-600 cursor-pointer"
                            title={isBulkSelected ? "Deselect vehicle" : "Select vehicle for bulk delete"}
                          />
                        </td>
                      )}

                      {/* Compare Selection Checkbox (Unlimited for Excel export, max 4 for on-screen batch edit) */}
                      <td className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleVehicleSelection(v.id)}
                          className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-emerald-500 accent-emerald-500 cursor-pointer"
                          title={checkboxTooltip}
                        />
                      </td>

                      {/* Model No (Katashiki) */}
                      <td
                        className="py-3 px-4 font-mono whitespace-nowrap"
                        onCopy={(e) => {
                          const selection = window.getSelection()?.toString();
                          if (selection) {
                            e.clipboardData.setData('text/plain', selection.replace(/[\r\n]+/g, ''));
                            e.preventDefault();
                          }
                        }}
                      >
                        <div className="font-bold text-white text-xs inline-flex items-center gap-1.5 group/kat">
                          <span className="inline whitespace-nowrap">
                            {v.katashiki && v.katashiki.includes('-') ? (
                              <>
                                <span className="text-emerald-400 font-bold">{v.katashiki.split('-')[0]}</span>
                                <span className="text-slate-300">-{v.katashiki.split('-').slice(1).join('-')}</span>
                              </>
                            ) : (
                              v.katashiki || '-'
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (v.katashiki) {
                                navigator.clipboard.writeText(v.katashiki);
                                if (showToast) {
                                  showToast({
                                    type: 'success',
                                    title: 'Copied',
                                    message: `Copied "${v.katashiki}" to clipboard`,
                                  });
                                }
                              }
                            }}
                            className="opacity-0 group-hover/kat:opacity-100 p-0.5 rounded hover:bg-slate-700/80 text-slate-400 hover:text-white transition-opacity cursor-pointer"
                            title={`Copy "${v.katashiki}" to clipboard`}
                          >
                            <Copy size={11} />
                          </button>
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
                            readOnly={!canEdit}
                            onChange={(e) => canEdit && handleRowChange(v.id, 'material_no', e.target.value)}
                            onBlur={() => canEdit && v.isDirty && handleSaveCarDetails(v)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') e.target.blur();
                            }}
                            placeholder={canEdit ? 'e.g. MAT-10294' : '—'}
                            className={`w-full bg-slate-950/90 border ${canEdit ? 'border-slate-700 focus:border-amber-500' : 'border-slate-800/60 cursor-default opacity-80'} rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none transition-colors font-mono font-medium shadow-inner`}
                          />
                        </div>
                      </td>

                      {/* Manual Typing: Car Name for PDF */}
                      <td className="py-2.5 px-3">
                        <div className="relative">
                          <input
                            type="text"
                            value={v.car_name || ''}
                            readOnly={!canEdit}
                            onChange={(e) => canEdit && handleRowChange(v.id, 'car_name', e.target.value)}
                            onBlur={() => canEdit && v.isDirty && handleSaveCarDetails(v)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') e.target.blur();
                            }}
                            placeholder={canEdit ? 'e.g. Hilux 4.0L V6 4x4 GR-Sport' : '—'}
                            className={`w-full bg-slate-950/90 border ${canEdit ? 'border-slate-700 focus:border-amber-500' : 'border-slate-800/60 cursor-default opacity-80'} rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none transition-colors font-medium shadow-inner`}
                          />
                        </div>
                      </td>

                      {/* Manual Typing: Car Description for PDF - commented out as requested. Uncomment in future if needed
                      <td className="py-2.5 px-3">
                        <div className="relative">
                          <textarea
                            rows={2}
                            value={v.car_description || ''}
                            readOnly={!canEdit}
                            onChange={(e) => canEdit && handleRowChange(v.id, 'car_description', e.target.value)}
                            onBlur={() => canEdit && v.isDirty && handleSaveCarDetails(v)}
                            placeholder={canEdit ? 'e.g. Premium dual-cab 4x4 pickup engineered for extreme reliability and executive luxury...' : '—'}
                            className={`w-full bg-slate-950/90 border ${canEdit ? 'border-slate-700 focus:border-amber-500' : 'border-slate-800/60 cursor-default opacity-80'} rounded-lg px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none transition-colors overflow-hidden shadow-inner`}
                          />
                        </div>
                      </td>
                      */}

                      {/* Year */}
                      <td className="py-3 px-3 text-center font-mono font-semibold text-xs">
                        <span className={isSelected ? 'text-emerald-400 font-bold' : 'text-slate-300'}>
                          {v.model_year || '—'}
                        </span>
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
                        {canEdit ? (
                          <button
                            onClick={() => onSelectVehicle(v, 'color-images')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold transition-all"
                          >
                            <Palette size={12} className="text-amber-400" />
                            <span>{v.colors_count} {v.colors_count === 1 ? 'Color' : 'Colors'}</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/40 text-slate-400 border border-slate-800 text-[11px] font-medium cursor-default">
                            <Palette size={12} className="text-slate-500" />
                            <span>{v.colors_count} {v.colors_count === 1 ? 'Color' : 'Colors'}</span>
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Save Button for Row edits */}
                          {canEdit && v.isDirty && (
                            <button
                              onClick={() => handleSaveCarDetails(v)}
                              disabled={isSaving}
                              title="Save Material No, Car Name & Description"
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

                          {canEdit && (
                            <button
                              onClick={() => handleOpenEdit(v)}
                              title="Edit Vehicle Metadata"
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
                            >
                              <Edit2 size={13} />
                            </button>
                          )}

                          {canDelete && (
                            <button
                              onClick={() => setDeletingId(v.id)}
                              title="Delete Vehicle"
                              className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 transition-colors"
                            >
                              <Trash2 size={13} />
                            </button>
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

        {/* Pagination Bar */}
        <div className="dark:bg-slate-950/90 border-t border-slate-800/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          {/* Left: Summary info */}
          <div className="flex items-center gap-2 text-slate-400">
            <span>
              Showing{' '}
              <strong className="text-white">
                {totalItems === 0 ? 0 : startIndex + 1}
              </strong>{' '}
              to{' '}
              <strong className="text-white">
                {endIndex}
              </strong>{' '}
              of <strong className="text-emerald-400">{totalItems}</strong> vehicle models
            </span>

            {isComparisonActive && activeBaseModel && (
              <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-600">
                Filtered to Base: {activeBaseModel} (MY: {activeModelYear})
              </span>
            )}
          </div>

          {/* Right: Controls & Page buttons */}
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
                className="bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-emerald-500 font-semibold cursor-pointer"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value="all">All</option>
              </select>
            </div>

            {/* Page navigation buttons */}
            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCurrentPage(1)}
                  disabled={currentPage === 1}
                  className="p-1 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  title="First Page"
                >
                  <ChevronsLeft size={15} />
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="p-1 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  title="Previous Page"
                >
                  <ChevronLeft size={15} />
                </button>

                {/* Page numbers & Jump buttons */}
                <div className="flex items-center gap-1 px-1">
                  {getPageItems(currentPage, totalPages).map((item, idx) => {
                    if (item.type === 'jump-backward') {
                      return (
                        <button
                          key={`jump-back-${idx}`}
                          type="button"
                          onClick={() => setCurrentPage(item.value)}
                          title={`Jump 5 pages back to page ${item.value}`}
                          className="group relative min-w-[28px] h-7 px-1 rounded-lg text-xs font-bold transition-all border border-slate-700/80 bg-slate-900 hover:bg-emerald-950/40 hover:border-emerald-500/60 text-slate-400 hover:text-emerald-300 flex items-center justify-center cursor-pointer"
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
                          className="group relative min-w-[28px] h-7 px-1 rounded-lg text-xs font-bold transition-all border border-slate-700/80 bg-slate-900 hover:bg-emerald-950/40 hover:border-emerald-500/60 text-slate-400 hover:text-emerald-300 flex items-center justify-center cursor-pointer"
                        >
                          <span className="group-hover:hidden tracking-widest text-[11px]">...</span>
                          <span className="hidden group-hover:inline text-[11px] font-mono font-bold">»</span>
                        </button>
                      );
                    }
                    const isCur = item.value === currentPage;
                    return (
                      <button
                        key={`page-${item.value}`}
                        type="button"
                        onClick={() => setCurrentPage(item.value)}
                        className={`min-w-[28px] h-7 px-1.5 rounded-lg text-xs font-bold transition-all border ${
                          isCur
                            ? 'bg-emerald-600 border-emerald-500 text-white shadow-md shadow-emerald-950/40'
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
                  disabled={currentPage === totalPages}
                  className="p-1 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  title="Next Page"
                >
                  <ChevronRight size={15} />
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={currentPage === totalPages}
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
                    placeholder={currentPage}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const val = parseInt(e.target.value, 10);
                        if (!isNaN(val) && val >= 1 && val <= totalPages) {
                          setCurrentPage(val);
                          e.target.value = '';
                        }
                      }
                    }}
                    className="w-12 bg-slate-900 border border-slate-700/80 rounded-lg px-1.5 py-1 text-xs text-center text-slate-200 focus:outline-none focus:border-emerald-500 font-semibold"
                    title="Type a page number and press Enter to jump"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Generous bottom spacer when vehicles are selected so floating comparison dock NEVER covers row 4 */}
      {selectedVehicleIds.length > 0 && (
        <div className="h-44 w-full pointer-events-none" aria-hidden="true" />
      )}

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

                {/* Car Description in Edit Modal commented out as requested. Uncomment in future if needed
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
                */}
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
      {canDelete && deletingId && typeof document !== 'undefined' && createPortal(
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

      {/* Bulk Delete Confirmation Modal */}
      {showBulkDeleteModal && createPortal(
        <div className="fixed inset-0 z-[10000] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Trash2 size={18} className="text-rose-400" />
              Bulk Delete Vehicle Models
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <strong className="text-rose-400 font-bold">{selectedIds.size}</strong> selected vehicle model(s)?
            </p>
            <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-800/50 text-[11px] text-rose-300 space-y-1">
              <p className="font-semibold text-rose-200">⚠️ This action cannot be undone:</p>
              <ul className="list-disc list-inside space-y-0.5 text-rose-300/90 pl-1">
                <li>All vehicle specifications and technical data will be removed.</li>
                <li>Associated color variants and unlinked image files on disk will be wiped.</li>
              </ul>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={bulkDeleting}
                onClick={() => setShowBulkDeleteModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkDeleting}
                onClick={handleBulkDelete}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 !text-white text-xs font-bold shadow-md shadow-rose-900/30 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                style={{ color: '#ffffff' }}
              >
                {bulkDeleting ? (
                  <>
                    <RefreshCw size={13} className="animate-spin" />
                    Deleting {selectedIds.size}...
                  </>
                ) : (
                  <>
                    <Trash2 size={13} />
                    Delete {selectedIds.size} Models
                  </>
                )}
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
                ? { left: `${dockPos.left}px`, top: `${dockPos.top}px`, position: 'fixed', transform: 'none' }
                : undefined
            }
            className={`${
              dockPos
                ? 'fixed z-[9900]'
                : dockCorner === 'top'
                ? 'fixed top-20 right-6 z-[9900]'
                : 'fixed bottom-6 left-1/2 -translate-x-1/2 z-[9900]'
            } bg-slate-900/95 backdrop-blur-md border border-slate-700/90 rounded-2xl p-3 sm:p-3.5 shadow-2xl shadow-black/90 flex flex-col gap-2.5 animate-in slide-in-from-bottom-3 transition-shadow w-[94vw] sm:w-auto sm:min-w-[620px] sm:max-w-[780px] box-border select-none ${
              isDraggingDock ? 'ring-2 ring-emerald-500 shadow-emerald-950/80 cursor-grabbing' : ''
            }`}
          >
            {/* 1. Header Row (Draggable area) */}
            <div
              onMouseDown={handleDragStart}
              onTouchStart={handleDragStart}
              className="flex items-center justify-between gap-3 cursor-grab active:cursor-grabbing pb-1.5 border-b border-slate-800/80 select-none touch-none"
              title="Click and drag anywhere on this header to move dock"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1 text-slate-400 hover:text-white shrink-0 rounded hover:bg-slate-800 transition-colors">
                  <GripVertical size={16} />
                </div>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <span className="text-xs font-bold text-white whitespace-nowrap">
                  {selectedVehicleIds.length} Vehicle{selectedVehicleIds.length > 1 ? 's' : ''} Selected
                </span>
                {activeBaseModel && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 truncate">
                    Base: {activeBaseModel}
                  </span>
                )}
                {activeModelYear && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    MY: {activeModelYear}
                  </span>
                )}
              </div>

              {/* Header Controls: Move to Top/Bottom, Clear, Minimize */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={toggleDockCorner}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold border border-slate-700 transition-colors flex items-center gap-1 cursor-pointer"
                  title={dockCorner === 'bottom' ? 'Dock to Top Corner' : 'Dock to Bottom Center'}
                >
                  {dockCorner === 'bottom' ? (
                    <>
                      <ArrowUpRight size={12} className="text-emerald-400" />
                      <span className="text-[10px] font-bold text-emerald-400 hidden sm:inline">Top</span>
                    </>
                  ) : (
                    <>
                      <ArrowDownLeft size={12} className="text-teal-400" />
                      <span className="text-[10px] font-bold text-teal-300 hidden sm:inline">Bottom</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
                  title="Clear all selected vehicles"
                >
                  Clear
                </button>

                <button
                  type="button"
                  onClick={() => setIsDockMinimized((prev) => !prev)}
                  className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors cursor-pointer"
                  title={isDockMinimized ? 'Expand vehicle list' : 'Minimize bar'}
                >
                  {isDockMinimized ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              </div>
            </div>

            {/* 2. Chips Row (Vehicle Variants List) */}
            {!isDockMinimized && (
              <div className="flex items-center gap-1.5 flex-wrap max-h-24 overflow-y-auto pr-1">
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
                      {car.model_year && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-bold text-[10px] border border-indigo-500/30 font-sans">
                          MY: {car.model_year}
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
                        className="ml-1 w-4 h-4 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
                        title="Remove vehicle"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {/* 3. Action Footer Row: Select/Deselect All, Export Excel, Compare & Batch Edit */}
            <div className="flex items-center justify-between gap-2.5 pt-1.5 border-t border-slate-800/80 flex-wrap sm:flex-nowrap">
              {/* Left: Select/Deselect All */}
              <button
                type="button"
                onClick={handleToggleSelectAllBaseModel}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold border border-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
                title="Select or deselect all variants of this base model"
              >
                <CheckSquare size={13} className="text-emerald-400" />
                <span>{isAllBaseModelSelected ? 'Deselect All' : 'Select All'}</span>
              </button>

              {/* Right: Export Excel + Compare & Batch Edit */}
              <div className="flex items-center gap-2 shrink-0 ml-auto">
                <button
                  type="button"
                  onClick={() => handleExportExcel()}
                  disabled={exportingExcel || selectedVehicleIds.length === 0}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shrink-0 whitespace-nowrap bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-950/50 cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  title={`Export matrix Excel for all ${selectedVehicleIds.length} selected vehicles (infinite limit)`}
                >
                  <FileSpreadsheet size={13} className={exportingExcel ? 'animate-spin' : ''} />
                  <span>{exportingExcel ? 'Exporting...' : `Export Excel (${selectedVehicleIds.length})`}</span>
                </button>

                <button
                  type="button"
                  disabled={selectedVehicleIds.length < 2}
                  onClick={handleOpenComparison}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shrink-0 whitespace-nowrap ${
                    selectedVehicleIds.length >= 2
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-emerald-950/50 ring-2 ring-emerald-500/50 animate-pulse cursor-pointer'
                      : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                  }`}
                  title={
                    selectedVehicleIds.length > 4
                      ? `Batch edit modal displays first 4 vehicles on screen. Use Export Excel to export all ${selectedVehicleIds.length} cars.`
                      : 'Open comparison & batch editor'
                  }
                >
                  <Sliders size={13} />
                  <span>
                    {selectedVehicleIds.length < 2
                      ? 'Select 1 More Car'
                      : selectedVehicleIds.length > 4
                      ? `Compare First 4 Cars`
                      : `Compare & Batch Edit (${selectedVehicleIds.length} Cars)`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

      {/* 4-Car Specification Comparison & Batch Matrix Modal (Single Modal) */}
      <VehicleComparisonModal
        isOpen={isCompareModalOpen}
        onClose={() => setIsCompareModalOpen(false)}
        selectedVehicleIds={selectedVehicleIds.slice(0, 4)}
        allSelectedVehicleIds={selectedVehicleIds}
        onSaveSuccess={() => {
          fetchVehicles();
        }}
        showToast={showToast}
      />
    </div>
  );
}
