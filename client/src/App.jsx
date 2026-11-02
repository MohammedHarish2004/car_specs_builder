import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';
import Toast from './components/Toast';
import ErrorBoundary from './components/ErrorBoundary';

// Pages
import Dashboard from './pages/Dashboard';
import ExcelImport from './pages/ExcelImport';
import VehicleModels from './pages/VehicleModels';
import ModelSpecMaster from './pages/ModelSpecMaster';
import SpecDictionary from './pages/SpecDictionary';
import VehicleColorImages from './pages/VehicleColorImages';
import PdfGenerator from './pages/PdfGenerator';
import SettingsPage from './pages/Settings';

import { api } from './api/client';

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();

  // Extract activeTab from pathname e.g. "/vehicles" -> "vehicles"
  const currentPath = location.pathname.replace(/^\/+/, '').split('/')[0] || 'dashboard';
  const activeTab = currentPath === '' ? 'dashboard' : currentPath;

  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [stats, setStats] = useState(null);
  const [recentImports, setRecentImports] = useState([]);
  const [recentPdfs, setRecentPdfs] = useState([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toasts, setToasts] = useState([]);

  const [isFullScreen, setIsFullScreen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Dark / White Theme State with LocalStorage Persistence
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('arabia_one_theme') || 'dark';
  });

  useEffect(() => {
    localStorage.setItem('arabia_one_theme', theme);
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
      root.setAttribute('data-theme', 'light');
    } else {
      root.classList.remove('light');
      root.classList.add('dark');
      root.setAttribute('data-theme', 'dark');
    }
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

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

  const handleTabChange = (tab) => {
    navigate(tab === 'dashboard' ? '/dashboard' : `/${tab}`);
  };

  const handleSelectVehicle = (vehicle, targetTab) => {
    setSelectedVehicle(vehicle);
    navigate(`/${targetTab}`);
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
      case 'settings': return 'System Settings & Backups';
      default: return 'Arabia One Car Spec Builder';
    }
  };

  // Global ESC key listener to exit full screen
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isFullScreen) {
        setIsFullScreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullScreen]);

  return (
    <div className="flex h-screen bg-slate-950 text-slate-100 overflow-hidden font-sans">
      {/* Sidebar - desktop persistent (unless fullScreen), mobile slide-over drawer */}
      {!isFullScreen && (
        <Sidebar
          activeTab={activeTab}
          onTabChange={(tab) => {
            handleTabChange(tab);
            setMobileMenuOpen(false);
          }}
          stats={stats}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Navbar */}
        <Navbar
          activeTitle={getPageTitle()}
          onRefresh={fetchDashboardData}
          isRefreshing={isRefreshing}
          onQuickAction={(tab) => {
            handleTabChange(tab);
            setMobileMenuOpen(false);
          }}
          isFullScreen={isFullScreen}
          onToggleFullScreen={() => setIsFullScreen((prev) => !prev)}
          onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
          theme={theme}
          onToggleTheme={handleToggleTheme}
        />

        {/* Page Container with React Router */}
        <main className={`flex-1 overflow-y-auto bg-slate-900/40 ${isFullScreen ? 'p-2 sm:p-3' : 'p-3 sm:p-5 md:p-6 lg:p-7'}`}>
          <div className="w-full">
            <ErrorBoundary>
              <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route
                path="/dashboard"
                element={
                  <Dashboard
                    stats={stats}
                    recentImports={recentImports}
                    recentPdfs={recentPdfs}
                    onNavigate={handleTabChange}
                    onRefresh={fetchDashboardData}
                    isFullScreen={isFullScreen}
                  />
                }
              />
              <Route
                path="/excel-import"
                element={
                  <ExcelImport
                    onNavigate={handleTabChange}
                    showToast={showToast}
                    onImportSuccess={fetchDashboardData}
                    isFullScreen={isFullScreen}
                  />
                }
              />
              <Route
                path="/vehicles"
                element={
                  <VehicleModels
                    onSelectVehicle={handleSelectVehicle}
                    showToast={showToast}
                    isFullScreen={isFullScreen}
                  />
                }
              />
              <Route
                path="/spec-master"
                element={
                  <ModelSpecMaster
                    selectedVehicle={selectedVehicle}
                    onNavigate={handleTabChange}
                    showToast={showToast}
                    isFullScreen={isFullScreen}
                  />
                }
              />
              <Route
                path="/dictionary"
                element={
                  <SpecDictionary
                    showToast={showToast}
                    isFullScreen={isFullScreen}
                  />
                }
              />
              <Route
                path="/color-images"
                element={
                  <VehicleColorImages
                    selectedVehicle={selectedVehicle}
                    showToast={showToast}
                    onNavigate={handleTabChange}
                    isFullScreen={isFullScreen}
                  />
                }
              />
              <Route
                path="/pdf-generator"
                element={
                  <PdfGenerator
                    selectedVehicle={selectedVehicle}
                    showToast={showToast}
                    onNavigate={handleTabChange}
                    isFullScreen={isFullScreen}
                  />
                }
              />
              <Route
                path="/settings"
                element={
                  <SettingsPage
                    showToast={showToast}
                    onRefreshAll={fetchDashboardData}
                    isFullScreen={isFullScreen}
                  />
                }
              />
              {/* Fallback route */}
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </ErrorBoundary>
          </div>
        </main>
      </div>

      {/* Global Toast Container */}
      <Toast toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
