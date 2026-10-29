import React, { useState, useEffect } from 'react';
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
import SearchableSelect from '../components/SearchableSelect';

export default function PdfGenerator({ selectedVehicle, showToast, onNavigate, isFullScreen = false }) {
  const [vehicles, setVehicles] = useState([]);
  const [currentVehicleId, setCurrentVehicleId] = useState(selectedVehicle ? selectedVehicle.id : null);
  const [vehicleDetails, setVehicleDetails] = useState(null);
  const [loadingVehicles, setLoadingVehicles] = useState(true);
  const [loadingOptions, setLoadingOptions] = useState(false);

  // Editable Car Name & Description for Spec Sheet Header
  const [carName, setCarName] = useState('');
  const [carDescription, setCarDescription] = useState('');
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Image & Color Customization
  const [includeImages, setIncludeImages] = useState(true);
  const [includeLogo, setIncludeLogo] = useState(true);
  const [imagesPerRow, setImagesPerRow] = useState(3);
  const [selectedColorIds, setSelectedColorIds] = useState([]);

  // Generation & Status
  const [generating, setGenerating] = useState(false);
  const [lastGenerated, setLastGenerated] = useState(null);
  const [previewPdfUrl, setPreviewPdfUrl] = useState(null);

  // 1. Fetch all vehicle models
  const fetchVehicles = async () => {
    try {
      setLoadingVehicles(true);
      const res = await api.getPdfVehicles();
      if (res.success && res.vehicles) {
        setVehicles(res.vehicles);
        if (!currentVehicleId && res.vehicles.length > 0) {
          const initial = selectedVehicle
            ? res.vehicles.find((v) => v.id === selectedVehicle.id) || res.vehicles[0]
            : res.vehicles[0];
          setCurrentVehicleId(initial.id);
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
        } else {
          setSelectedColorIds([]);
          setIncludeImages(false);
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

  useEffect(() => {
    if (currentVehicleId) {
      fetchVehicleOptions(currentVehicleId);
    }
  }, [currentVehicleId]);

  // Handle saving Car Name & Description directly to vehicle_models
  const handleSaveCarDetails = async () => {
    if (!currentVehicleId) return;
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

  // Handle Master Include Images checkbox toggle
  const handleToggleIncludeImages = (checked) => {
    setIncludeImages(checked);
    if (!checked) {
      setSelectedColorIds([]);
    } else {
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

      // When all images are disabled, automatically uncheck "Include Images" checkbox
      if (next.length === 0) {
        setIncludeImages(false);
      } else {
        setIncludeImages(true);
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
    }
  };

  // Disable all color images (automatic uncheck includeImages)
  const handleDisableAllColors = () => {
    setSelectedColorIds([]);
    setIncludeImages(false);
  };

  // Trigger PDF Generation
  const handleGeneratePdf = async () => {
    if (!currentVehicleId) return;
    try {
      setGenerating(true);
      const hasImagesToInclude = Boolean(includeImages && selectedColorIds.length > 0);
      const payload = {
        vehicleId: currentVehicleId,
        carName: carName.trim(),
        carDescription: carDescription.trim(),
        includeImages: hasImagesToInclude,
        includeLogo: includeLogo,
        imagesPerRow: imagesPerRow,
        selectedColorIds: hasImagesToInclude ? selectedColorIds : [],
      };

      const res = await api.generatePdf(payload);
      if (res.success) {
        setLastGenerated(res);
        if (showToast) {
          showToast({
            type: 'success',
            title: 'PDF Generated Successfully',
            message: `Created specification sheet (${(res.fileSize / 1024).toFixed(1)} KB).`,
          });
        }
      }
    } catch (err) {
      console.error('PDF Generation Error:', err);
      if (showToast) {
        showToast({ type: 'error', title: 'Generation Failed', message: err.message });
      }
    } finally {
      setGenerating(false);
    }
  };

  const selectedVehicleObj = vehicles.find((v) => v.id === Number(currentVehicleId));
  const availableColors = vehicleDetails?.colors || [];
  const specStats = vehicleDetails?.specStats || {};

  return (
    <div className={`space-y-6 animate-in fade-in duration-200 ${isFullScreen ? 'w-full' : 'max-w-7xl mx-auto'}`}>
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

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => {
                fetchVehicles();
                fetchHistory();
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
          <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
            Select Vehicle Model (Car Model &bull; Name) *
          </label>
          <SearchableSelect
            options={vehicles.map((v) => ({
              value: v.id,
              label: v.car_name ? `${v.katashiki} — ${v.car_name}` : v.katashiki,
            }))}
            value={currentVehicleId || ''}
            onChange={(val) => setCurrentVehicleId(Number(val))}
            isDisabled={loadingVehicles || vehicles.length === 0}
            placeholder="-- Select Vehicle Model --"
            isMono={true}
          />
        </div>
      </div>

      {/* Main Grid: Customization Form & Specification Overview */}
      {selectedVehicleObj && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left / Middle: PDF Customization Panel */}
          <div className="lg:col-span-8 space-y-6">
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
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Car Marketing Name (Shown as Main PDF Title)
                  </label>
                  <input
                    type="text"
                    value={carName}
                    onChange={(e) => setCarName(e.target.value)}
                    onBlur={handleSaveCarDetails}
                    placeholder="e.g. Toyota Hilux 4x4 Double Cabin"
                    className="w-full bg-slate-900 border border-slate-700 focus:border-teal-500 rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none transition-colors font-medium shadow-inner"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Appears in bold blue at top left of spec sheet.
                  </p>
                </div>

                {/* Marketing Car Description */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Car Description / Subtitle
                  </label>
                  <input
                    type="text"
                    value={carDescription}
                    onChange={(e) => setCarDescription(e.target.value)}
                    onBlur={handleSaveCarDetails}
                    placeholder="e.g. 2026 GLX Petrol, GCC, THAILAND"
                    className="w-full bg-slate-900 border border-slate-700 focus:border-teal-500 rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none transition-colors font-medium shadow-inner"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Appears directly underneath the main title.
                  </p>
                </div>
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
                    className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all ${
                      includeLogo
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 shadow-sm'
                        : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
                    }`}
                    title="Toggle Arabia One company logo on generated PDF"
                  >
                    <span>{includeLogo ? '✓ With Arabia One Logo' : '✕ Without Logo (Unbranded)'}</span>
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
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer select-none bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-700 hover:border-slate-600 transition-colors">
                    <input
                      type="checkbox"
                      checked={includeImages}
                      onChange={(e) => handleToggleIncludeImages(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-700 text-teal-600 focus:ring-teal-500 bg-slate-950 cursor-pointer"
                    />
                    <span>Include Images</span>
                  </label>
                </div>
              </div>

              {/* Image Grid Layout Selector (Admin Control: 3 or 6 per row) */}
              {includeImages && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-900/90 border border-slate-700/80 shadow-inner">
                  <div className="flex items-center gap-2.5">
                    <div className="p-1.5 rounded-lg bg-teal-500/10 text-teal-400 border border-teal-500/20 shrink-0">
                      <LayoutGrid size={16} />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-200 block">
                        PDF Image Layout (Admin Control)
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Choose vehicle photos per row: <strong>3 per row</strong> (larger display) or <strong>6 per row</strong> (compact strip).
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 shrink-0 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setImagesPerRow(3)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        imagesPerRow === 3
                          ? 'bg-teal-600 text-white shadow-sm shadow-teal-900/40'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                      }`}
                      title="Show 3 vehicle images per row in generated PDF"
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${imagesPerRow === 3 ? 'bg-white' : 'bg-slate-600'}`}></span>
                      <span>3 Per Row</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setImagesPerRow(6)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        imagesPerRow === 6
                          ? 'bg-teal-600 text-white shadow-sm shadow-teal-900/40'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                      }`}
                      title="Show 6 vehicle images per row in generated PDF"
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${imagesPerRow === 6 ? 'bg-white' : 'bg-slate-600'}`}></span>
                      <span>6 Per Row</span>
                    </button>
                  </div>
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
                    {onNavigate && (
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
                          className={`p-3.5 rounded-xl border transition-all cursor-pointer select-none ${
                            isChecked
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
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                col.image_count > 0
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
                <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20">
                  <span className="text-[10px] text-blue-300 uppercase tracking-wider block font-semibold">Exterior</span>
                  <span className="text-base font-bold text-blue-400 font-mono">{specStats.exterior || 0}</span>
                </div>
                <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20">
                  <span className="text-[10px] text-purple-300 uppercase tracking-wider block font-semibold">Interior</span>
                  <span className="text-base font-bold text-purple-400 font-mono">{specStats.interior || 0}</span>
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
                  <span className="text-slate-400">Images Included:</span>
                  <span className={`font-semibold ${includeImages && selectedColorIds.length > 0 ? 'text-teal-400' : 'text-slate-400'}`}>
                    {includeImages && selectedColorIds.length > 0
                      ? `Yes (${selectedColorIds.length} ${selectedColorIds.length === 1 ? 'Colour' : 'Colours'})`
                      : 'No (Spec Sheet Only)'}
                  </span>
                </div>
                {includeImages && selectedColorIds.length > 0 && (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">Image Layout:</span>
                    <span className="font-semibold text-teal-300 font-mono text-[11px] bg-teal-500/10 px-2 py-0.5 rounded border border-teal-500/20">
                      {imagesPerRow} Per Row
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-400">Branding:</span>
                  <span className={`font-semibold ${includeLogo ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {includeLogo ? 'With Arabia One Logo' : 'Without Logo (Unbranded)'}
                  </span>
                </div>
              </div>

              {/* Generate PDF Button */}
              <button
                onClick={handleGeneratePdf}
                disabled={generating || !currentVehicleId}
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white font-bold text-xs transition-all shadow-lg shadow-teal-900/30 flex items-center justify-center gap-2 active:scale-98 disabled:opacity-50"
              >
                {generating ? (
                  <>
                    <RefreshCw size={16} className="animate-spin text-white" />
                    <span>Compiling PDF Document...</span>
                  </>
                ) : (
                  <>
                    <FileText size={16} />
                    <span>Generate Customer PDF</span>
                  </>
                )}
              </button>

              {/* Last Generated Quick Actions */}
              {lastGenerated && (
                <div className="p-4 rounded-xl bg-teal-500/10 border border-teal-500/30 space-y-3 animate-in fade-in">
                  <div className="flex items-center gap-2 text-teal-300 font-bold text-xs">
                    <CheckCircle2 size={16} />
                    <span>PDF Ready for Download</span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-300 truncate" title={lastGenerated.filename}>
                    {lastGenerated.filename}
                  </p>
                  <div className="flex items-center gap-2">
                    <a
                      href={lastGenerated.downloadUrl}
                      download
                      className="flex-1 py-2 px-3 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shadow"
                    >
                      <Download size={13} />
                      <span>Download</span>
                    </a>
                    <button
                      onClick={() => setPreviewPdfUrl(lastGenerated.previewUrl)}
                      className="py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5"
                    >
                      <Eye size={13} />
                      <span>Preview</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Document Quality Note */}
            <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800/80 text-xs text-slate-400 space-y-2">
              <strong className="text-slate-200 block font-semibold">Print & Layout Standards</strong>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Generated strictly in A4 Portrait with standard margins, matching automotive dealer specifications. Top right company logo is embedded directly from assets.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Live PDF Preview Modal */}
      {previewPdfUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-5xl h-[92vh] sm:h-[90vh] bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="p-3 sm:p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
              <div className="flex items-center gap-2 min-w-0">
                <FileText size={16} className="text-teal-400 shrink-0" />
                <h4 className="text-xs sm:text-sm font-bold text-white truncate max-w-[180px] sm:max-w-none">
                  Automotive Spec Sheet Preview
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={previewPdfUrl.replace('/preview/', '/download/')}
                  download
                  className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold transition-colors flex items-center gap-1.5"
                >
                  <Download size={13} />
                  <span>Download</span>
                </a>
                <button
                  onClick={() => setPreviewPdfUrl(null)}
                  className="p-1.5 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition-colors"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-950">
              <iframe
                src={previewPdfUrl}
                title="Specification PDF Preview"
                className="w-full h-full border-none"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
