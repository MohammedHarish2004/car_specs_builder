import React, { useState, useRef } from 'react';
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertCircle,
  FileCheck,
  ChevronRight,
  RefreshCw,
  Sliders,
  Car,
  Layers,
  Calendar,
  Sparkles,
  ArrowUpRight,
  FileCode2,
  X,
  Download
} from 'lucide-react';
import { api } from '../api/client';

export default function ExcelImport({ onNavigate, showToast, onImportSuccess, isFullScreen = false }) {
  const [docNo] = useState(() => Math.floor(1000 + Math.random() * 9000));
  const [docDate] = useState(() => new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }));
  const [modelYear, setModelYear] = useState('2026');

  const [file, setFile] = useState(null);
  const [workbookData, setWorkbookData] = useState(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [loading, setLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [importSummary, setImportSummary] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);

  const fileInputRef = useRef(null);

  // Download Sample Excel Template via Blob API
  const handleDownloadTemplate = async (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (downloadingTemplate) return;

    try {
      setDownloadingTemplate(true);
      const blob = await api.downloadExcelTemplate();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', 'Moto_Spec_Car_Spec_Template.xlsx');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1500);

      if (showToast) {
        showToast({
          type: 'success',
          title: 'Template Downloaded',
          message: 'Moto_Spec_Car_Spec_Template.xlsx downloaded successfully.',
        });
      }
    } catch (err) {
      console.error('Failed to download template via API client, attempting fallback:', err);
      try {
        const token = localStorage.getItem('motospec_token') || localStorage.getItem('arabia_one_token');
        const downloadUrl = token
          ? `/api/excel/template?token=${encodeURIComponent(token)}`
          : '/api/excel/template';
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.setAttribute('download', 'Moto_Spec_Car_Spec_Template.xlsx');
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } catch (fallbackErr) {
        if (showToast) {
          showToast({
            type: 'error',
            title: 'Download Failed',
            message: err.message || 'Unable to download template spreadsheet.',
          });
        }
      }
    } finally {
      setDownloadingTemplate(false);
    }
  };

  // File selection & preview
  const handleFileChange = async (selectedFile) => {
    if (!selectedFile) return;
    try {
      setLoading(true);
      setFile(selectedFile);
      setImportSummary(null);

      const res = await api.previewExcel(selectedFile);
      if (res.success) {
        setWorkbookData(res.data);
        const defaultSheet = res.data.sheetNames[0];
        setSelectedSheet(defaultSheet);

        const currentSheet = res.data.sheets.find(s => s.name === defaultSheet);
        if (currentSheet?.matrixConfig?.defaultYear) {
          setModelYear(currentSheet.matrixConfig.defaultYear);
        }

        if (showToast) {
          showToast({
            type: 'success',
            title: 'Excel Workbook Loaded',
            message: `"${selectedFile.name}" inspected with ${res.data.sheetNames.length} worksheet(s).`,
          });
        }
      }
    } catch (err) {
      if (showToast) showToast({ type: 'error', title: 'Inspection Failed', message: err.message });
      setFile(null);
      setWorkbookData(null);
    } finally {
      setLoading(false);
    }
  };

  // Drag and drop handlers
  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      const isExcel = droppedFile.name.match(/\.(xlsx|xls)$/i);
      if (!isExcel) {
        if (showToast) {
          showToast({ type: 'error', title: 'Invalid File', message: 'Only .xlsx and .xls Excel files are supported.' });
        }
        return;
      }
      handleFileChange(droppedFile);
    }
  };

  // Process Technical Data Action
  const handleProcessTechnicalData = async () => {
    if (!file || !selectedSheet) {
      if (showToast) showToast({ type: 'warning', title: 'Action Needed', message: 'Please select an Excel file first.' });
      return;
    }

    try {
      setProcessing(true);
      const configPayload = {
        layoutType: 'matrix',
        matrixConfig: {
          defaultYear: modelYear || '2026',
        },
      };

      const res = await api.importExcel(file, selectedSheet, configPayload);
      if (res.success) {
        setImportSummary(res.data);
        if (onImportSuccess) onImportSuccess();
        if (showToast) {
          showToast({
            type: 'success',
            title: 'Technical Data Processed',
            message: `Successfully created/updated ${res.data.vehiclesAffected} vehicles with ${res.data.importedCount} specifications!`,
          });
        }
      }
    } catch (err) {
      if (showToast) showToast({ type: 'error', title: 'Processing Failed', message: err.message });
    } finally {
      setProcessing(false);
    }
  };

  const handleClearFile = () => {
    setFile(null);
    setWorkbookData(null);
    setSelectedSheet('');
    setImportSummary(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const currentSheetObj = workbookData?.sheets.find(s => s.name === selectedSheet);
  const previewRows = currentSheetObj?.previewRows || [];
  const variantColumns = currentSheetObj?.variantColumns || [];

  return (
    <div className="space-y-6 animate-in fade-in duration-200 w-full">
      {/* Hidden file input */}
      <input
        type="file"
        ref={fileInputRef}
        accept=".xlsx, .xls"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.[0]) handleFileChange(e.target.files[0]);
        }}
      />

      {/* Top Header Card */}
      <div className="glass-panel rounded-2xl p-6 shadow-xl border border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-800 gap-4">
          <div className="flex items-center gap-3">
            <span className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <FileSpreadsheet size={22} />
            </span>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Import Technical Data Sheet [ITDS]
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Upload multi-variant Toyota specification matrices. All model variants and option codes are extracted and committed automatically.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              disabled={downloadingTemplate}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30 hover:border-emerald-500 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer disabled:opacity-50"
              title="Download standard Excel matrix template with Option Code and Value columns"
            >
              {downloadingTemplate ? (
                <RefreshCw size={14} className="animate-spin text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Download size={14} className="text-emerald-600 dark:text-emerald-400" />
              )}
              <span>{downloadingTemplate ? 'Downloading...' : 'Download Sample Template (.xlsx)'}</span>
            </button>

            <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400 font-mono bg-slate-100 dark:bg-slate-950/60 px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800">
              <span>Doc <strong className="text-emerald-600 dark:text-emerald-400 font-bold">#{docNo}</strong></span>
              <span className="text-slate-400 dark:text-slate-700">•</span>
              <span>{docDate}</span>
            </div>
          </div>
        </div>

        {/* BIG UPLOAD DROPZONE when no file is selected */}
        {!file ? (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`mt-6 rounded-2xl border-2 border-dashed p-10 sm:p-14 text-center cursor-pointer transition-all duration-200 select-none relative group ${
              isDragging
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 shadow-2xl scale-[1.005]'
                : 'border-slate-300 dark:border-slate-700 hover:border-emerald-500 bg-slate-50/80 dark:bg-slate-950/40 hover:bg-emerald-50/40 dark:hover:bg-slate-950/70 shadow-sm'
            }`}
          >
            <div className="max-w-xl mx-auto space-y-4">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-tr from-emerald-500/20 to-teal-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-md group-hover:scale-105 transition-transform">
                {loading ? (
                  <RefreshCw size={36} className="animate-spin text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Upload size={36} className="text-emerald-600 dark:text-emerald-400 group-hover:-translate-y-1 transition-transform" />
                )}
              </div>

              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  {loading ? 'Inspecting Excel Spreadsheet...' : 'Drop your Technical Excel file here, or click to browse'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Supports multi-variant Toyota specification matrices (Option Code & Value columns, .xlsx and .xls formats up to 25 MB).
                </p>
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={loading}
                  className="px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs sm:text-sm transition-all shadow-md inline-flex items-center gap-2"
                >
                  <FileSpreadsheet size={16} />
                  <span>Choose Excel File from Computer</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  disabled={downloadingTemplate}
                  className="px-4 py-3 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-semibold text-xs border border-slate-300 dark:border-slate-700 hover:border-emerald-500 transition-all inline-flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                  title="Download standard Excel matrix template"
                >
                  {downloadingTemplate ? (
                    <RefreshCw size={15} className="animate-spin text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Download size={15} className="text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span>{downloadingTemplate ? 'Downloading...' : 'Download Sample Template'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-6 pt-4 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800/80">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 size={13} className="text-emerald-400" /> Auto-Detects Variants
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 size={13} className="text-emerald-400" /> Uppercase Standardized
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 size={13} className="text-emerald-400" /> Dictionary Auto-Match
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* ACTIVE FILE MANAGEMENT BAR when file is loaded */
          <div className="mt-6 space-y-4">
            <div className="p-5 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="p-3 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                  <FileCheck size={28} />
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h4 className="text-sm sm:text-base font-bold text-white truncate max-w-md" title={file.name}>
                      {file.name}
                    </h4>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 text-[11px] font-mono font-semibold border border-emerald-500/20">
                      {(file.size / 1024).toFixed(1)} KB
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                    <span>Worksheets: <strong className="text-white">{workbookData?.sheetNames?.length || 1}</strong></span>
                    <span>•</span>
                    {variantColumns.length > 0 && (
                      <span className="text-emerald-400 font-semibold">
                        {variantColumns.length} Vehicles Detected in active sheet
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 self-start lg:self-auto">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={processing}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <Upload size={14} className="text-emerald-400" />
                  <span>Change File</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearFile}
                  disabled={processing}
                  className="p-2 rounded-xl bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-800 hover:border-rose-500/30 transition-colors"
                  title="Remove selected file"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Ingestion Configuration Toolbar */}
            <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end text-xs">
              {/* Model Year Input */}
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Model Year *
                </label>
                <input
                  type="text"
                  value={modelYear}
                  onChange={(e) => setModelYear(e.target.value)}
                  placeholder="e.g. 2026"
                  className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl px-3 py-2 text-white font-mono font-bold focus:outline-none transition-colors"
                />
              </div>

              {/* Sheet Selector */}
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Select Worksheet to Ingest *
                </label>
                <select
                  value={selectedSheet}
                  onChange={(e) => setSelectedSheet(e.target.value)}
                  disabled={!workbookData}
                  className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl px-3 py-2 text-emerald-400 font-mono font-bold focus:outline-none transition-colors"
                >
                  {workbookData?.sheetNames?.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </div>

              {/* Big Process Button */}
              <div className="sm:col-span-4">
                <button
                  type="button"
                  onClick={handleProcessTechnicalData}
                  disabled={processing || loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 !text-white font-bold text-xs transition-all shadow-lg shadow-emerald-900/30 flex items-center justify-center gap-2 active:scale-98 disabled:opacity-50"
                  style={{ color: '#ffffff' }}
                >
                  {processing ? (
                    <>
                      <RefreshCw size={15} className="animate-spin text-white" style={{ color: '#ffffff' }} />
                      <span style={{ color: '#ffffff' }}>Processing Matrix Data...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={16} style={{ color: '#ffffff' }} />
                      <span style={{ color: '#ffffff' }}>Process Technical Data</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Success Notification Banner */}
      {importSummary && (
        <div className="glass-panel rounded-2xl p-6 border-emerald-500/40 bg-emerald-500/10 shadow-xl shadow-emerald-950/30 animate-in slide-in-from-top-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <CheckCircle2 size={26} />
              </div>
              <div>
                <h4 className="text-base font-bold text-white">
                  Technical Data Ingestion Completed Successfully!
                </h4>
                <p className="text-xs text-slate-300 mt-1">
                  Created and updated <strong className="text-emerald-400 font-bold">{importSummary.vehiclesAffected} vehicle variants</strong> with{' '}
                  <strong className="text-emerald-400 font-bold">{importSummary.importedCount} specifications</strong>.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                onClick={() => onNavigate('vehicles')}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-md shadow-emerald-900/40 flex items-center gap-1.5"
              >
                <Sliders size={14} />
                <span>Open Model Specification Master [MSM]</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Expanded Data Grid Preview */}
      {previewRows.length > 0 && (
        <div className="glass-panel rounded-2xl p-6 shadow-xl border border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Layers size={17} className="text-emerald-400" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                Worksheet Grid: <span className="text-emerald-400 font-mono">{selectedSheet}</span> ({previewRows.length} sample rows shown)
              </h3>
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              {variantColumns.length} Vehicle Columns Detected ({variantColumns.map(v => v.colHeader).join(', ')})
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/80 max-h-[600px] overflow-y-auto shadow-inner">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-900/95 text-slate-300 text-[11px] uppercase tracking-wider sticky top-0 z-10 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-3 w-14 text-center">Sr#</th>
                  <th className="py-3 px-4 text-emerald-400 w-72">Option Code</th>
                  {variantColumns.map((col, idx) => (
                    <th key={idx} className="py-3 px-4 text-slate-200 min-w-[220px]">
                      <div className="font-bold text-white">{col.colHeader}</div>
                      <div className="flex flex-wrap items-center gap-2 mt-1 font-mono">
                        {col.katashiki && (
                          <span className="text-[10px] text-teal-400 font-normal">Katashiki: {col.katashiki}</span>
                        )}
                        {col.sfx && (
                          <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded font-bold">
                            SFX: {col.sfx}
                          </span>
                        )}
                        {col.sfxName && (
                          <span className="text-[10px] text-slate-400">({col.sfxName})</span>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300 text-[11px]">
                {previewRows.map((row, rIdx) => {
                  const isHeaderRow = rIdx < 3 || row.Option_Code === 'MODEL YEAR';
                  return (
                    <tr
                      key={rIdx}
                      className={
                        isHeaderRow
                          ? 'bg-slate-900/70 font-semibold'
                          : 'hover:bg-slate-800/40 transition-colors'
                      }
                    >
                      <td className="py-2.5 px-3 text-center text-slate-500">{row._rowNum}</td>
                      <td className={`py-2.5 px-4 ${isHeaderRow ? 'text-amber-300 font-bold' : 'text-emerald-400 font-medium'}`}>
                        {row.Option_Code}
                      </td>
                      {variantColumns.map((col, cIdx) => (
                        <td
                          key={cIdx}
                          className={`py-2.5 px-4 ${isHeaderRow ? 'text-white font-bold' : 'text-slate-300'}`}
                        >
                          {row[col.colHeader] || '—'}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
