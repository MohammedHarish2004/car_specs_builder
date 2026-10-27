import React, { useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';
import Toast from './components/Toast';

// Pages
import Dashboard from './pages/Dashboard';
import ExcelImport from './pages/ExcelImport';
import VehicleModels from './pages/VehicleModels';
import ModelSpecMaster from './pages/ModelSpecMaster';
import SpecDictionary from './pages/SpecDictionary';
import VehicleColorImages from './pages/VehicleColorImages';
import PdfGenerator from './pages/PdfGenerator';
import ImportHistory from './pages/ImportHistory';
import SettingsPage from './pages/Settings';

import { api } from './api/client';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [stats, setStats] = useState(null);
  const [recentImports, setRecentImports] = useState([]);
  const [recentPdfs, setRecentPdfs] = useState([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toasts, setToasts] = useState([]);

  const [isFullScreen, setIsFullScreen] = useState(false);

  // Toast helper
  const showToast = ({ type = 'info', title = '', message = '' }) => {
    const id = Date.now() + Math.random().toString(36).substring(2, 5);
    setToasts((prev) => [...prev, { id, type, title, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  const dismissToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Fetch dashboard stats
  const fetchDashboardData = async () => {
    try {
      setIsRefreshing(true);
      const res = await api.getStats();
      if (res.success) {
        setStats(res.stats);
        setRecentImports(res.recentImports);
        setRecentPdfs(res.recentPdfs);
      }
    } catch (err) {
      console.error('Failed to load stats:', err);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const handleSelectVehicle = (vehicle, targetTab) => {
    setSelectedVehicle(vehicle);
    setActiveTab(targetTab);
  };

  const getPageTitle = () => {
    switch (activeTab) {
      case 'dashboard': return 'Dashboard Overview';
      case 'excel-import': return 'Excel Import Module';
      case 'vehicles': return 'Vehicle Models & Metadata';
      case 'spec-master': return 'Model Specification Master';
      case 'dictionary': return 'Specification Dictionary Engine';
      case 'color-images': return 'Vehicle Colour Image Manager';
      case 'pdf-generator': return 'Customer Specification PDF Generator';
      case 'import-history': return 'Excel Import Audit History';
      case 'settings': return 'System Settings & Backups';
      default: return 'Arabia One Car Spec Builder';
    }
  };

  return (
    <div className="flex h-screen bg-slate-950 text-slate-100 overflow-hidden font-sans">
      {/* Sidebar - hidden when full screen */}
      {!isFullScreen && (
        <Sidebar
          activeTab={activeTab}
          onTabChange={(tab) => setActiveTab(tab)}
          stats={stats}
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Navbar - hidden when full screen */}
        {!isFullScreen && (
          <Navbar
            activeTitle={getPageTitle()}
            onRefresh={fetchDashboardData}
            isRefreshing={isRefreshing}
            onQuickAction={(tab) => setActiveTab(tab)}
          />
        )}

        {/* Page Container */}
        <main className={`flex-1 overflow-y-auto bg-slate-900/40 ${isFullScreen ? 'p-3' : 'p-6'}`}>
          <div className={isFullScreen ? 'w-full' : 'max-w-7xl mx-auto'}>
            {activeTab === 'dashboard' && (
              <Dashboard
                stats={stats}
                recentImports={recentImports}
                recentPdfs={recentPdfs}
                onNavigate={(tab) => setActiveTab(tab)}
                onRefresh={fetchDashboardData}
              />
            )}

            {activeTab === 'excel-import' && (
              <ExcelImport
                onNavigate={(tab) => setActiveTab(tab)}
                showToast={showToast}
                onImportSuccess={fetchDashboardData}
              />
            )}

            {activeTab === 'vehicles' && (
              <VehicleModels
                onSelectVehicle={handleSelectVehicle}
                showToast={showToast}
              />
            )}

            {activeTab === 'spec-master' && (
              <ModelSpecMaster
                selectedVehicle={selectedVehicle}
                onNavigate={(tab) => setActiveTab(tab)}
                showToast={showToast}
                isFullScreen={isFullScreen}
                onToggleFullScreen={() => setIsFullScreen(prev => !prev)}
              />
            )}

            {activeTab === 'dictionary' && (
              <SpecDictionary
                showToast={showToast}
                isFullScreen={isFullScreen}
                onToggleFullScreen={() => setIsFullScreen(prev => !prev)}
              />
            )}

            {activeTab === 'color-images' && (
              <VehicleColorImages selectedVehicle={selectedVehicle} />
            )}

            {activeTab === 'pdf-generator' && (
              <PdfGenerator />
            )}

            {activeTab === 'import-history' && (
              <ImportHistory
                showToast={showToast}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsPage
                showToast={showToast}
                onRefreshAll={fetchDashboardData}
              />
            )}
          </div>
        </main>
      </div>

      {/* Global Toast Container */}
      <Toast toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
