import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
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
  FileText,
  Trash2,
  RefreshCw,
  FileSpreadsheet,
  PlusCircle,
  X
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import SearchableSelect from '../components/SearchableSelect';

const OPTION_TYPES = ['Exterior', 'Interior', 'Safety', 'Audio', 'Technical', 'N/A'];

export default function ModelSpecMaster({
  selectedVehicle,
  onNavigate,
  showToast,
  isFullScreen = false
}) {
  const { canEdit, canDelete, isSales } = useAuth();
  // Cascading Filter Selection State
  const [filterOptions, setFilterOptions] = useState({
    years: [],
    katashikis: [],
    vehicleModels: [],
  });

  const [selectedYear, setSelectedYear] = useState('');
  const [selectedKatashiki, setSelectedKatashiki] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');

  // Loaded Vehicle & Specifications State
  const [vehicle, setVehicle] = useState(null);
  const [carMaterialNo, setCarMaterialNo] = useState('');
  const [carName, setCarName] = useState('');
  const [savingCarDetails, setSavingCarDetails] = useState(false);
  const [carDetailsSaved, setCarDetailsSaved] = useState(false);
  const [materialError, setMaterialError] = useState('');
  const savingCarDetailsRef = useRef(false);
  const [specifications, setSpecifications] = useState([]);
  const [originalSpecs, setOriginalSpecs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState(null); // callback fn when navigation is blocked by unsaved changes

  // Delete & Multi-select State
  const [selectedSpecIds, setSelectedSpecIds] = useState(new Set());
  const [deletingSpec, setDeletingSpec] = useState(null);
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Manual Add Option State
  const [showAddSpecModal, setShowAddSpecModal] = useState(false);
  const [addingSpec, setAddingSpec] = useState(false);
  const addingSpecSelfRef = useRef(false);
  const [newSpec, setNewSpec] = useState({
    option_code: '',
    option_value: '',
    customer_description: '',
    option_type: 'N/A',
    is_highlighted: false,
  });

  // Fetch Saved Manual Options (Multi-select) State
  const [showFetchManualModal, setShowFetchManualModal] = useState(false);
  const [manualOptionsList, setManualOptionsList] = useState([]);
  const [loadingManualOptions, setLoadingManualOptions] = useState(false);
  const [manualSearch, setManualSearch] = useState('');
  const [selectedManualKeys, setSelectedManualKeys] = useState(new Set());
  const [applyingManual, setApplyingManual] = useState(false);

  // Table Filters & Search
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');

  // Keyboard navigation & active row
  const [activeSpecIndex, setActiveSpecIndex] = useState(0);
  const inputRefs = useRef([]);

  // Load available filters on mount
  const loadFilters = async (overrideParams = {}) => {
    try {
      const yearToUse = overrideParams.modelYear !== undefined ? overrideParams.modelYear : selectedYear;

      const res = await api.getSpecFilters({
        modelYear: yearToUse,
        hasMaterialNo: isSales ? 'true' : '',
      });
      if (res.success) {
        let vehicleModels = res.filters.vehicleModels || [];
        if (isSales) {
          vehicleModels = vehicleModels.filter(v => v.material_no && String(v.material_no).trim() !== '');
        }

        const years = isSales
          ? Array.from(new Set(vehicleModels.map(v => String(v.model_year)))).sort((a, b) => b.localeCompare(a))
          : (res.filters.years || []);

        setFilterOptions({
          ...res.filters,
          years,
          vehicleModels,
        });

        // Default to first year if none selected
        let activeYear = selectedYear;
        if (!activeYear && years && years.length > 0) {
          activeYear = years[0];
          setSelectedYear(activeYear);
        }

        // If no vehicle selected yet, pick first vehicle variant for the active year
        if (!selectedVehicleId && vehicleModels.length > 0) {
          const matchingModels = activeYear
            ? vehicleModels.filter((m) => String(m.model_year) === String(activeYear))
            : vehicleModels;
          const first = matchingModels[0] || vehicleModels[0];
          if (first) {
            setSelectedVehicleId(String(first.id));
            setSelectedKatashiki(first.katashiki);
          }
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadFilters();
  }, []);

  // Real-time synchronization via WebSocket
  useEffect(() => {
    const handler = (e) => {
      const entity = e.detail?.entity;
      if (entity === 'vehicles') {
        const updatedVehicle = e.detail?.data;
        if (updatedVehicle && selectedVehicleId && String(updatedVehicle.id) === String(selectedVehicleId)) {
          setVehicle((prev) => (prev ? { ...prev, ...updatedVehicle } : updatedVehicle));
          if (!savingCarDetailsRef.current) {
            setCarMaterialNo(updatedVehicle.material_no || '');
            setCarName(updatedVehicle.car_name || '');
          }
        }
        loadFilters();
        return;
      }
      if (['specifications', 'dictionary', 'excel'].includes(entity)) {
        if (addingSpecSelfRef.current) {
          addingSpecSelfRef.current = false;
          return;
        }
        if (selectedVehicleId) {
          fetchDetails(selectedVehicleId);
        }
        loadFilters();
      }
    };
    window.addEventListener('app:entity_change', handler);
    return () => window.removeEventListener('app:entity_change', handler);
  }, [selectedVehicleId]);

  const isCarDetailsDirty = Boolean(
    vehicle &&
    ((carMaterialNo || '').trim() !== (vehicle.material_no || '').trim() ||
     (carName || '') !== (vehicle.car_name || ''))
  );

  // Calculation of unsaved modifications
  const unsavedSpecCount = specifications.filter((s, i) => {
    const orig = originalSpecs[i];
    if (!orig) return false;
    return (
      s.customer_description !== orig.customer_description ||
      s.option_type !== orig.option_type ||
      (s.is_highlighted ? 1 : 0) !== (orig.is_highlighted ? 1 : 0)
    );
  }).length;
  const unsavedCount = unsavedSpecCount + (isCarDetailsDirty ? 1 : 0);
  const hasUnsavedChanges = unsavedCount > 0;

  // Global navigation blocker & browser reload guard
  useEffect(() => {
    window.__checkUnsavedChanges = (proceedFn) => {
      if (hasUnsavedChanges) {
        setPendingNavigation(() => proceedFn);
        return false;
      }
      return true;
    };
    return () => {
      delete window.__checkUnsavedChanges;
    };
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const checkUnsavedBeforeAction = (actionFn) => {
    if (hasUnsavedChanges) {
      setPendingNavigation(() => actionFn);
      return false;
    }
    actionFn();
    return true;
  };

  // Handle Model Year selection
  const proceedYearChange = async (newYear) => {
    setSelectedYear(newYear);
    try {
      const res = await api.getSpecFilters({
        modelYear: newYear,
        hasMaterialNo: isSales ? 'true' : '',
      });
      if (res.success) {
        let vehicleModels = res.filters.vehicleModels || [];
        if (isSales) {
          vehicleModels = vehicleModels.filter(v => v.material_no && String(v.material_no).trim() !== '');
        }

        const years = isSales
          ? Array.from(new Set(vehicleModels.map(v => String(v.model_year)))).sort((a, b) => b.localeCompare(a))
          : (res.filters.years || []);

        setFilterOptions({
          ...res.filters,
          years,
          vehicleModels,
        });

        const modelsForYear = vehicleModels.filter(
          (v) => String(v.model_year) === String(newYear)
        );
        const currentStillValid = modelsForYear.some((v) => String(v.id) === String(selectedVehicleId));
        if (!currentStillValid) {
          if (modelsForYear.length > 0) {
            setSelectedVehicleId(String(modelsForYear[0].id));
            setSelectedKatashiki(modelsForYear[0].katashiki);
          } else {
            setSelectedVehicleId('');
            setSelectedKatashiki('');
          }
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleYearChange = (newYear) => {
    checkUnsavedBeforeAction(() => proceedYearChange(newYear));
  };

  // Handle vehicle selection
  const proceedVehicleSelect = (vehicleId) => {
    setSelectedVehicleId(String(vehicleId));
    const found = (filterOptions.vehicleModels || []).find((v) => String(v.id) === String(vehicleId));
    if (found) {
      setSelectedKatashiki(found.katashiki);
      if (found.model_year && String(found.model_year) !== String(selectedYear)) {
        setSelectedYear(found.model_year);
      }
    }
    if (vehicleId) {
      fetchDetails(vehicleId);
    }
  };

  const handleVehicleSelect = (vehicleId) => {
    checkUnsavedBeforeAction(() => proceedVehicleSelect(vehicleId));
  };

  // If a vehicle was passed from Vehicle Models directory
  useEffect(() => {
    if (selectedVehicle) {
      if (isSales && (!selectedVehicle.material_no || !selectedVehicle.material_no.trim())) {
        return; // Sales team can only view vehicles with a Material Code
      }
      setSelectedYear(selectedVehicle.model_year);
      setSelectedKatashiki(selectedVehicle.katashiki || '');
      setSelectedVehicleId(String(selectedVehicle.id));

      api.getSpecFilters({
        modelYear: selectedVehicle.model_year,
        hasMaterialNo: isSales ? 'true' : '',
      }).then((res) => {
        if (res.success) {
          let vehicleModels = res.filters.vehicleModels || [];
          if (isSales) {
            vehicleModels = vehicleModels.filter(v => v.material_no && String(v.material_no).trim() !== '');
          }
          const years = isSales
            ? Array.from(new Set(vehicleModels.map(v => String(v.model_year)))).sort((a, b) => b.localeCompare(a))
            : (res.filters.years || []);

          setFilterOptions({
            ...res.filters,
            years,
            vehicleModels,
          });
        }
      }).catch(console.error);

      fetchDetails(selectedVehicle.id);
    }
  }, [selectedVehicle, isSales]);

  // Fetch Details action
  const fetchDetails = async (explicitVehicleId = null) => {
    const idToFetch = explicitVehicleId || selectedVehicleId;
    if (!idToFetch && (!selectedYear || !selectedKatashiki)) return;

    try {
      setLoading(true);
      const params = idToFetch
        ? { vehicleId: idToFetch }
        : {
            modelYear: selectedYear,
            katashiki: selectedKatashiki,
          };

      const res = await api.getSpecifications(params);
      if (res.success) {
        setVehicle(res.vehicle);
        setCarMaterialNo(res.vehicle.material_no || '');
        setCarName(res.vehicle.car_name || '');
        setCarDetailsSaved(false);
        setMaterialError('');
        setSelectedVehicleId(String(res.vehicle.id));
        setSelectedKatashiki(res.vehicle.katashiki);
        setSelectedYear(res.vehicle.model_year);
        setSpecifications(res.specifications.map((s) => ({ ...s })));
        setOriginalSpecs(res.specifications.map((s) => ({ ...s })));
        setSelectedSpecIds(new Set());
        setActiveSpecIndex(0);
        inputRefs.current = [];
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Fetch Error', message: err.message });
      }
    } finally {
      setLoading(false);
    }
  };

  // Spec Selection Handlers
  const toggleSelectAllSpecs = () => {
    if (selectedSpecIds.size === filteredSpecs.length && filteredSpecs.length > 0) {
      setSelectedSpecIds(new Set());
    } else {
      setSelectedSpecIds(new Set(filteredSpecs.map((s) => s.id)));
    }
  };

  const toggleSelectSpec = (id) => {
    setSelectedSpecIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Delete Single Specification
  const handleConfirmDeleteSingle = async () => {
    if (!deletingSpec) return;
    try {
      setIsDeleting(true);
      const res = await api.deleteSpecification(deletingSpec.id);
      if (res.success) {
        setSpecifications((prev) => prev.filter((s) => s.id !== deletingSpec.id));
        setOriginalSpecs((prev) => prev.filter((s) => s.id !== deletingSpec.id));
        setSelectedSpecIds((prev) => {
          const next = new Set(prev);
          next.delete(deletingSpec.id);
          return next;
        });
        const deletedName = `${deletingSpec.option_code} - ${deletingSpec.option_value}`;
        setDeletingSpec(null);
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Option Deleted',
            message: `Removed "${deletedName}" from this vehicle.`,
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Delete Failed', message: err.message });
      }
    } finally {
      setIsDeleting(false);
    }
  };

  // Delete Selected Specifications (Bulk)
  const handleConfirmDeleteBulk = async () => {
    if (selectedSpecIds.size === 0) return;
    try {
      setIsDeleting(true);
      const idsArray = Array.from(selectedSpecIds);
      const res = await api.deleteSpecificationsBulk(idsArray);
      if (res.success) {
        setSpecifications((prev) => prev.filter((s) => !selectedSpecIds.has(s.id)));
        setOriginalSpecs((prev) => prev.filter((s) => !selectedSpecIds.has(s.id)));
        setSelectedSpecIds(new Set());
        setShowBulkDeleteModal(false);
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Options Deleted',
            message: `Removed ${idsArray.length} options from this vehicle.`,
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Bulk Delete Failed', message: err.message });
      }
    } finally {
      setIsDeleting(false);
    }
  };

  // Inline edit handlers (Manual Save mode - modifications are held in state until "Save All Changes")
  const handleDescriptionChange = (index, value) => {
    const upperValue = String(value || '').toUpperCase();
    const copy = [...specifications];
    const spec = copy[index];
    if (!spec) return;

    copy[index] = { ...spec, customer_description: upperValue };
    setSpecifications(copy);
  };

  const handleTypeChange = (index, value) => {
    const copy = [...specifications];
    const spec = copy[index];
    if (!spec) return;

    copy[index] = { ...spec, option_type: value };
    setSpecifications(copy);
  };

  const handleHighlightChange = (index, isChecked) => {
    const copy = [...specifications];
    const spec = copy[index];
    if (!spec) return;

    const newHighlight = isChecked ? 1 : 0;
    copy[index] = { ...spec, is_highlighted: newHighlight };
    setSpecifications(copy);
  };

  // Auto-generate / reset description to concatenated format Code - Value
  const handleAutoConcatDescription = (index) => {
    const copy = [...specifications];
    const spec = copy[index];
    if (!spec) return;

    const newDesc = `${spec.option_code} - ${spec.option_value}`.toUpperCase();
    copy[index] = { ...spec, customer_description: newDesc };
    setSpecifications(copy);
  };

  const mergeSpecItems = (itemsToMerge) => {
    const mergeList = (prev) => {
      let next = [...prev];
      for (const newItem of itemsToMerge) {
        const existsIdx = next.findIndex(
          (s) =>
            s.id === newItem.id ||
            (s.option_code === newItem.option_code && s.option_value === newItem.option_value)
        );
        if (existsIdx >= 0) {
          next[existsIdx] = { ...newItem };
        } else {
          next.push({ ...newItem });
        }
      }
      return next.sort((a, b) => (a.option_code || '').localeCompare(b.option_code || ''));
    };

    setSpecifications(mergeList);
    setOriginalSpecs(mergeList);
  };

  // Manual Add Option Code & Option Value for current vehicle
  const handleOpenAddSpecModal = () => {
    setNewSpec({
      option_code: '',
      option_value: '',
      customer_description: '',
      option_type: typeFilter !== 'All' && typeFilter !== 'Unassigned' ? typeFilter : 'N/A',
      is_highlighted: false,
    });
    setShowAddSpecModal(true);
  };

  const handleAddManualSpec = async (e) => {
    e.preventDefault();
    if (!vehicle) return;

    const optCode = (newSpec.option_code || '').trim().toUpperCase();
    const optVal = (newSpec.option_value || '').trim();
    if (!optCode || !optVal) {
      if (showToast) {
        showToast({ type: 'warning', title: 'Missing Fields', message: 'Option Code and Option Value are required.' });
      }
      return;
    }

    const custDesc = (newSpec.customer_description || '').trim()
      ? newSpec.customer_description.trim().toUpperCase()
      : `${optCode} - ${optVal}`.toUpperCase();

    try {
      setAddingSpec(true);
      addingSpecSelfRef.current = true;
      const res = await api.addSpecification({
        vehicleId: vehicle.id,
        option_code: optCode,
        option_value: optVal,
        customer_description: custDesc,
        option_type: newSpec.option_type || 'N/A',
        is_highlighted: newSpec.is_highlighted ? 1 : 0,
        syncDictionary: true,
      });

      if (res.success && res.item) {
        mergeSpecItems([res.item]);
        setShowAddSpecModal(false);
        setTimeout(() => { addingSpecSelfRef.current = false; }, 1500);

        if (showToast) {
          showToast({
            type: 'success',
            title: 'Option Added',
            message: `Added "${optCode} - ${optVal}" to ${vehicle.car_name || vehicle.katashiki}.`,
          });
        }
      }
    } catch (err) {
      addingSpecSelfRef.current = false;
      if (showToast) {
        showToast({ type: 'error', title: 'Add Option Failed', message: err.message });
      }
    } finally {
      setAddingSpec(false);
    }
  };

  // Fetch saved manual options from other cars (Multi-select)
  const handleOpenFetchManualModal = async () => {
    if (!vehicle) return;
    setShowFetchManualModal(true);
    setManualSearch('');
    setSelectedManualKeys(new Set());
    try {
      setLoadingManualOptions(true);
      const res = await api.getManualSpecOptions();
      if (res.success) {
        setManualOptionsList(res.items || []);
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Load Failed', message: err.message || 'Could not load saved manual options.' });
      }
    } finally {
      setLoadingManualOptions(false);
    }
  };

  const toggleManualOptionKey = (key) => {
    setSelectedManualKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleApplyManualOptions = async () => {
    if (!vehicle || selectedManualKeys.size === 0) return;
    const selectedOptions = manualOptionsList.filter((item) => selectedManualKeys.has(item.key));
    if (selectedOptions.length === 0) return;

    try {
      setApplyingManual(true);
      addingSpecSelfRef.current = true;
      const res = await api.applyManualSpecOptions({
        vehicleId: vehicle.id,
        options: selectedOptions,
        syncDictionary: false,
      });

      if (res.success) {
        if (Array.isArray(res.items) && res.items.length > 0) {
          mergeSpecItems(res.items);
        }
        setShowFetchManualModal(false);
        setTimeout(() => { addingSpecSelfRef.current = false; }, 1500);

        if (showToast) {
          showToast({
            type: 'success',
            title: 'Manual Options Applied',
            message: res.message || `Applied ${selectedOptions.length} manual option(s) to ${vehicle.car_name || vehicle.katashiki}.`,
          });
        }
      }
    } catch (err) {
      addingSpecSelfRef.current = false;
      if (showToast) {
        showToast({ type: 'error', title: 'Apply Failed', message: err.message });
      }
    } finally {
      setApplyingManual(false);
    }
  };

  // Save Material Code & Car Name inline (same as Vehicle Models)
  const handleSaveCarDetails = async ({ silent = false } = {}) => {
    if (!vehicle || !canEdit || savingCarDetailsRef.current) return false;
    const trimmedMaterial = (carMaterialNo || '').trim();
    const nextCarName = carName || '';

    if (
      trimmedMaterial === (vehicle.material_no || '').trim() &&
      nextCarName === (vehicle.car_name || '')
    ) {
      return true;
    }

    try {
      savingCarDetailsRef.current = true;
      setSavingCarDetails(true);
      setMaterialError('');
      const res = await api.updateCarDetails(vehicle.id, {
        car_name: nextCarName,
        car_description: vehicle.car_description || '',
        material_no: trimmedMaterial,
        sfx: vehicle.sfx || '',
      });

      if (res.success) {
        const updatedVehicle = res.vehicle || {
          ...vehicle,
          car_name: nextCarName,
          material_no: trimmedMaterial,
        };
        setVehicle(updatedVehicle);
        setCarMaterialNo(updatedVehicle.material_no || '');
        setCarName(updatedVehicle.car_name || '');
        setCarDetailsSaved(true);
        setTimeout(() => setCarDetailsSaved(false), 2500);

        setFilterOptions((prev) => ({
          ...prev,
          vehicleModels: (prev.vehicleModels || []).map((vm) =>
            String(vm.id) === String(updatedVehicle.id)
              ? { ...vm, car_name: updatedVehicle.car_name, material_no: updatedVehicle.material_no }
              : vm
          ),
        }));

        if (!silent && showToast) {
          showToast({
            type: 'success',
            title: 'Car Details Saved',
            message: `Updated "${updatedVehicle.car_name || updatedVehicle.katashiki}" details successfully.`,
          });
        }
        return true;
      }
      return false;
    } catch (err) {
      setMaterialError(err.message || 'Failed to save car details.');
      if (showToast) {
        showToast({ type: 'error', title: 'Save Failed', message: err.message });
      }
      return false;
    } finally {
      savingCarDetailsRef.current = false;
      setSavingCarDetails(false);
    }
  };

  // Save all specifications (Manual Save with dictionary sync)
  const handleSave = async () => {
    if (!vehicle) return false;
    try {
      setSaving(true);
      if (isCarDetailsDirty) {
        const carOk = await handleSaveCarDetails({ silent: true });
        if (!carOk) {
          return false;
        }
      }
      const res = await api.saveSpecifications({
        vehicleId: vehicle.id,
        specifications,
        syncDictionary: true,
      });

      if (res.success) {
        await fetchDetails(vehicle.id);
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Specifications Saved',
            message: `Saved ${specifications.length} specifications and synced to Reusable Dictionary.`,
          });
        }
        return true;
      }
      return false;
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Save Failed', message: err.message });
      }
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Export single vehicle specifications in Matrix format
  // Columns: Option Code, Option Value, Customer Details, Option Type
  const handleExportExcel = async () => {
    if (!vehicle) {
      if (showToast) {
        showToast({
          type: 'warning',
          title: 'No Vehicle Selected',
          message: 'Please select and fetch a vehicle model first.',
        });
      }
      return;
    }

    // If there are unsaved edits, save them first so exported Excel includes the latest edits
    if (hasUnsavedChanges && canEdit) {
      const saved = await handleSave();
      if (!saved) return;
    }

    try {
      setExportingExcel(true);
      const blob = await api.exportMatrixExcel([vehicle.id]);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const sfxPart = vehicle.sfx ? `_${vehicle.sfx}` : '';
      const baseName = vehicle.katashiki || 'Vehicle';
      a.download = `${baseName}${sfxPart}_Specs_${Date.now()}.xlsx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      if (showToast) {
        showToast({
          type: 'success',
          title: 'Excel Export Complete',
          message: `Exported specifications for ${vehicle.katashiki}${sfxPart} to Excel.`,
        });
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Export Failed',
          message: err.message || 'Failed to export specifications to Excel.',
        });
      }
    } finally {
      setExportingExcel(false);
    }
  };

  // Revert unsaved edits
  const handleRevertAll = () => {
    setSpecifications(originalSpecs.map((s) => ({ ...s })));
    if (vehicle) {
      setCarMaterialNo(vehicle.material_no || '');
      setCarName(vehicle.car_name || '');
      setMaterialError('');
    }
    if (showToast) {
      showToast({
        type: 'info',
        title: 'Changes Reverted',
        message: 'All unsaved modifications have been restored.',
      });
    }
  };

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

  // Up / Down keyboard navigation for specs
  const focusSpecRow = (targetIndex) => {
    if (!filteredSpecs || filteredSpecs.length === 0) return;
    const clampedIndex = Math.max(0, Math.min(targetIndex, filteredSpecs.length - 1));
    setActiveSpecIndex(clampedIndex);

    requestAnimationFrame(() => {
      const targetInput = inputRefs.current[clampedIndex];
      if (targetInput) {
        targetInput.focus();
        targetInput.select();
        targetInput.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
  };

  const handleSpecInputKeyDown = (e, index) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusSpecRow(index + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusSpecRow(index - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        focusSpecRow(index - 1);
      } else {
        focusSpecRow(index + 1);
      }
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      focusSpecRow(index + 5);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      focusSpecRow(index - 5);
    }
  };

  // Keyboard shortcut Ctrl+S / Cmd+S to quickly save changes
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        if (hasUnsavedChanges && !saving) {
          handleSave();
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [hasUnsavedChanges, saving, vehicle, specifications, carMaterialNo, carName]);

  // Adjust activeSpecIndex if filteredSpecs shrinks
  useEffect(() => {
    if (activeSpecIndex >= filteredSpecs.length && filteredSpecs.length > 0) {
      setActiveSpecIndex(0);
    }
  }, [filteredSpecs.length]);

  return (
    <div className="space-y-4 animate-in fade-in duration-200 w-full">
      {/* Enterprise Top Selection Panel [MSM Form] */}
      <div className="glass-panel rounded-2xl p-5 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-800 gap-3">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Sliders size={18} className="text-emerald-400" />
              Model Specification Master [MSM]
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Select Model Year and Car Model to retrieve and edit specification details.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {vehicle && (
              <div className="hidden sm:flex items-center gap-2 mr-1">
                {vehicle.car_name && (
                  <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 font-bold text-xs border border-amber-500/30 flex items-center gap-1">
                    <FileText size={12} />
                    <span>{vehicle.car_name}</span>
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 font-mono font-bold text-xs border border-slate-700">
                  Model: <strong className="text-white">{vehicle.katashiki}</strong>
                </span>
                {vehicle.sfx && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 font-mono font-bold text-xs border border-amber-500/30">
                    SFX: {vehicle.sfx}{vehicle.material_no ? ` - ${vehicle.material_no}` : ''}
                  </span>
                )}
              </div>
            )}

          </div>
        </div>

        {/* Filter Selection: Model Year + Car Model */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 items-end">
          {/* 1. Model Year */}
          <div>
            <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
              Model Year *
            </label>
            <SearchableSelect
              options={filterOptions.years.map(y => ({ value: String(y), label: String(y) }))}
              value={selectedYear ? String(selectedYear) : ''}
              onChange={(val) => handleYearChange(val)}
              placeholder="-- Select Year --"
            />
          </div>

          {/* 2. Katashiki (Vehicle Model) & Car Name */}
          <div>
            <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
              Car Model & Name *
            </label>
            <SearchableSelect
              options={((filterOptions.vehicleModels || []).length > 0
                ? (filterOptions.vehicleModels || []).filter(
                    (v) => (!selectedYear || String(v.model_year) === String(selectedYear)) &&
                           (!isSales || (v.material_no && String(v.material_no).trim() !== ''))
                  )
                : []
              ).map((v) => {
                const sfxTag = v.sfx
                  ? ` [SFX: ${v.sfx}${v.material_no ? ` - ${v.material_no}` : ''}]`
                  : (v.material_no ? ` [MAT: ${v.material_no}]` : '');
                const nameTag = v.car_name ? ` — ${v.car_name}` : '';
                return {
                  value: String(v.id),
                  label: `${v.katashiki}${sfxTag}${nameTag}`,
                };
              })}
              value={selectedVehicleId ? String(selectedVehicleId) : ''}
              onChange={(val) => handleVehicleSelect(val)}
              placeholder="-- Select Model --"
              isMono={true}
            />
          </div>

          {/* 3. Fetch Details Button */}
          <div>
            <button
              onClick={() => fetchDetails()}
              disabled={loading || (!selectedVehicleId && (!selectedYear || !selectedKatashiki))}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold transition-all shadow-md shadow-emerald-900/30 flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50"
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
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl dark:bg-slate-950/80 border border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              {vehicle.car_name && (
                <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold text-xs flex items-center gap-1">
                  <FileText size={12} />
                  <span>{vehicle.car_name}</span>
                </span>
              )}
              <div className="flex flex-wrap items-center gap-2 text-slate-300">
                <span>Model: <strong className="text-white font-mono font-bold">{vehicle.katashiki || '-'}</strong></span>
                <span className="text-slate-600">•</span>
                <span>Year: <strong className="text-white font-mono">{vehicle.model_year}</strong></span>
              </div>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-400 font-medium">
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/80 text-[10px] text-slate-300">
                <span className="font-mono text-emerald-400 font-bold">↑</span>
                <span className="font-mono text-emerald-400 font-bold">↓</span>
                <span>Arrow Keys Navigate Specs</span>
              </span>
              <span>Total Options: <strong className="text-emerald-400">{specifications.length}</strong></span>
            </div>
          </div>

          {/* Inline Material Code & Car Name Inputs (Same as Vehicle Models) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 rounded-xl dark:bg-slate-950/70 bg-slate-50/80 border border-slate-800">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                  Material Code
                </label>
                {savingCarDetails && (
                  <span className="text-[10px] text-amber-400 font-semibold">Saving...</span>
                )}
                {!savingCarDetails && carDetailsSaved && (
                  <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                    <CheckCircle2 size={11} />
                    Saved
                  </span>
                )}
              </div>
              <input
                type="text"
                value={carMaterialNo}
                readOnly={!canEdit}
                onChange={(e) => {
                  if (!canEdit) return;
                  setCarMaterialNo(e.target.value);
                  if (materialError) setMaterialError('');
                }}
                onBlur={() => canEdit && isCarDetailsDirty && handleSaveCarDetails()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.target.blur();
                  }
                }}
                placeholder={canEdit ? 'e.g. MAT-10294' : '—'}
                className={`w-full bg-slate-950/90 border ${
                  materialError
                    ? 'border-rose-500 focus:border-rose-500 ring-1 ring-rose-500/30'
                    : canEdit
                    ? 'border-slate-700 focus:border-amber-500'
                    : 'border-slate-800/60 cursor-default opacity-80'
                } rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none transition-colors font-mono font-medium shadow-inner`}
              />
              {materialError && (
                <p className="mt-1 text-[11px] font-semibold text-rose-400 flex items-center gap-1">
                  <AlertCircle size={12} className="shrink-0" />
                  <span>{materialError}</span>
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
                Car Name (for PDF)
              </label>
              <input
                type="text"
                value={carName}
                readOnly={!canEdit}
                onChange={(e) => canEdit && setCarName(e.target.value)}
                onBlur={() => canEdit && isCarDetailsDirty && handleSaveCarDetails()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.target.blur();
                  }
                }}
                placeholder={canEdit ? 'e.g. Hilux 4.0L V6 4x4 GR-Sport' : '—'}
                className={`w-full bg-slate-950/90 border ${
                  canEdit
                    ? 'border-slate-700 focus:border-amber-500'
                    : 'border-slate-800/60 cursor-default opacity-80'
                } rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none transition-colors font-medium shadow-inner`}
              />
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
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' || e.key === 'Enter') {
                      e.preventDefault();
                      focusSpecRow(0);
                    }
                  }}
                  placeholder="Filter Option Code or Value..."
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Type Filter Pills */}
              <div className="flex rounded-lg bg-slate-950 p-1 border border-slate-800 text-[11px] overflow-x-auto">
                {['All', ...OPTION_TYPES].map(t => {
                  const count = t === 'All'
                    ? specifications.length
                    : specifications.filter(s => s.option_type === t).length;

                  return (
                    <button
                      key={t}
                      onClick={() => setTypeFilter(t)}
                      className={`px-2.5 py-1 rounded font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 ${
                        typeFilter === t
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <span>{t}</span>
                      <span className={`text-[10px] font-mono ${typeFilter === t ? 'text-emerald-100 font-bold' : 'text-slate-500 font-medium'}`}>
                        ({count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Save, Bulk Actions & Dictionary Controls */}
            <div className="flex flex-wrap items-center gap-3">
              {canDelete && selectedSpecIds.size > 0 && (
                <div className="flex items-center gap-2 animate-in fade-in">
                  <button
                    type="button"
                    onClick={() => setShowBulkDeleteModal(true)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-rose-900/30 transition-all active:scale-95"
                  >
                    <Trash2 size={13} />
                    <span>Delete Selected ({selectedSpecIds.size})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSpecIds(new Set())}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium border border-slate-700 transition-colors"
                  >
                    Deselect
                  </button>
                </div>
              )}

              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={handleOpenAddSpecModal}
                    disabled={!vehicle}
                    className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-50"
                    title="Manually add a new Option Code and Option Value to this vehicle"
                  >
                    <PlusCircle size={14} />
                    <span>Add Option</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenFetchManualModal}
                    disabled={!vehicle}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-50"
                    title="Select and apply previously saved manual options to this vehicle"
                  >
                    <Layers size={14} className="text-emerald-400" />
                    <span>Fetch Manual</span>
                  </button>

                  {hasUnsavedChanges && (
                    <button
                      type="button"
                      onClick={handleRevertAll}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="Revert all unsaved edits on this vehicle"
                    >
                      <RotateCcw size={13} />
                      <span>Revert</span>
                    </button>
                  )}

                  {/* Manual Save All Changes Button */}
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving || !vehicle}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50 ${
                      hasUnsavedChanges
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-950/60 ring-2 ring-emerald-500/40 animate-pulse'
                        : 'bg-emerald-700/80 hover:bg-emerald-600 text-white border border-emerald-500/50'
                    }`}
                    title="Save all changes and sync all specifications to the Reusable Dictionary"
                  >
                    {saving ? (
                      <>
                        <RefreshCw size={14} className="animate-spin text-white" />
                        <span>Saving Changes...</span>
                      </>
                    ) : (
                      <>
                        <Save size={14} className='text-white/95'/>
                        <span className='text-white/95'>Save All Changes</span>
                        {hasUnsavedChanges && (
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold dark:bg-white bg-black text-emerald-900">
                            {unsavedCount}
                          </span>
                        )}
                      </>
                    )}
                  </button>

                  {/* Status Indicator */}
                  <div
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border ${
                      hasUnsavedChanges
                        ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                        : 'bg-slate-900 text-slate-400 border-slate-800'
                    }`}
                  >
                    {hasUnsavedChanges ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />
                        <span>{unsavedCount} Unsaved Change{unsavedCount > 1 ? 's' : ''}</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                        <span className="text-emerald-400">All Changes Saved</span>
                      </>
                    )}
                  </div>
                </>
              )}

              {!canEdit && (
                <div className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-slate-700">
                  Sales View (Read Only)
                </div>
              )}

              {/* Export Excel Button for this vehicle (Matrix layout) */}
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={exportingExcel || !vehicle}
                className="px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                title={`Export specifications for ${vehicle?.katashiki || 'this vehicle'} to Excel (Option Code, Option Value, Customer Details, Option Type)`}
              >
                <FileSpreadsheet size={14} className={exportingExcel ? 'animate-spin' : ''} />
                <span>{exportingExcel ? 'Exporting...' : 'Export Excel'}</span>
              </button>

            </div>
          </div>

          {/* Table */}
          <div
            tabIndex={0}
            onKeyDown={(e) => {
              if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                focusSpecRow(activeSpecIndex + 1);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                focusSpecRow(activeSpecIndex - 1);
              }
            }}
            className={`overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60 focus:outline-none focus:ring-1 focus:ring-emerald-500/30 ${isFullScreen ? 'max-h-[calc(100vh-210px)]' : 'max-h-[620px]'} overflow-y-auto`}
          >
            <table className="w-full min-w-[960px] text-left text-xs">
              <thead className="bg-slate-900/90 text-slate-400 text-[11px] uppercase tracking-wider  z-10 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-3 w-10 text-center shrink-0">
                    <input
                      type="checkbox"
                      checked={filteredSpecs.length > 0 && selectedSpecIds.size === filteredSpecs.length}
                      ref={(el) => {
                        if (el) el.indeterminate = selectedSpecIds.size > 0 && selectedSpecIds.size < filteredSpecs.length;
                      }}
                      onChange={toggleSelectAllSpecs}
                      title={selectedSpecIds.size === filteredSpecs.length ? "Deselect All" : "Select All"}
                      className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-3 w-12 text-center shrink-0">Sr #</th>
                  <th className="py-3 px-3 w-36 min-w-[120px] max-w-[150px] text-emerald-400">Option Code</th>
                  <th className="py-3 px-4 w-48 min-w-[160px] max-w-[220px] text-slate-200">Option Value</th>
                  <th className="py-3 px-4 min-w-[300px] text-teal-300">Specification Details (Customer Description)</th>
                  <th className="py-3 px-4 w-36 min-w-[135px] text-center whitespace-nowrap">Option Type</th>
                  <th className="py-3 px-3 w-28 text-center whitespace-nowrap text-emerald-600 dark:text-emerald-400 font-bold">Highlight</th>
                  <th className="py-3 px-3 w-16 text-center shrink-0">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {filteredSpecs.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="py-8 text-center text-slate-400">
                      No options match your search criteria.
                    </td>
                  </tr>
                ) : (
                  filteredSpecs.map((spec, idx) => {
                    const realIndex = specifications.findIndex(s => s.id === spec.id);
                    const orig = originalSpecs[realIndex];
                    const isDirty = orig && (
                      spec.customer_description !== orig.customer_description ||
                      spec.option_type !== orig.option_type ||
                      (spec.is_highlighted ? 1 : 0) !== (orig.is_highlighted ? 1 : 0)
                    );
                    const isActive = activeSpecIndex === idx;

                    return (
                      <tr
                        key={spec.id || idx}
                        onClick={(e) => {
                          if (e.target.closest('button') || e.target.closest('select') || e.target.closest('input')) {
                            return;
                          }
                          focusSpecRow(idx);
                        }}
                        className={`transition-colors group cursor-pointer ${
                          isActive
                            ? 'bg-emerald-500/10 ring-1 ring-inset ring-emerald-500/40'
                            : selectedSpecIds.has(spec.id)
                            ? 'bg-emerald-950/40 border-l-2 border-l-emerald-500'
                            : isDirty
                            ? 'bg-emerald-950/20'
                            : 'hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-center shrink-0">
                          <input
                            type="checkbox"
                            checked={selectedSpecIds.has(spec.id)}
                            onChange={() => toggleSelectSpec(spec.id)}
                            className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-center text-slate-400 font-mono text-[11px] shrink-0">
                          <div className="flex items-center justify-center gap-1.5">
                            {isActive && (
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                            )}
                            <span>{idx + 1}</span>
                          </div>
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
                              ref={(el) => {
                                inputRefs.current[idx] = el;
                              }}
                              type="text"
                              value={spec.customer_description || ''}
                              readOnly={!canEdit}
                              onFocus={() => setActiveSpecIndex(idx)}
                              onKeyDown={(e) => handleSpecInputKeyDown(e, idx)}
                              onChange={(e) => canEdit && handleDescriptionChange(realIndex, e.target.value.toUpperCase())}
                              className={`w-full min-w-[240px] bg-slate-900 border rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none font-medium shadow-inner uppercase transition-all ${
                                !canEdit
                                  ? 'border-slate-800 cursor-default opacity-85'
                                  : isActive
                                  ? 'border-emerald-500 ring-1 ring-emerald-500/40 bg-slate-900/90'
                                  : isDirty
                                  ? 'border-amber-500/80 bg-amber-950/10'
                                  : 'border-slate-700/80 focus:border-emerald-500'
                              }`}
                              placeholder={canEdit ? 'ENTER CUSTOMER SPECIFICATION DESCRIPTION...' : '—'}
                            />
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleAutoConcatDescription(realIndex)}
                                title="Reset to default concatenated Code - Value"
                                className="p-2 text-slate-400 hover:text-emerald-400 rounded-lg hover:bg-slate-800 transition-colors shrink-0 border border-slate-700/60"
                              >
                                <RotateCcw size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 w-36 min-w-[135px] shrink-0">
                          <select
                            value={spec.option_type || 'N/A'}
                            disabled={!canEdit}
                            onFocus={() => setActiveSpecIndex(idx)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                focusSpecRow(idx + 1);
                              }
                            }}
                            onChange={(e) => canEdit && handleTypeChange(realIndex, e.target.value)}
                            className={`w-full min-w-[120px] border rounded-lg px-2.5 py-1.5 text-xs font-semibold focus:outline-none transition-colors ${!canEdit ? 'cursor-default opacity-85 ' : ''}${
                              spec.option_type === 'Exterior'
                                ? 'bg-blue-500/10 text-blue-300 border-blue-500/30'
                                : spec.option_type === 'Interior'
                                ? 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                                : spec.option_type === 'Safety'
                                ? 'bg-rose-500/10 text-rose-300 border-rose-500/30'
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
                        <td className="py-2.5 px-3 text-center shrink-0">
                          <label
                            onClick={(e) => e.stopPropagation()}
                            className={`inline-flex items-center gap-1.5 ${canEdit ? 'cursor-pointer' : 'cursor-default opacity-80'} select-none text-[11px] font-bold px-2 py-1 rounded-lg transition-colors border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20`}
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(spec.is_highlighted)}
                              disabled={!canEdit}
                              onChange={(e) => canEdit && handleHighlightChange(realIndex, e.target.checked)}
                              className="rounded border-emerald-500 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 cursor-pointer w-4 h-4"
                            />
                          </label>
                        </td>
                        <td className="py-2.5 px-3 text-center shrink-0">
                          {canDelete ? (
                            <button
                              type="button"
                              onClick={() => setDeletingSpec(spec)}
                              title="Delete this option from vehicle"
                              className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                            >
                              <Trash2 size={13} />
                            </button>
                          ) : (
                            <span className="text-slate-600 text-xs">—</span>
                          )}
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
            Pick your Model Year and Car Model, then click <strong>Fetch Details</strong> to display and edit customer descriptions.
          </p>
        </div>
      )}
      {/* Single Option Delete Confirmation Modal */}
      {canDelete && deletingSpec && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 max-w-md w-full rounded-2xl p-5 sm:p-6 shadow-2xl border border-rose-200 dark:border-rose-500/30 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center shrink-0">
                <Trash2 size={20} className="text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Delete Option from Vehicle</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Remove from {vehicle?.car_name || vehicle?.katashiki}</p>
              </div>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              Are you sure you want to remove <strong className="text-emerald-700 dark:text-emerald-400 font-mono font-bold">{deletingSpec.option_code}</strong> ({deletingSpec.option_value}) from this vehicle specification?
            </p>
            <div className="text-xs text-rose-900 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 rounded-xl p-3 leading-relaxed font-medium">
              This option will no longer appear on PDF spec sheets or in this vehicle's specification list.
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDeletingSpec(null)}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold border border-slate-300 dark:border-slate-700 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSingle}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 !text-white text-xs font-bold transition-all shadow-md shadow-rose-900/30 flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                style={{ color: '#ffffff' }}
              >
                <Trash2 size={13} className={isDeleting ? 'animate-spin' : ''} style={{ color: '#ffffff' }} />
                <span style={{ color: '#ffffff' }}>{isDeleting ? 'Deleting...' : 'Confirm Delete'}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Bulk Delete Options Confirmation Modal */}
      {canDelete && showBulkDeleteModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 max-w-md w-full rounded-2xl p-5 sm:p-6 shadow-2xl border border-rose-200 dark:border-rose-500/30 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center shrink-0">
                <Trash2 size={20} className="text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Delete Selected Options</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Remove {selectedSpecIds.size} options from this vehicle</p>
              </div>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              Are you sure you want to permanently remove <strong className="text-rose-600 dark:text-rose-400 font-bold">{selectedSpecIds.size}</strong> selected option{selectedSpecIds.size > 1 ? 's' : ''} from <strong className="text-slate-900 dark:text-white">{vehicle?.car_name || vehicle?.katashiki}</strong>?
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowBulkDeleteModal(false)}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold border border-slate-300 dark:border-slate-700 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteBulk}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 !text-white text-xs font-bold transition-all shadow-md shadow-rose-900/30 flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                style={{ color: '#ffffff' }}
              >
                <Trash2 size={13} className={isDeleting ? 'animate-spin' : ''} style={{ color: '#ffffff' }} />
                <span style={{ color: '#ffffff' }}>{isDeleting ? 'Deleting...' : `Delete ${selectedSpecIds.size} Options`}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Manual Add Option Code & Option Value Modal */}
      {canEdit && showAddSpecModal && vehicle && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="glass-panel max-w-md w-full rounded-2xl p-5 sm:p-6 shadow-2xl border border-slate-700 space-y-4 animate-in zoom-in-95 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <PlusCircle size={16} className="text-emerald-400" />
                  <span>Add Manual Specification Option</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                  {vehicle.car_name || vehicle.katashiki} ({vehicle.model_year})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddSpecModal(false)}
                className="text-slate-400 hover:text-white transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {specifications.some(
              (s) =>
                (s.option_code || '').trim().toUpperCase() === (newSpec.option_code || '').trim().toUpperCase() &&
                (s.option_value || '').trim() === (newSpec.option_value || '').trim() &&
                (newSpec.option_code || '').trim() !== '' &&
                (newSpec.option_value || '').trim() !== ''
            ) && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300 flex items-start gap-2">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <span>This Option Code + Option Value already exists on this car. Saving will update it.</span>
              </div>
            )}

            <form onSubmit={handleAddManualSpec} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase mb-1">
                  Option Code *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newSpec.option_code}
                  onChange={(e) => setNewSpec((prev) => ({ ...prev, option_code: e.target.value.toUpperCase() }))}
                  placeholder="e.g. COOL BOX"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase mb-1">
                  Option Value *
                </label>
                <input
                  type="text"
                  required
                  value={newSpec.option_value}
                  onChange={(e) => setNewSpec((prev) => ({ ...prev, option_value: e.target.value }))}
                  placeholder="e.g. FRONT COOL BOX"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-300 uppercase">
                    Customer Description
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const code = (newSpec.option_code || '').trim().toUpperCase();
                      const val = (newSpec.option_value || '').trim();
                      if (code && val) {
                        setNewSpec((prev) => ({ ...prev, customer_description: `${code} - ${val}`.toUpperCase() }));
                      }
                    }}
                    className="text-[10px] text-emerald-400 hover:text-emerald-300 flex items-center gap-1 font-semibold cursor-pointer"
                  >
                    <RotateCcw size={11} />
                    <span>Auto-Generate</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={newSpec.customer_description}
                  onChange={(e) => setNewSpec((prev) => ({ ...prev, customer_description: e.target.value.toUpperCase() }))}
                  placeholder="Leave blank to auto-generate CODE - VALUE"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white uppercase focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase mb-1">
                  Option Type
                </label>
                <select
                  value={newSpec.option_type}
                  onChange={(e) => setNewSpec((prev) => ({ ...prev, option_type: e.target.value }))}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-semibold focus:border-emerald-500 focus:outline-none"
                >
                  {OPTION_TYPES.map((t) => (
                    <option key={t} value={t} className="bg-slate-900 text-white">{t}</option>
                  ))}
                </select>
              </div>

              <div className="pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={newSpec.is_highlighted}
                    onChange={(e) => setNewSpec((prev) => ({ ...prev, is_highlighted: e.target.checked }))}
                    className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 cursor-pointer"
                  />
                  <span>Highlight this specification in generated PDF</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddSpecModal(false)}
                  disabled={addingSpec}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingSpec}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-bold shadow-md shadow-emerald-950/40 transition-all inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  style={{ color: '#ffffff' }}
                >
                  {addingSpec ? (
                    <>
                      <RefreshCw size={13} className="animate-spin text-white" />
                      <span>Adding...</span>
                    </>
                  ) : (
                    <>
                      <PlusCircle size={13} />
                      <span>Add to Vehicle</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Fetch Saved Manual Options Modal (Multi-Select) */}
      {canEdit && showFetchManualModal && vehicle && typeof document !== 'undefined' && createPortal(
        (() => {
          const existingKeys = new Set(
            specifications.map(
              (s) => `${String(s.option_code || '').trim().toUpperCase()}:::${String(s.option_value || '').trim()}`
            )
          );
          const q = manualSearch.trim().toLowerCase();
          const filteredManual = manualOptionsList.filter((item) => {
            if (!q) return true;
            return (
              item.option_code.toLowerCase().includes(q) ||
              item.option_value.toLowerCase().includes(q) ||
              item.customer_description.toLowerCase().includes(q) ||
              (item.option_type || '').toLowerCase().includes(q) ||
              (item.source_cars || []).some((c) => c.toLowerCase().includes(q))
            );
          });
          const selectableFiltered = filteredManual.filter((item) => !existingKeys.has(item.key));
          const allFilteredSelected =
            selectableFiltered.length > 0 && selectableFiltered.every((item) => selectedManualKeys.has(item.key));

          return (
            <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
              <div className="glass-panel max-w-2xl w-full rounded-2xl p-5 sm:p-6 shadow-2xl border border-slate-700 space-y-4 animate-in zoom-in-95 max-h-[90vh] flex flex-col">
                <div className="flex items-center justify-between pb-3 border-b border-slate-800 shrink-0">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Layers size={16} className="text-emerald-400" />
                      <span>Fetch Saved Manual Options</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Select one or more manually added options to apply to{' '}
                      <strong className="text-white font-mono">{vehicle.car_name || vehicle.katashiki}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFetchManualModal(false)}
                    className="text-slate-400 hover:text-white transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Search + Select All bar */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
                  <div className="relative flex-1">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      autoFocus
                      value={manualSearch}
                      onChange={(e) => setManualSearch(e.target.value)}
                      placeholder="Search option code, value, description, model no., or SFX..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  {selectableFiltered.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedManualKeys((prev) => {
                          const next = new Set(prev);
                          if (allFilteredSelected) {
                            selectableFiltered.forEach((i) => next.delete(i.key));
                          } else {
                            selectableFiltered.forEach((i) => next.add(i.key));
                          }
                          return next;
                        });
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      {allFilteredSelected ? 'Deselect All' : `Select All (${selectableFiltered.length})`}
                    </button>
                  )}
                </div>

                {/* Options List */}
                <div className="flex-1 min-h-[220px] max-h-[380px] overflow-y-auto rounded-xl border border-slate-800 divide-y divide-slate-800/80 bg-slate-950/40">
                  {loadingManualOptions ? (
                    <div className="p-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                      <RefreshCw size={14} className="animate-spin text-emerald-400" />
                      <span>Loading saved manual options...</span>
                    </div>
                  ) : filteredManual.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      {manualOptionsList.length === 0
                        ? 'No manually added options found yet. Use "Add Option" on any car first.'
                        : 'No saved manual options match your search.'}
                    </div>
                  ) : (
                    filteredManual.map((item) => {
                      const isAlreadyOnCar = existingKeys.has(item.key);
                      const isChecked = !isAlreadyOnCar && selectedManualKeys.has(item.key);
                      return (
                        <label
                          key={item.key}
                          className={`flex items-start gap-3 p-3 transition-colors ${
                            isAlreadyOnCar
                              ? 'bg-slate-900/30 opacity-70 cursor-default'
                              : isChecked
                              ? 'bg-emerald-500/10 cursor-pointer'
                              : 'hover:bg-slate-800/40 cursor-pointer'
                          }`}
                        >
                          {isAlreadyOnCar ? (
                            <CheckCircle2 size={16} className="mt-0.5 text-emerald-400 shrink-0" title="Already on this car" />
                          ) : (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleManualOptionKey(item.key)}
                              className="mt-0.5 w-4 h-4 rounded border-slate-700 bg-slate-900 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 cursor-pointer shrink-0"
                            />
                          )}
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold font-mono text-emerald-400">
                                {item.option_code}
                              </span>
                              <span className="text-[11px] font-mono text-slate-300 bg-slate-800/80 px-2 py-0.5 rounded border border-slate-700/70">
                                {item.option_value}
                              </span>
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded border border-slate-700 text-slate-300 bg-slate-900">
                                {item.option_type || 'N/A'}
                              </span>
                              {Boolean(item.is_highlighted) && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                  Highlighted
                                </span>
                              )}
                              {isAlreadyOnCar && (
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                  Already on this car
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-200 font-medium break-words">
                              {item.customer_description}
                            </p>
                            {item.source_cars && item.source_cars.length > 0 && (
                              <p className="text-[10px] text-slate-400 truncate">
                                Saved on: {item.source_cars.slice(0, 3).join(', ')}
                                {item.source_cars.length > 3 ? ` +${item.source_cars.length - 3} more` : ''}
                              </p>
                            )}
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowFetchManualModal(false)}
                      disabled={applyingManual}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyManualOptions}
                      disabled={applyingManual || selectedManualKeys.size === 0}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-bold shadow-md shadow-emerald-950/40 transition-all inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      style={{ color: '#ffffff' }}
                    >
                      {applyingManual ? (
                        <>
                          <RefreshCw size={13} className="animate-spin text-white" />
                          <span>Applying...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={13} />
                          <span>Fetch & Apply ({selectedManualKeys.size})</span>
                        </>
                      )}
                    </button>
                </div>
              </div>
            </div>
          );
        })(),
        document.body
      )}

      {/* Unsaved Changes Navigation Confirmation Modal */}
      {pendingNavigation && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[10000] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 max-w-md w-full rounded-2xl p-5 sm:p-6 shadow-2xl border border-amber-200 dark:border-amber-500/30 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-3 text-amber-600 dark:text-amber-400">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
                <AlertCircle size={22} className="text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Unsaved Changes</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  You have {unsavedCount} unsaved modification{unsavedCount > 1 ? 's' : ''} on this vehicle
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
              Are you sure you want to navigate away without saving? If you leave now, all your edits on this vehicle specification sheet will be lost.
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPendingNavigation(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-500 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer transition-colors"
              >
                Stay on Page
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextAction = pendingNavigation;
                  setPendingNavigation(null);
                  setSpecifications(originalSpecs.map(s => ({ ...s })));
                  if (typeof nextAction === 'function') {
                    nextAction();
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/50 text-xs font-bold cursor-pointer transition-colors"
              >
                Discard & Leave
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  const saved = await handleSave();
                  if (saved) {
                    const nextAction = pendingNavigation;
                    setPendingNavigation(null);
                    if (typeof nextAction === 'function') {
                      nextAction();
                    }
                  }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-bold shadow-md shadow-emerald-950/40 cursor-pointer transition-all inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                style={{ color: '#ffffff' }}
              >
                {saving ? (
                  <>
                    <RefreshCw size={13} className="animate-spin text-white" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save size={13} />
                    <span>Save & Proceed</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
