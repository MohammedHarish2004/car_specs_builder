import React, { useState, useEffect } from 'react';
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
  Sparkles
} from 'lucide-react';
import { api } from '../api/client';

export default function VehicleModels({ onSelectVehicle, showToast, isFullScreen = false }) {
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [filters, setFilters] = useState({ years: [], models: [] });

  // Edit Modal State
  const [editingVehicle, setEditingVehicle] = useState(null);
  const [editForm, setEditForm] = useState({
    material_code: '',
    model_code: '',
    model_year: '',
    katashiki: '',
    sfx_code: '',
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
        modelCode: selectedModel,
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
  }, [search, selectedYear, selectedModel]);

  // Handle local typing in table row for Car Name & Description
  const handleRowChange = (id, field, value) => {
    setVehicles((prev) =>
      prev.map((v) => (v.id === id ? { ...v, [field]: value, isDirty: true } : v))
    );
  };

  // Save Car Name & Description for a specific row
  const handleSaveCarDetails = async (v) => {
    try {
      setSavingRows((prev) => ({ ...prev, [v.id]: true }));
      const res = await api.updateCarDetails(v.id, {
        car_name: v.car_name || '',
        car_description: v.car_description || '',
      });
      if (res.success) {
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

        if (showToast) {
          showToast({
            type: 'success',
            title: 'Car Details Saved',
            message: `Updated "${v.car_name || v.katashiki}" for PDF specification sheets.`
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
      material_code: v.material_code,
      model_code: v.model_code,
      model_year: v.model_year,
      katashiki: v.katashiki || '',
      sfx_code: v.sfx_code || '',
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

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Header & Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 glass-panel rounded-2xl p-5 shadow-xl border border-slate-800">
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

        {/* Search & Filter Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[240px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Katashiki, Car Name, SFX..."
              className="w-full bg-slate-900 border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
            />
          </div>

          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
          >
            <option value="">All Model Years</option>
            {filters.years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <button
            onClick={fetchVehicles}
            className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl border border-slate-700 transition-colors"
            title="Refresh Table"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin text-emerald-400' : ''} />
          </button>
        </div>
      </div>

      {/* Vehicles Table */}
      <div className="glass-panel rounded-2xl overflow-hidden shadow-2xl border border-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 border-b border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-3.5 px-4 min-w-[140px]">Model No (Katashiki)</th>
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
                <th className="py-3.5 px-3 text-center min-w-[80px]">SFX</th>
                <th className="py-3.5 px-3 min-w-[120px]">Specs & Options</th>
                <th className="py-3.5 px-3 min-w-[110px]">Paints</th>
                <th className="py-3.5 px-4 text-right min-w-[130px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan="8" className="py-12 text-center text-slate-400">
                    <div className="inline-flex items-center gap-2">
                      <RefreshCw size={16} className="animate-spin text-emerald-400" />
                      Loading vehicle models...
                    </div>
                  </td>
                </tr>
              ) : vehicles.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-12 text-center text-slate-400">
                    No vehicle records found matching your filters.
                  </td>
                </tr>
              ) : (
                vehicles.map((v) => {
                  const isSaving = savingRows[v.id];
                  return (
                    <tr key={v.id} className="hover:bg-slate-800/30 transition-colors group">
                      {/* Model No (Katashiki) */}
                      <td className="py-3 px-4 font-mono">
                        <div className="font-bold text-white text-xs">
                          {v.katashiki || '-'}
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
                            rows={1}
                            value={v.car_description || ''}
                            onChange={(e) => handleRowChange(v.id, 'car_description', e.target.value)}
                            onBlur={() => v.isDirty && handleSaveCarDetails(v)}
                            placeholder="e.g. Premium dual-cab 4x4 pickup engineered for extreme reliability and executive luxury..."
                            className="w-full bg-slate-950/90 border border-slate-700 focus:border-amber-500 rounded-lg px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none transition-colors resize-none overflow-hidden shadow-inner"
                          />
                        </div>
                      </td>

                      {/* Year */}
                      <td className="py-3 px-3 text-center font-mono text-slate-300 font-semibold text-xs">
                        {v.model_year}
                      </td>

                      {/* SFX */}
                      <td className="py-3 px-3 text-center font-mono">
                        <span className="px-2 py-0.5 rounded-md bg-slate-800 text-amber-300 font-bold border border-slate-700 text-[11px]">
                          {v.sfx_code || 'N/A'}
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
      {editingVehicle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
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
                    Car Marketing Name (Printed on PDF Title)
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
                    Car Marketing Description (Printed on PDF Summary)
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

              {/* Technical Codes */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Material Code *</label>
                  <input
                    type="text"
                    required
                    value={editForm.material_code}
                    onChange={(e) => setEditForm({ ...editForm, material_code: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-emerald-500 focus:outline-none"
                  />
                </div>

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
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Katashiki (Model)</label>
                  <input
                    type="text"
                    value={editForm.katashiki}
                    onChange={(e) => setEditForm({ ...editForm, katashiki: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">SFX Code</label>
                  <input
                    type="text"
                    value={editForm.sfx_code}
                    onChange={(e) => setEditForm({ ...editForm, sfx_code: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-emerald-500 focus:outline-none"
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
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-2 shadow-md shadow-emerald-900/30"
                >
                  {saveLoading ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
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
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-900/30"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
