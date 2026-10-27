import React, { useState, useRef } from 'react';
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertCircle,
  FileCheck,
  ChevronRight,
  Download,
  RefreshCw,
  Sliders,
  Car,
  Layers,
  Calendar,
  FileCode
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

  const fileInputRef = useRef(null);

  // File selection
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
            title: 'Excel Loaded',
            message: `Workbook "${selectedFile.name}" loaded with ${res.data.sheetNames.length} sheet(s).`,
          });
        }
      }
    } catch (err) {
      if (showToast) showToast({ type: 'error', title: 'Inspection Failed', message: err.message });
      setFile(null);
    } finally {
      setLoading(false);
    }
  };

  // Try demo sample file
  const handleLoadSample = async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/excel/sample');
      const blob = await response.blob();
      const sampleFile = new File([blob], 'Copy of C-IMV3 26YM PSL-300725.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      handleFileChange(sampleFile);
    } catch (err) {
      if (showToast) showToast({ type: 'error', title: 'Sample Load Failed', message: err.message });
      setLoading(false);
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

  const currentSheetObj = workbookData?.sheets.find(s => s.name === selectedSheet);
  const previewRows = currentSheetObj?.previewRows || [];
  const variantColumns = currentSheetObj?.variantColumns || [];

  return (
    <div className="space-y-5 max-w-7xl mx-auto animate-in fade-in duration-200">
      {/* Top Header Card: Import Technical Data Sheet [ITDS] (Matching Screenshot 1046) */}
      <div className="glass-panel rounded-2xl p-5 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-800 gap-3">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <FileSpreadsheet size={18} className="text-emerald-400" />
              Import Technical Data Sheet [ITDS]
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Upload multi-vehicle specification matrix. All vehicles and options are extracted and committed automatically.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="text-xs text-slate-400 font-mono">Doc #{docNo}</span>
            <span className="text-slate-600">•</span>
            <span className="text-xs text-slate-400 font-mono">{docDate}</span>
          </div>
        </div>

        {/* Toolbar Controls matching enterprise form */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end text-xs">
          {/* Document No */}
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-400 mb-1">Document No</label>
            <input
              type="text"
              readOnly
              value={docNo}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-emerald-400 font-mono font-bold"
            />
          </div>

          {/* Model Year */}
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Model Year *</label>
            <input
              type="text"
              value={modelYear}
              onChange={(e) => setModelYear(e.target.value)}
              placeholder="e.g. 2026"
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono font-bold focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {/* Import File Button */}
          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Excel Source</label>
            <input
              type="file"
              ref={fileInputRef}
              accept=".xlsx, .xls"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) handleFileChange(e.target.files[0]);
              }}
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={loading || processing}
                className="flex-1 py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Upload size={13} className="text-emerald-400" />
                <span>{file ? 'Change File' : 'Import Excel Data...'}</span>
              </button>
              <button
                type="button"
                onClick={handleLoadSample}
                title="Load 5-Vehicle Toyota Hilux Matrix"
                className="py-1.5 px-2.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 font-medium"
              >
                Sample
              </button>
            </div>
          </div>

          {/* File Name display */}
          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold text-slate-400 mb-1">Excel File Name</label>
            <input
              type="text"
              readOnly
              value={file ? file.name : 'No file selected'}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-300 truncate font-mono text-[11px]"
            />
          </div>

          {/* Sheet Selector */}
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-400 mb-1">Sheet Name</label>
            <select
              value={selectedSheet}
              onChange={(e) => setSelectedSheet(e.target.value)}
              disabled={!workbookData}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-emerald-400 font-mono font-bold focus:border-emerald-500 focus:outline-none"
            >
              {workbookData ? (
                workbookData.sheetNames.map(name => (
                  <option key={name} value={name}>{name}</option>
                ))
              ) : (
                <option value="">(None)</option>
              )}
            </select>
          </div>
        </div>

        {/* Process Button & Status Bar */}
        <div className="mt-4 pt-4 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-400 flex items-center gap-2">
            {variantColumns.length > 0 && (
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 font-medium border border-emerald-500/20">
                <CheckCircle2 size={13} />
                Detected {variantColumns.length} Vehicles in Sheet ({variantColumns.map(v => v.sfx || v.colHeader).join(', ')})
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleProcessTechnicalData}
            disabled={!file || processing || loading}
            className="px-6 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold transition-all shadow-md shadow-emerald-900/30 flex items-center justify-center gap-2 disabled:opacity-50 active:scale-95"
          >
            {processing ? (
              <>
                <RefreshCw size={14} className="animate-spin" />
                <span>Processing Vehicles & Options...</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={15} />
                <span>Process Technical Data</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Success Notification Banner */}
      {importSummary && (
        <div className="glass-panel rounded-2xl p-5 border-emerald-500/30 bg-emerald-500/5 animate-in slide-in-from-top-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                <CheckCircle2 size={22} />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white">
                  Technical Data Ingest Completed!
                </h4>
                <p className="text-xs text-slate-300 mt-0.5">
                  Created/updated <strong className="text-emerald-400 font-bold">{importSummary.vehiclesAffected} vehicle variants</strong> with{' '}
                  <strong className="text-emerald-400 font-bold">{importSummary.importedCount} specifications</strong>.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => onNavigate('spec-master')}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-md shadow-emerald-900/30 flex items-center gap-1.5"
              >
                <Sliders size={14} />
                Open Model Specification Master [MSM]
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Data Grid Preview (Matching Screenshot 1046 Grid) */}
      {previewRows.length > 0 ? (
        <div className="glass-panel rounded-2xl p-5 shadow-xl">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Layers size={16} className="text-emerald-400" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                Worksheet Grid: {selectedSheet} ({previewRows.length} sample rows shown)
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              Columns B..N map to individual vehicles
            </span>
          </div>

          <div className="overflow-x-auto mt-3 rounded-xl border border-slate-800 bg-slate-950/70 max-h-[500px] overflow-y-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-900/90 text-slate-400 text-[11px] uppercase tracking-wider sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3 w-12 text-center">Sr#</th>
                  <th className="py-2.5 px-4 text-emerald-400 w-64">Option Code</th>
                  {variantColumns.map((col, idx) => (
                    <th key={idx} className="py-2.5 px-4 text-slate-200 min-w-[200px]">
                      {col.colHeader}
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
                          ? 'bg-slate-900/60 font-semibold'
                          : 'hover:bg-slate-800/30'
                      }
                    >
                      <td className="py-2 px-3 text-center text-slate-400">{row._rowNum}</td>
                      <td className={`py-2 px-4 ${isHeaderRow ? 'text-amber-300 font-bold' : 'text-emerald-400 font-medium'}`}>
                        {row.Option_Code}
                      </td>
                      {variantColumns.map((col, cIdx) => (
                        <td
                          key={cIdx}
                          className={`py-2 px-4 ${isHeaderRow ? 'text-white font-bold' : 'text-slate-300'}`}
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
      ) : (
        <div className="glass-panel rounded-2xl p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto">
            <FileSpreadsheet size={28} />
          </div>
          <h3 className="text-base font-bold text-white">No Excel Workbook Loaded</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Click <strong>Import Excel Data...</strong> to choose your vehicle technical spreadsheet, or click <strong>Sample</strong> to try the Toyota Hilux IMV3 specification matrix.
          </p>
        </div>
      )}
    </div>
  );
}
