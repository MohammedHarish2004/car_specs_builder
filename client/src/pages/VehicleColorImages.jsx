import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Palette,
  Upload,
  Plus,
  Trash2,
  Edit2,
  ArrowLeft,
  ArrowRight,
  GripVertical,
  CheckCircle2,
  AlertCircle,
  X,
  Image as ImageIcon,
  Layers,
  Sparkles,
  FileText,
  RotateCcw,
  Check,
  ChevronDown,
  Car,
  Eye,
  Info
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import SearchableSelect from '../components/SearchableSelect';

export default function VehicleColorImages({ selectedVehicle, showToast, onNavigate, onSelectVehicle, isFullScreen = false }) {
  const { canEdit, canDelete } = useAuth();
  const [vehicles, setVehicles] = useState([]);
  const [currentVehicleId, setCurrentVehicleId] = useState(selectedVehicle ? selectedVehicle.id : null);
  const [currentVehicle, setCurrentVehicle] = useState(selectedVehicle || null);
  const [colors, setColors] = useState([]);
  const [selectedColorId, setSelectedColorId] = useState(null);
  const [loading, setLoading] = useState(false);

  // Navigate to PDF Generator with current vehicle pre-selected
  const handleGoToPdf = () => {
    if (onSelectVehicle && currentVehicle) {
      onSelectVehicle(currentVehicle, 'pdf-generator');
    } else if (onNavigate) {
      onNavigate('pdf-generator');
    }
  };
  const [reordering, setReordering] = useState(false);

  // Add Color Modal State
  const [showAddColorModal, setShowAddColorModal] = useState(false);
  const [newColorName, setNewColorName] = useState('');
  const [creatingColor, setCreatingColor] = useState(false);

  // Rename Color Modal State
  const [editingColor, setEditingColor] = useState(null);
  const [editColorName, setEditColorName] = useState('');
  const [renamingColor, setRenamingColor] = useState(false);

  // Inline Direct Multi-Image Upload State
  const [directUploadFiles, setDirectUploadFiles] = useState([]);
  const [directUploadPreviews, setDirectUploadPreviews] = useState([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  // Drag and Drop Image Reordering State
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);

  // 1. Load all available vehicle models
  const loadVehicles = async () => {
    try {
      const res = await api.getColorVehicles();
      if (res.success && res.vehicles.length > 0) {
        setVehicles(res.vehicles);
        if (!currentVehicleId) {
          setCurrentVehicleId(res.vehicles[0].id);
          setCurrentVehicle(res.vehicles[0]);
        }
      }
    } catch (err) {
      console.error('Failed to load vehicles:', err);
    }
  };

  // 2. Load colors and their images for current vehicle
  const loadVehicleColors = async (vehicleId, preferredColorId = null) => {
    if (!vehicleId) return;
    try {
      setLoading(true);
      const res = await api.getVehicleColors(vehicleId);
      if (res.success) {
        setCurrentVehicle(res.vehicle);
        const fetchedColors = res.colors || [];
        setColors(fetchedColors);

        // Keep or select active color
        if (preferredColorId && fetchedColors.some((c) => c.id === preferredColorId)) {
          setSelectedColorId(preferredColorId);
        } else if (fetchedColors.length > 0) {
          setSelectedColorId((prev) => (fetchedColors.some((c) => c.id === prev) ? prev : fetchedColors[0].id));
        } else {
          setSelectedColorId(null);
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Load Failed',
          message: err.message || 'Could not load vehicle colors'
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVehicles();
  }, []);

  // Real-time synchronization via WebSocket
  useEffect(() => {
    const handler = (e) => {
      if (['colors', 'vehicles'].includes(e.detail?.entity)) {
        if (currentVehicleId) {
          loadVehicleColors(currentVehicleId);
        }
        loadVehicles();
      }
    };
    window.addEventListener('app:entity_change', handler);
    return () => window.removeEventListener('app:entity_change', handler);
  }, [currentVehicleId]);

  useEffect(() => {
    if (selectedVehicle) {
      setCurrentVehicleId(selectedVehicle.id);
      setCurrentVehicle(selectedVehicle);
    }
  }, [selectedVehicle]);

  useEffect(() => {
    if (currentVehicleId) {
      loadVehicleColors(currentVehicleId);
      setDirectUploadFiles([]);
      setDirectUploadPreviews([]);
    }
  }, [currentVehicleId]);

  // Current active color object
  const activeColor = colors.find((c) => c.id === selectedColorId) || (colors.length > 0 ? colors[0] : null);

  // Switch vehicle
  const handleSelectVehicle = (vehicleId) => {
    const v = vehicles.find((item) => item.id === Number(vehicleId));
    setCurrentVehicleId(Number(vehicleId));
    setCurrentVehicle(v || null);
    setSelectedColorId(null);
  };

  // Create new color via modal
  const handleCreateColor = async (e) => {
    if (e) e.preventDefault();
    if (!newColorName.trim()) {
      if (showToast) showToast({ type: 'warning', title: 'Name Required', message: 'Please enter a colour name.' });
      return;
    }

    try {
      setCreatingColor(true);
      const res = await api.createVehicleColor({
        vehicle_model_id: currentVehicleId,
        color_name: newColorName.trim()
      });
      if (res.success) {
        setShowAddColorModal(false);
        setNewColorName('');
        // Reload and auto-select this new color
        await loadVehicleColors(currentVehicleId, res.color.id);
        await loadVehicles(); // refresh counts
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Colour Created & Selected',
            message: `Created "${res.color.color_name}". You can now upload images below.`
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Creation Failed',
          message: err.message
        });
      }
    } finally {
      setCreatingColor(false);
    }
  };


  // Rename color
  const handleRenameColor = async (e) => {
    e.preventDefault();
    if (!editingColor || !editColorName.trim()) return;

    try {
      setRenamingColor(true);
      const res = await api.renameVehicleColor(editingColor.id, { color_name: editColorName.trim() });
      if (res.success) {
        setEditingColor(null);
        setEditColorName('');
        loadVehicleColors(currentVehicleId, editingColor.id);
        if (showToast) {
          showToast({ type: 'success', title: 'Colour Renamed', message: res.message });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Rename Failed', message: err.message });
      }
    } finally {
      setRenamingColor(false);
    }
  };

  // Delete color
  const handleDeleteColor = async (colorId, colorName) => {
    if (!window.confirm(`Delete colour "${colorName}" and all of its images from this vehicle?`)) return;

    try {
      const res = await api.deleteVehicleColor(colorId);
      if (res.success) {
        loadVehicleColors(currentVehicleId);
        loadVehicles();
        if (showToast) {
          showToast({ type: 'success', title: 'Colour Deleted', message: res.message });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Delete Failed', message: err.message });
      }
    }
  };

  // Direct File Selection
  const handleFilesSelected = (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    setDirectUploadFiles((prev) => [...prev, ...files]);

    files.forEach((file) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        setDirectUploadPreviews((prev) => [...prev, { name: file.name, url: reader.result, size: file.size }]);
      };
      reader.readAsDataURL(file);
    });

    // Reset input value so re-selecting same file works
    if (e.target) e.target.value = '';
  };

  const handleRemovePendingUpload = (index) => {
    setDirectUploadFiles((prev) => prev.filter((_, idx) => idx !== index));
    setDirectUploadPreviews((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Submit Uploaded Images for Active Color
  const handleUploadImagesSubmit = async () => {
    if (!activeColor) {
      if (showToast) showToast({ type: 'warning', title: 'Select Colour', message: 'Please select or create a colour first.' });
      return;
    }
    if (directUploadFiles.length === 0) {
      if (showToast) showToast({ type: 'warning', title: 'Select Images', message: 'Please choose at least one image file.' });
      return;
    }

    try {
      setUploading(true);
      const formData = new FormData();
      formData.append('vehicle_color_id', activeColor.id);
      directUploadFiles.forEach((file) => {
        formData.append('images', file);
      });

      const res = await api.uploadColorImages(formData);
      if (res.success) {
        setDirectUploadFiles([]);
        setDirectUploadPreviews([]);
        loadVehicleColors(currentVehicleId, activeColor.id);
        loadVehicles();
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Images Saved',
            message: res.message
          });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({
          type: 'error',
          title: 'Upload Failed',
          message: err.message
        });
      }
    } finally {
      setUploading(false);
    }
  };

  // Delete single image
  const handleDeleteImage = async (imageId) => {
    if (!window.confirm('Delete this image? The file will be removed from disk.')) return;

    try {
      const res = await api.deleteColorImage(imageId);
      if (res.success) {
        loadVehicleColors(currentVehicleId, activeColor?.id);
        loadVehicles();
        if (showToast) {
          showToast({ type: 'success', title: 'Image Deleted', message: res.message });
        }
      }
    } catch (err) {
      if (showToast) {
        showToast({ type: 'error', title: 'Delete Failed', message: err.message });
      }
    }
  };

  // Move image position
  const handleMoveImage = async (index, direction) => {
    if (!activeColor || !activeColor.images) return;
    const currentImages = activeColor.images;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= currentImages.length) return;

    const newImages = [...currentImages];
    const [moved] = newImages.splice(index, 1);
    newImages.splice(targetIndex, 0, moved);

    // Optimistic UI update
    setColors((prev) => prev.map((c) => (c.id === activeColor.id ? { ...c, images: newImages } : c)));

    // Save order to SQLite
    try {
      setReordering(true);
      const orders = newImages.map((img, idx) => ({ id: img.id, display_order: idx }));
      await api.reorderColorImages(activeColor.id, orders);
    } catch (err) {
      if (showToast) showToast({ type: 'error', title: 'Reorder Failed', message: err.message });
      loadVehicleColors(currentVehicleId, activeColor.id);
    } finally {
      setReordering(false);
    }
  };

  // Drag-and-drop drop handler
  const handleDrop = async (sourceIndex, targetIndex) => {
    setDraggedIndex(null);
    setDragOverIndex(null);

    if (
      sourceIndex === null ||
      targetIndex === null ||
      sourceIndex === targetIndex ||
      !activeColor ||
      !activeColor.images
    ) {
      return;
    }

    const currentImages = [...activeColor.images];
    const [moved] = currentImages.splice(sourceIndex, 1);
    currentImages.splice(targetIndex, 0, moved);

    // Optimistic UI update
    setColors((prev) =>
      prev.map((c) => (c.id === activeColor.id ? { ...c, images: currentImages } : c))
    );

    // Persist new ordering to database
    try {
      setReordering(true);
      const orders = currentImages.map((img, idx) => ({ id: img.id, display_order: idx }));
      await api.reorderColorImages(activeColor.id, orders);
      if (showToast) {
        showToast({
          type: 'success',
          title: 'Order Updated',
          message: `Moved "${moved.file_name}" to position #${targetIndex + 1}`,
        });
      }
    } catch (err) {
      if (showToast) showToast({ type: 'error', title: 'Reorder Failed', message: err.message });
      loadVehicleColors(currentVehicleId, activeColor.id);
    } finally {
      setReordering(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 pb-12 w-full">
      {/* Top Banner Header */}
      <div className="glass-panel rounded-2xl p-6 shadow-2xl border border-slate-800 bg-gradient-to-r from-slate-900/90 via-slate-900/60 to-slate-950/90">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-4 border-b border-slate-800 gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Palette size={20} />
              </div>
              <h1 className="text-lg font-extrabold text-white tracking-tight">
                Vehicle Colour & Multi-Image Gallery Manager
              </h1>
            </div>
            <p className="text-xs text-slate-400 max-w-3xl leading-relaxed">
              Select already created vehicle model &bull; Create colour variants (e.g.{' '}
              <strong className="text-amber-400">Blue with Grey</strong>,{' '}
              <strong className="text-amber-400">Grey with Black</strong>) &bull; Select created colour from dropdown
              &bull; Upload multiple renders per colour &bull; Saved to vehicle model ready for PDF generation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(onNavigate || onSelectVehicle) && (
              <button
                onClick={handleGoToPdf}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 hover:border-emerald-500/50 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm"
                title="Open this model in PDF Generator"
              >
                <FileText size={14} className="text-emerald-400" />
                <span>PDF Generator</span>
              </button>
            )}
          </div>
        </div>

        {/* STEP 1: Select Vehicle Model */}
        <div className="mt-5 pt-1">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center text-[11px] font-bold">
              1
            </span>
            <label className="text-xs font-bold text-slate-200 uppercase tracking-wide">
              Select Vehicle Model:
            </label>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1">
              <SearchableSelect
                options={vehicles.map((v) => {
                  const sfxTag = v.sfx
                    ? ` [SFX: ${v.sfx}${v.material_no ? ` - ${v.material_no}` : ''}]`
                    : (v.material_no ? ` [MAT: ${v.material_no}]` : '');
                  const colorCount = v.colors_count ?? v.color_count ?? 0;
                  const colorText = `${colorCount} ${colorCount === 1 ? 'Color' : 'Colors'}`;
                  const carNameText = v.car_name ? ` — ${v.car_name}` : '';
                  return {
                    value: v.id,
                    label: `${v.katashiki}${sfxTag}${carNameText} | ${colorText}`,
                    katashiki: v.katashiki,
                    sfxTag,
                    carName: v.car_name,
                    colorCount,
                    colorText,
                  };
                })}
                formatOptionLabel={(opt) => (
                  <div className="flex items-center justify-between w-full gap-2 py-0.5">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{opt.katashiki}</span>
                      {opt.sfxTag && (
                        <span className="text-amber-600 dark:text-amber-400 font-mono text-[11px] font-semibold">{opt.sfxTag}</span>
                      )}
                      {opt.carName && (
                        <span className="text-slate-600 dark:text-slate-300 text-xs truncate">— {opt.carName}</span>
                      )}
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono shrink-0 ${
                      opt.colorCount > 0
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                    }`}>
                      {opt.colorText}
                    </span>
                  </div>
                )}
                value={currentVehicleId || ''}
                onChange={(val) => handleSelectVehicle(val)}
                placeholder="-- Select Vehicle Model --"
                isMono={true}
              />
            </div>

            {currentVehicle && (
              <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
                {currentVehicle.car_name && (
                  <span className="px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold text-[11px] flex items-center gap-1.5">
                    <FileText size={13} />
                    <span>{currentVehicle.car_name}</span>
                  </span>
                )}
                <span className="px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 font-bold font-mono text-[11px] flex items-center gap-1">
                  <Car size={13} />
                  <span>Model: {currentVehicle.katashiki}</span>
                </span>
                {currentVehicle.sfx && (
                  <span className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold font-mono text-[11px]">
                    SFX: {currentVehicle.sfx}{currentVehicle.material_no ? ` - ${currentVehicle.material_no}` : ''}
                  </span>
                )}
                <span className="px-2.5 py-1.5 rounded-xl bg-slate-800 text-slate-300 border border-slate-700 font-mono text-[11px]">
                  Year: <strong className="text-white">{currentVehicle.model_year}</strong>
                </span>
                <span className="px-2.5 py-1.5 rounded-xl bg-amber-500/10 text-amber-300 border border-amber-500/20 font-bold text-[11px]">
                  {colors.length} Colours Created
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {currentVehicle ? (
        <div className="space-y-6">
          {/* STEP 2: Colour Selection & Creation Card */}
          <div className="glass-panel rounded-2xl p-6 shadow-xl border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center text-[11px] font-bold">
                  2
                </span>
                <h2 className="text-sm font-bold text-white uppercase tracking-wide flex items-center gap-2">
                  <Palette size={16} className="text-amber-400" />
                  Select or Create Colour Variant
                </h2>
              </div>

              {activeColor && (
                <div className="flex items-center gap-2">
                  {canEdit && (
                    <button
                      onClick={() => {
                        setEditingColor(activeColor);
                        setEditColorName(activeColor.color_name);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-semibold flex items-center gap-1 transition-colors"
                      title="Rename this colour"
                    >
                      <Edit2 size={12} className="text-slate-400" />
                      <span>Rename</span>
                    </button>
                  )}

                  {canDelete && (
                    <button
                      onClick={() => handleDeleteColor(activeColor.id, activeColor.color_name)}
                      className="px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 text-xs font-semibold flex items-center gap-1 transition-colors"
                      title="Delete colour and all images"
                    >
                      <Trash2 size={12} />
                      <span>Delete Colour</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Colour Dropdown and Big Create Button */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="relative flex-1">
                <select
                  value={activeColor?.id || ''}
                  onChange={(e) => {
                    if (e.target.value === '__create_new__') {
                      setNewColorName('');
                      setShowAddColorModal(true);
                    } else if (e.target.value) {
                      setSelectedColorId(Number(e.target.value));
                    }
                  }}
                  className="w-full bg-slate-950 border-2 border-slate-700 focus:border-amber-500 rounded-xl px-4 py-2.5 text-xs text-white font-semibold focus:outline-none transition-colors"
                >
                  {colors.length === 0 ? (
                    <option value="">-- No Colours Created Yet for this Vehicle --</option>
                  ) : (
                    colors.map((c) => (
                      <option key={c.id} value={c.id}>
                        🎨 {c.color_name} ({c.images_count} image{c.images_count === 1 ? '' : 's'})
                      </option>
                    ))
                  )}
                  {canEdit && (
                    <option value="__create_new__" className="text-amber-400 font-bold bg-slate-900">
                      + Add New Colour Name...
                    </option>
                  )}
                </select>
              </div>

              {canEdit && (
                <button
                  onClick={() => {
                    setNewColorName('');
                    setShowAddColorModal(true);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 !text-white text-xs font-bold transition-all shadow-md shadow-amber-900/30 flex items-center justify-center gap-2 shrink-0 active:scale-95"
                  style={{ color: '#ffffff' }}
                >
                  <Plus size={15} style={{ color: '#ffffff' }} />
                  <span style={{ color: '#ffffff' }}>Add Colour Creation</span>
                </button>
              )}
            </div>

            {/* All Created Colours Pills for Quick Navigation */}
            {colors.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
                <span className="text-[10px] text-slate-500 uppercase font-bold mr-1">
                  Created Colours ({colors.length}):
                </span>
                {colors.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setSelectedColorId(c.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                      activeColor?.id === c.id
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50 shadow-sm'
                        : 'bg-slate-900/80 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    <span>{c.color_name}</span>
                    <span className="px-1.5 py-0.2 rounded-full bg-slate-800 text-[10px] text-slate-300 font-mono">
                      {c.images_count}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* STEP 3: Multi-Image Upload & Gallery for Active Colour */}
          {activeColor ? (
            <div className="glass-panel rounded-2xl p-6 shadow-xl border border-slate-800 space-y-5">
              {/* Active Colour Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-800 gap-3">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center text-[11px] font-bold">
                    3
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <span>Images for Colour:</span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
                        {activeColor.color_name}
                      </span>
                      <span className="text-xs text-slate-400 font-normal">
                        ({activeColor.images?.length || 0} uploaded)
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Position #1 image is strictly the primary hero render used in the Customer Specification PDF.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {canEdit && (
                    <>
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-all shadow-md shadow-amber-900/30 flex items-center gap-1.5"
                      >
                        <Upload size={13} />
                        <span>Choose Images to Upload</span>
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={handleFilesSelected}
                        className="hidden"
                      />
                    </>
                  )}
                </div>
              </div>

              {/* Direct Drag & Drop / Pending Upload Area */}
              {canEdit && (
                <div className="space-y-3">
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-700 hover:border-amber-500/60 rounded-2xl p-6 text-center cursor-pointer transition-all bg-slate-950/40 hover:bg-slate-950/70 group"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto mb-2 group-hover:scale-110 transition-transform">
                      <ImageIcon size={22} />
                    </div>
                    <p className="text-xs font-bold text-slate-200">
                      Click here or Drag & Drop multiple angle photos for{' '}
                      <strong className="text-amber-400">"{activeColor.color_name}"</strong>
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Upload multiple images (e.g. Front 3/4, Side Profile, Rear 3/4). Supported: PNG, JPEG, WebP.
                    </p>
                  </div>

                {/* Staged Images Ready for Upload */}
                {directUploadPreviews.length > 0 && (
                  <div className="p-4 rounded-xl dark:bg-slate-950/80 border border-amber-500/30 space-y-3 animate-in fade-in">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 size={16} className="text-amber-400" />
                        <span className="text-xs font-bold text-white">
                          {directUploadPreviews.length} Image(s) Selected & Ready to Upload:
                        </span>
                      </div>
                      <button
                        onClick={() => {
                          setDirectUploadFiles([]);
                          setDirectUploadPreviews([]);
                        }}
                        className="text-[11px] text-slate-400 hover:text-red-400 transition-colors"
                      >
                        Clear All
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                      {directUploadPreviews.map((prev, idx) => (
                        <div
                          key={idx}
                          className="relative aspect-[16/10] rounded-xl bg-slate-900 border border-slate-700 overflow-hidden group shadow-md"
                        >
                          <img src={prev.url} alt="" className="w-full h-full object-contain p-1" />
                          <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center p-1">
                            <span className="text-[10px] text-slate-200 truncate font-mono">{prev.name}</span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemovePendingUpload(idx);
                            }}
                            className="absolute top-1 right-1 p-1 rounded-md bg-slate-950/90 text-red-400 hover:text-white transition-colors"
                            title="Remove"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setDirectUploadFiles([]);
                          setDirectUploadPreviews([]);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleUploadImagesSubmit}
                        disabled={uploading}
                        className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold transition-all shadow-md shadow-emerald-900/30 flex items-center gap-2 disabled:opacity-50"
                      >
                        <Upload size={14} className={uploading ? 'animate-spin' : ''} />
                        <span>
                          {uploading
                            ? 'Saving Images...'
                            : `Upload & Save ${directUploadFiles.length} Image(s) to ${activeColor.color_name}`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Uploaded Gallery Grid */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wide flex items-center gap-2">
                      <span>Uploaded Image Gallery ({activeColor.images?.length || 0})</span>
                      <span className="text-[11px] text-blue-400/90 font-normal normal-case">
                        • Drag & drop cards to reorder
                      </span>
                    </h4>
                    {reordering && (
                      <span className="text-xs text-amber-400 animate-pulse font-semibold">
                        Saving priority order to database...
                      </span>
                    )}
                  </div>
                </div>

                {loading ? (
                  <div className="py-12 text-center text-slate-400 space-y-2">
                    <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className="text-xs">Loading images...</p>
                  </div>
                ) : !activeColor.images || activeColor.images.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 border border-slate-800/80 rounded-2xl bg-slate-950/20 space-y-2">
                    <p className="text-xs font-semibold text-slate-300">
                      No images uploaded yet for "{activeColor.color_name}".
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Use the upload box above to add vehicle photos.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {activeColor.images.map((img, idx) => {
                      const isDragging = draggedIndex === idx;
                      const isDragOver = dragOverIndex === idx && draggedIndex !== idx;

                      return (
                        <div
                          key={img.id}
                          draggable
                          onDragStart={(e) => {
                            setDraggedIndex(idx);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', String(idx));
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverIndex !== idx) setDragOverIndex(idx);
                          }}
                          onDragLeave={() => {
                            if (dragOverIndex === idx) setDragOverIndex(null);
                          }}
                          onDragEnd={() => {
                            setDraggedIndex(null);
                            setDragOverIndex(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            handleDrop(draggedIndex, idx);
                          }}
                          className={`glass-panel rounded-2xl border overflow-hidden flex flex-col group transition-all duration-200 shadow-lg ${
                            canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
                          } select-none ${
                            isDragging
                              ? 'opacity-40 scale-95 border-amber-500/60 shadow-amber-500/10'
                              : isDragOver
                              ? 'ring-2 ring-amber-400 border-amber-400 bg-amber-500/15 scale-[1.03] shadow-amber-500/20'
                              : 'border-slate-800 hover:border-slate-700 bg-slate-950/40 hover:shadow-xl'
                          }`}
                        >
                          {/* Header: Drag Grip, Priority Badge & Delete */}
                          <div className="p-2.5 flex items-center justify-between border-b border-slate-800/80 dark:bg-slate-950/60">
                            <div className="flex items-center gap-1.5">
                              {canEdit && (
                                <span
                                  className="text-slate-500 group-hover:text-amber-400 transition-colors"
                                  title="Drag to reorder"
                                >
                                  <GripVertical size={14} />
                                </span>
                              )}
                              <span
                                className={`px-2 py-0.5 rounded-lg text-xs font-mono font-bold border ${
                                  idx === 0
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-sm'
                                    : 'bg-slate-800 text-slate-300 border-slate-700'
                                }`}
                              >
                                #{idx + 1} {idx === 0 ? '★ Primary (PDF Hero)' : 'Render'}
                              </span>
                            </div>

                            {canDelete && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteImage(img.id);
                                }}
                                title="Delete Image"
                                className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-red-500/10 transition-colors"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>

                        {/* Image Preview Container */}
                        <div className="relative aspect-[16/10] bg-slate-950 flex items-center justify-center p-3 overflow-hidden">
                          <img
                            src={img.image_path}
                            alt={img.caption || activeColor.color_name}
                            className="max-h-full max-w-full object-contain drop-shadow-md group-hover:scale-105 transition-transform duration-300"
                            onError={(e) => {
                              e.target.onerror = null;
                              e.target.src =
                                'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60" viewBox="0 0 100 60"><rect width="100" height="60" fill="%231e293b"/><text x="50" y="35" font-family="sans-serif" font-size="10" fill="%2394a3b8" text-anchor="middle">Image Missing</text></svg>';
                            }}
                          />
                        </div>

                        {/* Footer: Filename & Order Arrows */}
                        <div className="p-2.5 bg-slate-900/60 border-t border-slate-800/80 flex items-center justify-between gap-2 mt-auto">
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-semibold text-slate-200 truncate" title={img.file_name}>
                              {img.file_name}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {img.file_size ? `${Math.round(img.file_size / 1024)} KB` : ''}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              disabled={idx === 0}
                              onClick={() => handleMoveImage(idx, -1)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed border border-slate-700 transition-colors"
                              title="Move Earlier (Higher Priority)"
                            >
                              <ArrowLeft size={13} />
                            </button>
                            <button
                              disabled={idx === activeColor.images.length - 1}
                              onClick={() => handleMoveImage(idx, 1)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed border border-slate-700 transition-colors"
                              title="Move Later (Lower Priority)"
                            >
                              <ArrowRight size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="glass-panel bg-white dark:bg-slate-900 rounded-2xl p-12 text-center space-y-4 border border-slate-200 dark:border-slate-800">
              <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <Palette size={26} />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">No Colour Variants Created Yet</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                Create colour options (such as <strong className="text-amber-700 dark:text-amber-400">Blue with Grey</strong> or{' '}
                <strong className="text-amber-700 dark:text-amber-400">Grey with Black</strong>) to start uploading vehicle images.
              </p>
              <button
                onClick={() => {
                  setNewColorName('');
                  setShowAddColorModal(true);
                }}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 !text-white text-xs font-bold transition-all shadow-lg inline-flex items-center gap-2"
                style={{ color: '#ffffff' }}
              >
                <Plus size={15} style={{ color: '#ffffff' }} />
                <span style={{ color: '#ffffff' }}>+ Add First Colour Variant</span>
              </button>
            </div>
          )}

          {/* Bottom PDF Generation Callout */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-950 to-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                <Info size={16} />
              </div>
              <p className="text-xs text-slate-300">
                All colours and images are automatically saved to{' '}
                <strong className="text-amber-400 font-mono">
                  {currentVehicle.katashiki} ({currentVehicle.model_year})
                </strong>
                . When you are ready, proceed to PDF Generator.
              </p>
            </div>

            {(onNavigate || onSelectVehicle) && (
              <button
                onClick={handleGoToPdf}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white border border-slate-700 hover:border-emerald-500 text-xs font-bold flex items-center gap-2 transition-all shrink-0"
              >
                <FileText size={14} />
                <span>Proceed to PDF Generator →</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="glass-panel rounded-2xl p-12 text-center text-slate-400 border border-slate-800">
          <p>Please select a vehicle model from Step 1 above.</p>
        </div>
      )}

      {/* 1. Add New Colour Modal */}
      {showAddColorModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel max-w-md w-full rounded-2xl p-6 shadow-2xl border border-slate-700 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Palette size={16} className="text-amber-400" />
                Add New Colour for {currentVehicle?.katashiki}
              </h3>
              <button
                onClick={() => setShowAddColorModal(false)}
                className="text-slate-400 hover:text-white transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateColor} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase mb-1">
                  Colour Name *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newColorName}
                  onChange={(e) => setNewColorName(e.target.value)}
                  placeholder="e.g. Blue with Grey, Grey with Black"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none font-semibold placeholder:text-slate-600"
                />
              </div>


              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddColorModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingColor}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white text-xs font-bold transition-all shadow-md shadow-amber-900/30 flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Plus size={14} className={creatingColor ? 'animate-spin' : ''} />
                  <span>{creatingColor ? 'Creating...' : 'Create Colour'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* 2. Rename Colour Modal */}
      {editingColor && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel max-w-sm w-full rounded-2xl p-5 shadow-2xl border border-slate-700 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                <Edit2 size={14} className="text-amber-400" />
                Rename Colour
              </h3>
              <button
                onClick={() => setEditingColor(null)}
                className="text-slate-400 hover:text-white transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleRenameColor} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase mb-1">
                  Colour Name
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={editColorName}
                  onChange={(e) => setEditColorName(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none font-semibold"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingColor(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={renamingColor}
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-all shadow-md"
                >
                  {renamingColor ? 'Saving...' : 'Update Name'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
