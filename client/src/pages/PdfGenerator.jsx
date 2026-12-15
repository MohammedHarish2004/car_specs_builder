import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  FileText,
  Download,
  Eye,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Car,
  Palette,
  Image,
  Layers,
  ChevronDown,
  ExternalLink,
  Sparkles,
  Check,
  X,
  LayoutGrid
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import SearchableSelect from '../components/SearchableSelect';

export default function PdfGenerator({ selectedVehicle, showToast, onNavigate, isFullScreen = false }) {
  const { canEdit, isSales } = useAuth();
  const [vehicles, setVehicles] = useState([]);
  // Material Code filter toggle: default OFF (false) for admin/marketing so all vehicles are shown.
  // Not stored in localStorage so a page refresh always returns to this default.
  const [onlyMaterialNo, setOnlyMaterialNo] = useState(false);
  const [currentVehicleId, setCurrentVehicleId] = useState(selectedVehicle ? selectedVehicle.id : null);
  const [vehicleDetails, setVehicleDetails] = useState(null);
  const [loadingVehicles, setLoadingVehicles] = useState(true);
  const [loadingOptions, setLoadingOptions] = useState(false);

  // Editable Car Name & Description for Spec Sheet Header
  const [carName, setCarName] = useState('');
  const [carDescription, setCarDescription] = useState('');
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // PDF Output Mode & Image/Color Customization ('both' | 'specs_only' | 'images_only')
  const [pdfMode, setPdfMode] = useState('both');
  const [includeSpecs, setIncludeSpecs] = useState(true);
  const [includeImages, setIncludeImages] = useState(true);
  const [includeLogo, setIncludeLogo] = useState(false);
  const [imagesPerRow, setImagesPerRow] = useState(2);
  const [selectedColorIds, setSelectedColorIds] = useState([]);

  // Generation & Status
  const [generating, setGenerating] = useState(false);
  const [lastGenerated, setLastGenerated] = useState(null);
  const [previewPdfUrl, setPreviewPdfUrl] = useState(null);

  // Water filling liquid loading animation & Magic text
  const [waterProgress, setWaterProgress] = useState(15);
  const [magicMessageIndex, setMagicMessageIndex] = useState(0);

  const magicMessages = [
    "Gathering technical specifications & options...",
    "Rendering high-definition vehicle colour photos...",
    "Applying Moto Spec automotive branding...",
    "Formatting pixel-perfect curved spec tables...",
    "Finalizing print-ready document...",
  ];

  // 1. Fetch all vehicle models
  const fetchVehicles = async () => {
    try {
      setLoadingVehicles(true);
      const res = await api.getPdfVehicles();
      if (res.success && res.vehicles) {
        setVehicles(res.vehicles);
        const scoped = (!canEdit || onlyMaterialNo)
          ? res.vehicles.filter((v) => v.material_no && String(v.material_no).trim() !== '')
          : res.vehicles;

        const targetId = selectedVehicle?.id || currentVehicleId;
        if (targetId && scoped.some((v) => v.id === Number(targetId))) {
          setCurrentVehicleId(Number(targetId));
        } else if (scoped.length > 0) {
          setCurrentVehicleId(scoped[0].id);
        }
      }
    } catch (err) {
      console.error('Failed to load vehicles for PDF:', err);
      if (showToast) {
        showToast({ type: 'error', title: 'Load Error', message: err.message });
      }
    } finally {
      setLoadingVehicles(false);
    }
  };

  // 2. Fetch specific vehicle options, colors & images
  const fetchVehicleOptions = async (vehicleId) => {
    if (!vehicleId) return;
    try {
      setLoadingOptions(true);
      const res = await api.getPdfVehicleOptions(vehicleId);
      if (res.success) {
        setVehicleDetails(res);
        setCarName(res.vehicle.car_name || '');
        setCarDescription(
          res.vehicle.car_description ||
          `Model Year ${res.vehicle.model_year}`
        );

        // Pre-select all colors that have images
        const colors = res.colors || [];
        const colorsWithImages = colors.filter((c) => c.image_count > 0);
        if (colorsWithImages.length > 0) {
          setSelectedColorIds(colorsWithImages.map((c) => c.id));
          setIncludeImages(true);
          setIncludeSpecs(true);
          setPdfMode('both');
        } else {
          setSelectedColorIds([]);
          setIncludeImages(false);
          setIncludeSpecs(true);
          setPdfMode('specs_only');
        }
      }
    } catch (err) {
      console.error('Failed to load vehicle options:', err);
      if (showToast) {
        showToast({ type: 'error', title: 'Options Error', message: err.message });
      }
    } finally {
      setLoadingOptions(false);
    }
  };

  useEffect(() => {
    fetchVehicles();
  }, []);

  // Filter vehicles according to Material Code toggle (or fixed for sales)
  const displayVehicles = (!canEdit || onlyMaterialNo)
    ? vehicles.filter((v) => v.material_no && String(v.material_no).trim() !== '')
    : vehicles;

  // Auto-switch selected vehicle if current selection is not in the filtered display list
  useEffect(() => {
    if (displayVehicles.length > 0) {
      const isCurrentInList = displayVehicles.some((v) => v.id === Number(currentVehicleId));
      if (!isCurrentInList) {
        const matchSelected = selectedVehicle?.id && displayVehicles.find((v) => v.id === Number(selectedVehicle.id));
        setCurrentVehicleId(matchSelected ? matchSelected.id : displayVehicles[0].id);
      }
    } else {
      setCurrentVehicleId(null);
    }
  }, [onlyMaterialNo, vehicles, selectedVehicle]);

  useEffect(() => {
    if (selectedVehicle?.id) {
      if (canEdit && (!selectedVehicle.material_no || String(selectedVehicle.material_no).trim() === '')) {
        setOnlyMaterialNo(false);
      }
      setCurrentVehicleId(selectedVehicle.id);
    }
  }, [selectedVehicle, canEdit]);

  useEffect(() => {
    if (currentVehicleId) {
      fetchVehicleOptions(currentVehicleId);
    }
  }, [currentVehicleId]);

  // Handle saving Car Name & Description directly to vehicle_models
  const handleSaveCarDetails = async () => {
    if (!currentVehicleId || !canEdit || isSales) return;
    try {
      setIsSavingDetails(true);
      const res = await api.updateCarDetails(currentVehicleId, {
        car_name: carName,
        car_description: carDescription,
      });
      if (res.success) {
        setSavedSuccess(true);
        setTimeout(() => setSavedSuccess(false), 2500);
        // Update local vehicles list
        setVehicles((prev) =>
          prev.map((v) =>
            v.id === currentVehicleId
              ? { ...v, car_name: carName, car_description: carDescription }
              : v
          )
        );
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Save Failed', message: err.message });
      }
    } finally {
      setIsSavingDetails(false);
    }
  };

  // Switch between 'both', 'specs_only', and 'images_only'
  const handleSelectPdfMode = (mode) => {
    setPdfMode(mode);
    const colors = vehicleDetails?.colors || [];
    const withImages = colors.filter((c) => c.image_count > 0);

    if (mode === 'specs_only') {
      setIncludeSpecs(true);
      setIncludeImages(false);
      setSelectedColorIds([]);
    } else if (mode === 'images_only') {
      setIncludeSpecs(false);
      setIncludeImages(true);
      if (selectedColorIds.length === 0) {
        if (withImages.length > 0) {
          setSelectedColorIds(withImages.map((c) => c.id));
        } else if (colors.length > 0) {
          setSelectedColorIds(colors.map((c) => c.id));
        }
      }
    } else {
      setIncludeSpecs(true);
      setIncludeImages(true);
      if (selectedColorIds.length === 0) {
        if (withImages.length > 0) {
          setSelectedColorIds(withImages.map((c) => c.id));
        } else if (colors.length > 0) {
          setSelectedColorIds(colors.map((c) => c.id));
        }
      }
    }
  };

  // Handle Master Include Images checkbox toggle
  const handleToggleIncludeImages = (checked) => {
    setIncludeImages(checked);
    if (!checked) {
      setSelectedColorIds([]);
      setIncludeSpecs(true);
      setPdfMode('specs_only');
    } else {
      setPdfMode(includeSpecs ? 'both' : 'images_only');
      const colors = vehicleDetails?.colors || [];
      const withImages = colors.filter((c) => c.image_count > 0);
      if (withImages.length > 0) {
        setSelectedColorIds(withImages.map((c) => c.id));
      } else if (colors.length > 0) {
        setSelectedColorIds(colors.map((c) => c.id));
      }
    }
  };

  // Toggle individual color selection card/checkbox
  const handleToggleColor = (colorId) => {
    setSelectedColorIds((prev) => {
      const next = prev.includes(colorId)
        ? prev.filter((id) => id !== colorId)
        : [...prev, colorId];

      // When all images are disabled in 'both' mode, switch to specs_only
      if (next.length === 0) {
        if (includeSpecs) {
          setIncludeImages(false);
          setPdfMode('specs_only');
        }
      } else {
        setIncludeImages(true);
        setPdfMode(includeSpecs ? 'both' : 'images_only');
      }

      return next;
    });
  };

  // Select all color images
  const handleSelectAllColors = () => {
    const colors = vehicleDetails?.colors || [];
    const allIds = colors.map((c) => c.id);
    setSelectedColorIds(allIds);
    if (allIds.length > 0) {
      setIncludeImages(true);
      setPdfMode(includeSpecs ? 'both' : 'images_only');
    }
  };

  // Disable all color images (switches to Specs Only if specs are enabled)
  const handleDisableAllColors = () => {
    setSelectedColorIds([]);
    if (includeSpecs) {
      setIncludeImages(false);
      setPdfMode('specs_only');
    }
  };

  // Trigger PDF Generation
  const handleGeneratePdf = async () => {
    if (!currentVehicleId) return;

    const hasImagesToInclude = Boolean(includeImages && selectedColorIds.length > 0);
    if (!includeSpecs && !hasImagesToInclude) {
      if (showToast) {
        showToast({
          type: 'warning',
          title: 'Select Images',
          message: 'Please select at least one colour with images for Images Only PDF.',
        });
      }
      return;
    }

    let progressTimer = null;
    let messageTimer = null;

    try {
      setGenerating(true);
      setWaterProgress(14);
      setMagicMessageIndex(0);

      // Smooth progressive water level rising from 14% to ~93% while Puppeteer compiles
      progressTimer = setInterval(() => {
        setWaterProgress((prev) => {
          if (prev >= 93) return prev;
          const increment = prev < 50 ? 3.2 : prev < 75 ? 1.8 : 0.7;
          return Math.min(93, +(prev + increment).toFixed(1));
        });
      }, 100);

      // Cycle magic sub-messages every 1.6s
      messageTimer = setInterval(() => {
        setMagicMessageIndex((prev) => (prev + 1) % magicMessages.length);
      }, 1600);

      const payload = {
        vehicleId: currentVehicleId,
        carName: carName.trim(),
        carDescription: carDescription.trim(),
        includeSpecs: Boolean(includeSpecs),
        includeImages: hasImagesToInclude,
        includeLogo: includeLogo,
        imagesPerRow: imagesPerRow,
        selectedColorIds: hasImagesToInclude ? selectedColorIds : [],
      };

      const res = await api.generatePdf(payload);

      // Complete the water filling to 100% on success!
      if (progressTimer) clearInterval(progressTimer);
      if (messageTimer) clearInterval(messageTimer);
      setWaterProgress(100);

      // Brief 500ms delay to display 100% full water state
      await new Promise((resolve) => setTimeout(resolve, 500));

      if (res.success) {
        let downloadUrl = res.downloadUrl;
        let previewUrl = res.previewUrl;

        if (res.pdfBase64) {
          try {
            const binaryString = atob(res.pdfBase64);
            const len = binaryString.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) {
              bytes[i] = binaryString.charCodeAt(i);
            }
            const blob = new Blob([bytes], { type: 'application/pdf' });
            const blobUrl = URL.createObjectURL(blob);
            downloadUrl = blobUrl;
            previewUrl = blobUrl;
          } catch (e) {
            console.error('Error creating Blob URL from base64 PDF:', e);
          }
        }

        setLastGenerated({
          ...res,
          downloadUrl,
          previewUrl,
        });

        if (showToast) {
          showToast({
            type: 'success',
            title: 'PDF Generated Successfully',
            message: `Created specification sheet (${(res.fileSize / 1024).toFixed(1)} KB).`,
          });
        }
      }
    } catch (err) {
      if (progressTimer) clearInterval(progressTimer);
      if (messageTimer) clearInterval(messageTimer);
      console.error('PDF Generation Error:', err);
      if (showToast) {
        showToast({ type: 'error', title: 'Generation Failed', message: err.message });
      }
    } finally {
      if (progressTimer) clearInterval(progressTimer);
      if (messageTimer) clearInterval(messageTimer);
      setGenerating(false);
    }
  };

  // Safe PDF download ensuring clean filename in both web browser and Electron desktop app
  const handleDownloadPdf = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!lastGenerated) return;

    const targetFilename = lastGenerated.filename || `${carName || 'Vehicle'}_Specification_Sheet.pdf`;

    // 1. If running in Electron desktop app: use native save-pdf dialog with target filename & base64 bytes
    if (window.electronAPI && typeof window.electronAPI.invoke === 'function') {
      window.electronAPI.invoke('save-pdf', {
        url: lastGenerated.downloadUrl,
        filename: targetFilename,
        base64Data: lastGenerated.pdfBase64 || null,
      }).then((res) => {
        if (res && res.filePath && showToast) {
          showToast({
            type: 'success',
            title: 'PDF Saved Successfully',
            message: `Saved specification sheet as "${targetFilename}"`,
          });
        }
      }).catch((err) => {
        console.error('Electron save-pdf error:', err);
      });
      return;
    }

    // 2. In web browser: trigger anchor download with explicit filename attribute
    const link = document.createElement('a');
    link.href = lastGenerated.downloadUrl;
    link.download = targetFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const selectedVehicleObj = vehicles.find((v) => v.id === Number(currentVehicleId));
  const availableColors = vehicleDetails?.colors || [];
  const specStats = vehicleDetails?.specStats || {};

  return (
    <div className="space-y-6 animate-in fade-in duration-200 w-full">
      {/* Top Header Card */}
      <div className="glass-panel rounded-2xl p-6 shadow-xl border border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-teal-500/10 border border-teal-500/20 text-teal-400">
                <FileText size={20} />
              </span>
              <div>
                <h1 className="text-lg font-bold text-white tracking-tight">
                  Automotive Specification Sheet PDF Generator
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Generate professional customer specification sheets with custom marketing titles, categorized option tables, vehicle color renders, and official company branding.
                </p>
              </div>
            </div>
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
                onClick={() => setOnlyMaterialNo((prev) => !prev)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all border shadow-sm active:scale-95 ${
                  onlyMaterialNo
                    ? 'bg-emerald-600 hover:bg-emerald-500 !text-white border-emerald-500 shadow-emerald-900/30'
                    : 'bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-400 border-slate-300 dark:border-slate-700'
                }`}
                style={onlyMaterialNo ? { color: '#ffffff' } : {}}
                title={
                  onlyMaterialNo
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

            <button
              onClick={() => {
                fetchVehicles();
                if (currentVehicleId) fetchVehicleOptions(currentVehicleId);
              }}
              className="p-2.5 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl border border-slate-700 transition-colors"
              title="Refresh Vehicle & PDF Data"
            >
              <RefreshCw size={14} className={loadingVehicles ? 'animate-spin text-teal-400' : ''} />
            </button>
          </div>
        </div>

        {/* 1. Vehicle Model Selection Dropdown */}
        <div className="mt-5">
          <div className="flex items-center justify-between mb-2">
            <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
              Select Vehicle Model (Car Model &bull; Name) *
            </label>
            <span className="text-[11px] font-semibold text-slate-400">
              {displayVehicles.length} {displayVehicles.length === 1 ? 'vehicle' : 'vehicles'} available
            </span>
          </div>
          <SearchableSelect
            options={displayVehicles.map((v) => {
              const sfxPart = v.sfx ? ` [${v.sfx}]` : '';
              const carNamePart = v.car_name ? ` — ${v.car_name}` : '';
              const matPart = v.material_no && String(v.material_no).trim() !== '' ? ` | MAT: ${v.material_no.trim()}` : '';
              const colorCount = v.color_count || 0;
              const colorPart = ` | ${colorCount} ${colorCount === 1 ? 'Color' : 'Colors'}`;

              return {
                value: v.id,
                label: `${v.katashiki}${sfxPart}${carNamePart}${matPart}${colorPart}`,
              };
            })}
            value={currentVehicleId || ''}
            onChange={(val) => setCurrentVehicleId(Number(val))}
            isDisabled={loadingVehicles || displayVehicles.length === 0}
            placeholder={
              loadingVehicles
                ? 'Loading vehicles...'
                : displayVehicles.length === 0
                ? (onlyMaterialNo ? 'No vehicle models found with Material Code' : 'No vehicle models found')
                : '-- Select Vehicle Model --'
            }
            isMono={true}
          />
          {displayVehicles.length === 0 && !loadingVehicles && (
            <div className="mt-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0 text-amber-400" />
                <span>
                  {onlyMaterialNo
                    ? 'No vehicle records found with a Material Code entered.'
                    : 'No vehicle records found.'}
                </span>
              </div>
              {canEdit && onlyMaterialNo && (
                <button
                  type="button"
                  onClick={() => setOnlyMaterialNo(false)}
                  className="px-2.5 py-1 text-[11px] font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 rounded-lg border border-amber-500/40 transition-colors"
                >
                  Show All Cars
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Grid: Customization Form & Specification Overview */}
      {selectedVehicleObj && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left / Middle: PDF Customization Panel */}
          <div className="lg:col-span-8 space-y-6">
            {/* PDF Output Mode Selector (Both | Specs Only | Images Only) */}
            <div className="glass-panel rounded-2xl p-5 shadow-xl border border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                  <FileText size={14} className="text-emerald-400" />
                  PDF Content Mode
                </h3>
                <span className="text-[11px] text-slate-400">
                  Choose whether to include Specifications, Images, or Both
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSelectPdfMode('both')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    pdfMode === 'both'
                      ? 'bg-emerald-500/15 border-emerald-500/50 ring-1 ring-emerald-500/30 shadow-sm'
                      : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className={`text-xs font-bold ${pdfMode === 'both' ? 'text-emerald-300' : 'text-slate-200'}`}>
                      Specs + Images
                    </span>
                    <Layers size={14} className={pdfMode === 'both' ? 'text-emerald-400' : 'text-slate-500'} />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Full spec sheet followed by dedicated colour image pages
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectPdfMode('specs_only')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    pdfMode === 'specs_only'
                      ? 'bg-teal-500/15 border-teal-500/50 ring-1 ring-teal-500/30 shadow-sm'
                      : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className={`text-xs font-bold ${pdfMode === 'specs_only' ? 'text-teal-300' : 'text-slate-200'}`}>
                      Specs Only
                    </span>
                    <FileText size={14} className={pdfMode === 'specs_only' ? 'text-teal-400' : 'text-slate-500'} />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Only technical &amp; feature specifications (no images)
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectPdfMode('images_only')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    pdfMode === 'images_only'
                      ? 'bg-amber-500/15 border-amber-500/50 ring-1 ring-amber-500/30 shadow-sm'
                      : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className={`text-xs font-bold ${pdfMode === 'images_only' ? 'text-amber-300' : 'text-slate-200'}`}>
                      Images Only
                    </span>
                    <Image size={14} className={pdfMode === 'images_only' ? 'text-amber-400' : 'text-slate-500'} />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Only selected vehicle colour photo pages (no spec tables)
                  </p>
                </button>
              </div>
            </div>

            {/* Header Content Customization */}
            <div className="glass-panel rounded-2xl p-6 shadow-xl border border-slate-800 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                  <Sparkles size={14} className="text-amber-400" />
                  PDF Header Information
                </h3>
                {savedSuccess && (
                  <span className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1">
                    <Check size={12} /> Saved to Model
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Marketing Car Name */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold text-slate-300">
                      Car Marketing Name (Shown as Main PDF Title)
                    </label>
                    {(!canEdit || isSales) && (
                      <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                        Read Only
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={carName}
                    onChange={(e) => setCarName(e.target.value)}
                    onBlur={handleSaveCarDetails}
                    disabled={!canEdit || isSales}
                    placeholder="e.g. Toyota Hilux 4x4 Double Cabin"
                    className={`w-full bg-slate-900 border rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-slate-600 font-medium shadow-inner transition-colors ${
                      (!canEdit || isSales)
                        ? 'border-slate-800 opacity-60 cursor-not-allowed bg-slate-950/60'
                        : 'border-slate-700 focus:border-teal-500 focus:outline-none'
                    }`}
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Appears in bold blue at top left of spec sheet.
                  </p>
                </div>

                {/* Marketing Car Description - commented out as requested. Uncomment in future if needed
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold text-slate-300">
                      Car Description / Subtitle
                    </label>
                    {(!canEdit || isSales) && (
                      <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                        Read Only
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={carDescription}
                    onChange={(e) => setCarDescription(e.target.value)}
                    onBlur={handleSaveCarDetails}
                    disabled={!canEdit || isSales}
                    placeholder="e.g. 2026 GLX Petrol, GCC, THAILAND"
                    className={`w-full bg-slate-900 border rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-slate-600 font-medium shadow-inner transition-colors ${
                      (!canEdit || isSales)
                        ? 'border-slate-800 opacity-60 cursor-not-allowed bg-slate-950/60'
                        : 'border-slate-700 focus:border-teal-500 focus:outline-none'
                    }`}
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Appears directly underneath the main title.
                  </p>
                </div>
                */}
              </div>
            </div>

            {/* Color Checkbox & Vehicle Images Selection */}
            <div className="glass-panel rounded-2xl p-6 shadow-xl border border-slate-800 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
                <div className="flex items-center gap-2">
                  <Palette size={16} className="text-teal-400" />
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                    Vehicle Colour Renders & Gallery
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Master Logo Inclusion Toggle */}
                  <button
                    type="button"
                    onClick={() => setIncludeLogo(!includeLogo)}
                    className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all ${includeLogo
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 shadow-sm'
                        : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
                      }`}
                    title="Toggle Moto Spec company logo on generated PDF"
                  >
                    <span>{includeLogo ? '✓ With Moto Spec Logo' : '✕ Without Logo (Unbranded)'}</span>
                  </button>

                  {/* Quick Select / Disable All Buttons */}
                  {availableColors.length > 0 && (
                    <div className="flex items-center gap-1.5 bg-slate-900/80 p-0.5 rounded-xl border border-slate-800">
                      <button
                        type="button"
                        onClick={handleSelectAllColors}
                        className="px-2.5 py-1 text-[11px] font-semibold text-teal-400 hover:text-teal-300 hover:bg-teal-500/10 rounded-lg transition-colors"
                        title="Select and include all colour images"
                      >
                        Select All
                      </button>
                      <span className="text-slate-700">•</span>
                      <button
                        type="button"
                        onClick={handleDisableAllColors}
                        className="px-2.5 py-1 text-[11px] font-semibold text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded-lg transition-colors"
                        title="Disable all images (uncheck Include Images)"
                      >
                        Disable All
                      </button>
                    </div>
                  )}

                  {/* Master Image Inclusion Toggle */}
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer select-none bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 transition-colors">
                    <input
                      type="checkbox"
                      checked={includeImages}
                      onChange={(e) => handleToggleIncludeImages(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-400 text-teal-600 focus:ring-teal-500 bg-white dark:bg-slate-950 cursor-pointer"
                    />
                    <span>Include Images</span>
                  </label>
                </div>
              </div>

              {/* Image Grid Layout Selector */}
              {includeImages && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/80 shadow-xs dark:shadow-inner">
                  <div className="flex items-center gap-2.5">
                    <div className="p-1.5 rounded-lg bg-teal-100 text-teal-800 border border-teal-300 dark:bg-teal-500/10 dark:text-teal-400 dark:border-teal-500/20 shrink-0">
                      <LayoutGrid size={16} />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-200 block">
                        Full-Page Photo Showcase (1 Image Per Page)
                      </span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400">
                        {includeSpecs
                          ? 'Specification tables appear first, followed by each vehicle render presented on its own dedicated full page.'
                          : 'Images Only mode: each selected vehicle render is exported on its own dedicated full page with no spec tables.'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 bg-teal-100 text-teal-900 border border-teal-300 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-500/30 px-3 py-1.5 rounded-xl shrink-0 self-start sm:self-auto text-xs font-bold shadow-xs">
                    <span className="w-2 h-2 rounded-full bg-teal-600 dark:bg-teal-400 animate-pulse"></span>
                    <span>1 Image / Dedicated Page</span>
                  </div>
                </div>
              )}

              {!includeSpecs && selectedColorIds.length === 0 && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0 text-amber-400" />
                  <span>Select at least one colour with images below to generate an Images Only PDF.</span>
                </div>
              )}

              {/* Notice when Images are disabled */}
              {!includeImages && (
                <div className="p-3.5 rounded-xl bg-slate-900/60 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-300 animate-in fade-in duration-150">
                  <div className="flex items-center gap-2.5">
                    <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20 shrink-0">
                      <FileText size={15} />
                    </span>
                    <div>
                      <strong className="text-white block font-semibold">Images Disabled (Spec Sheet Only Mode)</strong>
                      <span className="text-slate-400 text-[11px]">
                        The PDF will be generated without vehicle images. Click any colour card below or toggle &quot;Include Images&quot; to re-enable renders.
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleIncludeImages(true)}
                    className="px-3 py-1.5 rounded-lg bg-teal-500/15 hover:bg-teal-500/25 text-teal-300 border border-teal-500/30 text-xs font-semibold transition-colors shrink-0 self-start sm:self-auto"
                  >
                    Enable Images
                  </button>
                </div>
              )}

              <div>
                <p className="text-xs text-slate-400 mb-3">
                  Select which color&apos;s images to feature in the PDF header gallery ({imagesPerRow} per row):
                </p>

                {availableColors.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-center space-y-2">
                    <p className="text-xs text-slate-400">
                      No colours or images have been uploaded for this model yet.
                    </p>
                    {onNavigate && canEdit && (
                      <button
                        onClick={() => onNavigate('color-images')}
                        className="px-3 py-1.5 rounded-lg bg-teal-500/10 text-teal-300 border border-teal-500/20 text-xs font-semibold hover:bg-teal-500/20 transition-colors inline-flex items-center gap-1.5"
                      >
                        <Image size={13} /> Go to Vehicle Colour Images to add renders
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {availableColors.map((col) => {
                      const isChecked = Boolean(includeImages && selectedColorIds.includes(col.id));
                      return (
                        <div
                          key={col.id}
                          onClick={() => handleToggleColor(col.id)}
                          className={`p-3.5 rounded-xl border transition-all cursor-pointer select-none ${isChecked
                              ? 'bg-teal-500/10 border-teal-500/40 shadow-sm shadow-teal-500/10 ring-1 ring-teal-500/20'
                              : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 text-slate-400 opacity-70 hover:opacity-100'
                            }`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <label className="flex items-center gap-2.5 cursor-pointer pointer-events-none">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                readOnly
                                className="w-4 h-4 rounded border-slate-700 text-teal-600 focus:ring-teal-500 bg-slate-950"
                              />
                              <span className={`font-bold text-xs ${isChecked ? 'text-white' : 'text-slate-300'}`}>
                                {col.color_name}
                              </span>
                            </label>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${col.image_count > 0
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-slate-800 text-slate-500'
                                }`}
                            >
                              {col.image_count} {col.image_count === 1 ? 'image' : 'images'}
                            </span>
                          </div>

                          {/* Image previews row */}
                          {col.images && col.images.length > 0 ? (
                            <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
                              {col.images.slice(0, 5).map((img, idx) => (
                                <div
                                  key={img.id}
                                  className="w-12 h-9 rounded bg-slate-950 border border-slate-700/80 overflow-hidden shrink-0 flex items-center justify-center"
                                >
                                  <img
                                    src={img.image_path}
                                    alt={img.file_name}
                                    className="w-full h-full object-contain"
                                  />
                                </div>
                              ))}
                              {col.images.length > 5 && (
                                <span className="text-[10px] text-slate-500 font-mono pl-1">
                                  +{col.images.length - 5}
                                </span>
                              )}
                            </div>
                          ) : (
                            <p className="text-[10px] text-slate-600 italic">No renders uploaded</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Specifications Included Overview */}
            {includeSpecs && (
            <div className="glass-panel rounded-2xl p-6 shadow-xl border border-slate-800 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                  <Layers size={14} className="text-teal-400" />
                  Specification Sections Included in PDF
                </h3>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-center text-xs">
                <div className="p-3 rounded-xl bg-teal-500/10 border border-teal-500/20">
                  <span className="text-[10px] text-teal-300 uppercase tracking-wider block font-semibold">Technical</span>
                  <span className="text-base font-bold text-teal-400 font-mono">{specStats.technical || 0}</span>
                </div>
                <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20">
                  <span className="text-[10px] text-purple-300 uppercase tracking-wider block font-semibold">Interior</span>
                  <span className="text-base font-bold text-purple-400 font-mono">{specStats.interior || 0}</span>
                </div>
                <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20">
                  <span className="text-[10px] text-blue-300 uppercase tracking-wider block font-semibold">Exterior</span>
                  <span className="text-base font-bold text-blue-400 font-mono">{specStats.exterior || 0}</span>
                </div>
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20">
                  <span className="text-[10px] text-rose-300 uppercase tracking-wider block font-semibold">Safety</span>
                  <span className="text-base font-bold text-rose-400 font-mono">{specStats.safety || 0}</span>
                </div>
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                  <span className="text-[10px] text-amber-300 uppercase tracking-wider block font-semibold">Audio</span>
                  <span className="text-base font-bold text-amber-400 font-mono">{specStats.audio || 0}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-semibold">Total Specs</span>
                  <span className="text-base font-bold text-white font-mono">{specStats.total || 0}</span>
                </div>
              </div>
            </div>
            )}
          </div>

          {/* Right Column: Generation Action Card & Last Output */}
          <div className="lg:col-span-4 space-y-6">
            <div className="glass-panel rounded-2xl p-6 shadow-xl border border-slate-800 space-y-5">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                Generate Document
              </h3>

              <div className="space-y-3 text-xs text-slate-300 bg-slate-900/70 p-4 rounded-xl border border-slate-800">
                <div className="flex justify-between">
                  <span className="text-slate-400">Katashiki (Model):</span>
                  <span className="font-mono font-bold text-white">{selectedVehicleObj.katashiki}</span>
                </div>

                <div className="flex justify-between">
                  <span className="text-slate-400">Model Year:</span>
                  <span className="font-mono text-white">{selectedVehicleObj.model_year}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Output Mode:</span>
                  <span className="font-semibold text-emerald-400">
                    {pdfMode === 'images_only'
                      ? 'Images Only'
                      : pdfMode === 'specs_only'
                      ? 'Specs Only'
                      : 'Specs + Images'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Specifications:</span>
                  <span className={`font-semibold ${includeSpecs ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {includeSpecs ? `Included (${specStats.total || 0})` : 'Excluded'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Images Included:</span>
                  <span className={`font-semibold ${includeImages && selectedColorIds.length > 0 ? 'text-teal-400' : 'text-slate-400'}`}>
                    {includeImages && selectedColorIds.length > 0
                      ? `Yes (${selectedColorIds.length} ${selectedColorIds.length === 1 ? 'Colour' : 'Colours'})`
                      : 'No'}
                  </span>
                </div>
                {includeImages && selectedColorIds.length > 0 && (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">Image Layout:</span>
                    <span className="font-semibold text-teal-300 text-[11px] bg-teal-500/10 px-2 py-0.5 rounded border border-teal-500/20">
                      1 Image Per Dedicated Page
                    </span>
                  </div>
                )}
                {includeSpecs && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Branding:</span>
                    <span className={`font-semibold ${includeLogo ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {includeLogo ? 'With Moto Spec Logo' : 'Without Logo (Unbranded)'}
                    </span>
                  </div>
                )}
              </div>

              {/* Generate PDF Button */}
              <button
                onClick={handleGeneratePdf}
                disabled={generating || !currentVehicleId || (!includeSpecs && (!includeImages || selectedColorIds.length === 0))}
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 !text-white font-bold text-xs transition-all shadow-lg shadow-teal-900/30 flex items-center justify-center gap-2 active:scale-98 disabled:opacity-50"
                style={{ color: '#ffffff' }}
              >
                {generating ? (
                  <>
                    <RefreshCw size={16} className="animate-spin text-white" style={{ color: '#ffffff' }} />
                    <span style={{ color: '#ffffff' }}>Compiling PDF Document...</span>
                  </>
                ) : (
                  <>
                    <FileText size={16} style={{ color: '#ffffff' }} />
                    <span style={{ color: '#ffffff' }}>Generate Customer PDF</span>
                  </>
                )}
              </button>

              {/* Last Generated Quick Actions */}
              {lastGenerated && (
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-500/30 space-y-3 animate-in fade-in shadow-sm">
                  <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-300 font-extrabold text-xs">
                    <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" />
                    <span>PDF Ready for Download</span>
                  </div>
                  <p className="text-[11px] font-mono font-bold text-slate-800 dark:text-slate-200 bg-white/90 dark:bg-slate-900/90 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 truncate" title={lastGenerated.filename}>
                    {lastGenerated.filename}
                  </p>
                  <div className="flex items-center gap-2">
                    <a
                      href={lastGenerated.downloadUrl}
                      download={lastGenerated.filename || 'specification.pdf'}
                      onClick={handleDownloadPdf}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
                      style={{ color: '#ffffff' }}
                    >
                      <Download size={13} style={{ color: '#ffffff', stroke: '#ffffff' }} />
                      <span style={{ color: '#ffffff' }}>Download</span>
                    </a>
                    <button
                      onClick={() => setPreviewPdfUrl(lastGenerated.previewUrl)}
                      className="py-2 px-3 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-sm"
                    >
                      <Eye size={13} className="text-slate-500 dark:text-slate-400" />
                      <span>Preview</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Document Quality Note */}
            <div className="p-4 rounded-xl bg-slate-100 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-400 space-y-2">
              <strong className="text-slate-900 dark:text-slate-200 block font-semibold">Print & Layout Standards</strong>
              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                Generated strictly in A4 Portrait with standard margins, matching automotive dealer specifications. Top right company logo is embedded directly from assets.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Water Filling & Magic Loading Modal (Portaled directly to document.body for full viewport coverage) */}
      {generating && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="max-w-sm w-full rounded-3xl p-8 border border-emerald-500/40 shadow-[0_0_60px_rgba(16,185,129,0.25)] flex flex-col items-center text-center space-y-6 relative overflow-hidden bg-slate-900 text-white">
            {/* Ambient glows */}
            <div className="absolute -top-20 -left-20 w-44 h-44 bg-teal-500/20 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute -bottom-20 -right-20 w-44 h-44 bg-emerald-500/20 rounded-full blur-3xl pointer-events-none" />

            {/* The Liquid Glass Orb Vessel */}
            <div className="relative w-36 h-36 rounded-full border-2 border-teal-400/50 bg-slate-950 overflow-hidden shadow-[inset_0_0_20px_rgba(0,0,0,0.8),0_0_35px_rgba(20,184,166,0.35)] ring-4 ring-teal-500/20 flex items-center justify-center">
              {/* Animated rising liquid */}
              <div
                className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-teal-700 via-teal-500 to-emerald-400 transition-all duration-150 ease-out"
                style={{ height: `${waterProgress}%` }}
              >
                {/* Wave layer 1 (Front) */}
                <div className="absolute -top-3 left-0 w-[200%] h-6 flex overflow-hidden opacity-90 animate-wave-front">
                  <svg className="w-full h-full text-teal-400 fill-current" viewBox="0 0 1200 120" preserveAspectRatio="none">
                    <path d="M0,0 C150,90 350,-40 500,50 C650,140 900,-20 1200,40 L1200,120 L0,120 Z" />
                  </svg>
                </div>
                {/* Wave layer 2 (Back) */}
                <div className="absolute -top-4 left-0 w-[200%] h-6 flex overflow-hidden opacity-60 animate-wave-back">
                  <svg className="w-full h-full text-emerald-300 fill-current" viewBox="0 0 1200 120" preserveAspectRatio="none">
                    <path d="M0,40 C300,-30 600,80 900,10 C1050,-20 1150,50 1200,30 L1200,120 L0,120 Z" />
                  </svg>
                </div>
                {/* Rising bubbles */}
                <span className="bubble bubble-1" />
                <span className="bubble bubble-2" />
                <span className="bubble bubble-3" />
                <span className="bubble bubble-4" />
              </div>

              {/* Glass surface reflection highlights */}
              <div className="absolute inset-0 rounded-full bg-gradient-to-b from-white/20 via-transparent to-black/40 pointer-events-none" />
              <div className="absolute top-2 left-4 w-8 h-4 rounded-full bg-white/40 blur-[1px] -rotate-45 pointer-events-none" />

              {/* Center percentage and sparkle badge */}
              <div className="relative z-10 flex flex-col items-center justify-center drop-shadow-lg select-none">
                <Sparkles size={22} className="text-white animate-pulse" />
                <span className="text-xl font-black font-mono text-white tracking-wider drop-shadow-md">
                  {Math.round(waterProgress)}%
                </span>
              </div>
            </div>

            {/* Magic Text Messaging */}
            <div className="space-y-2 relative z-10 max-w-xs">
              <h3 className="text-base font-extrabold text-emerald-400 flex items-center justify-center gap-2 drop-shadow">
                <span>✨ Compiling Specification PDF...</span>
              </h3>
              <p className="text-xs text-slate-200 font-medium min-h-[36px] flex items-center justify-center transition-all duration-300 animate-in fade-in">
                {magicMessages[magicMessageIndex]}
              </p>
            </div>

            {/* Bottom Progress Track */}
            <div className="w-full space-y-1.5 relative z-10 pt-1">
              <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden p-0.5 border border-slate-700 shadow-inner">
                <div
                  className="h-full bg-gradient-to-r from-teal-500 via-emerald-400 to-teal-300 rounded-full transition-all duration-200 shadow-[0_0_10px_rgba(20,184,166,0.6)]"
                  style={{ width: `${waterProgress}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>Moto Spec PDF Engine</span>
                <span>A4 Portrait Spec</span>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Live PDF Preview Modal (Portaled directly to document.body for full viewport coverage) */}
      {previewPdfUrl && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-5xl h-[92vh] sm:h-[90vh] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/70">
              <div className="flex items-center gap-2 min-w-0">
                <FileText size={16} className="text-emerald-600 dark:text-teal-400 shrink-0" />
                <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate max-w-[180px] sm:max-w-none">
                  Automotive Spec Sheet Preview
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={lastGenerated?.downloadUrl || previewPdfUrl}
                  download={lastGenerated?.filename || 'specification.pdf'}
                  onClick={handleDownloadPdf}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-bold transition-colors flex items-center gap-1.5 shadow-sm"
                  style={{ color: '#ffffff' }}
                >
                  <Download size={13} style={{ color: '#ffffff', stroke: '#ffffff' }} />
                  <span style={{ color: '#ffffff' }}>Download</span>
                </a>
                <button
                  onClick={() => setPreviewPdfUrl(null)}
                  className="p-1.5 text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl transition-colors"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 dark:bg-slate-950">
              <iframe
                src={previewPdfUrl}
                title="Specification PDF Preview"
                className="w-full h-full border-none"
              />
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
