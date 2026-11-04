import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';
import Toast from './components/Toast';
import ErrorBoundary from './components/ErrorBoundary';
import ChangePasswordModal from './components/ChangePasswordModal';
import { useAuth } from './context/AuthContext';

// Pages
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import ExcelImport from './pages/ExcelImport';
import VehicleModels from './pages/VehicleModels';
import ModelSpecMaster from './pages/ModelSpecMaster';
import SpecDictionary from './pages/SpecDictionary';
import VehicleColorImages from './pages/VehicleColorImages';
import PdfGenerator from './pages/PdfGenerator';
import UserManagement from './pages/UserManagement';
import SettingsPage from './pages/Settings';
import AutoBackupModal from './components/AutoBackupModal';
import motoSpecLogo from './assets/moto_spec_white.png';

import { api } from './api/client';
import { subscribeToEntity } from './api/socket';

export default function App() {
  const { isAuthenticated, loading, isAdmin, canEdit } = useAuth();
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
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [showAutoBackupModal, setShowAutoBackupModal] = useState(false);

  // Dark / White Theme State with LocalStorage Persistence
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('motospec_one_theme') || 'dark';
  });

  useEffect(() => {
    localStorage.setItem('motospec_one_theme', theme);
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
    if (!isAuthenticated) return;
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
    if (isAuthenticated) {
      fetchDashboardData();
    }
  }, [isAuthenticated]);

  // Real-time WebSocket synchronization across all LAN and desktop clients
  useEffect(() => {
    if (!isAuthenticated) return;

    const unsubscribe = subscribeToEntity('*', (payload) => {
      // Refresh dashboard counters & recent items in real-time
      fetchDashboardData();

      // Dispatch global window event so active pages update in real-time
      window.dispatchEvent(new CustomEvent('app:entity_change', { detail: payload }));
    });

    return () => {
      unsubscribe();
    };
  }, [isAuthenticated]);

  const handleTabChange = (tab) => {
    const proceed = () => navigate(tab === 'dashboard' ? '/dashboard' : `/${tab}`);
    if (window.__checkUnsavedChanges && !window.__checkUnsavedChanges(proceed)) {
      return;
    }
    proceed();
  };

  const handleSelectVehicle = (vehicle, targetTab) => {
    const proceed = () => {
      setSelectedVehicle(vehicle);
      navigate(`/${targetTab}`);
    };
    if (window.__checkUnsavedChanges && !window.__checkUnsavedChanges(proceed)) {
      return;
    }
    proceed();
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
      case 'users': return 'User Management & Access Control';
      case 'settings': return 'System Settings & Backups';
      default: return 'Moto Spec Car Spec Builder';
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

  // Loading screen while verifying initial session
  if (loading) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-slate-950 text-white font-sans selection:bg-blue-600 selection:text-white z-50">
        <div className="flex flex-col items-center justify-center animate-in fade-in zoom-in-95 duration-300">
          <img
            src={motoSpecLogo}
            alt="MotoSpec"
            className="h-20 sm:h-24 w-auto max-w-[280px] sm:max-w-[340px] object-contain drop-shadow-[0_0_35px_rgba(37,99,235,0.45)] animate-pulse"
          />
          <div className="flex items-center gap-2.5 mt-8">
            <div className="w-2 h-2 rounded-full bg-blue-500 animate-ping"></div>
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
              Loading MotoSpec...
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Not authenticated: render Login page
  if (!isAuthenticated) {
    return (
      <>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
        <Toast toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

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
          onOpenChangePassword={() => setShowChangePasswordModal(true)}
          onOpenAutoBackup={() => setShowAutoBackupModal(true)}
        />

        {/* Page Container with React Router */}
        <main className={`flex-1 overflow-y-auto bg-slate-900/40 ${isFullScreen ? 'p-2 sm:p-3' : 'p-3 sm:p-5 md:p-6 lg:p-7'}`}>
          <div className="w-full">
            <ErrorBoundary>
              <Routes>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="/login" element={<Navigate to="/dashboard" replace />} />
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
                    canEdit ? (
                      <ExcelImport
                        onNavigate={handleTabChange}
                        showToast={showToast}
                        onImportSuccess={fetchDashboardData}
                        isFullScreen={isFullScreen}
                      />
                    ) : (
                      <Navigate to="/vehicles" replace />
                    )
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
                    canEdit ? (
                      <VehicleColorImages
                        selectedVehicle={selectedVehicle}
                        showToast={showToast}
                        onNavigate={handleTabChange}
                        onSelectVehicle={handleSelectVehicle}
                        isFullScreen={isFullScreen}
                      />
                    ) : (
                      <Navigate to="/vehicles" replace />
                    )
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
                  path="/users"
                  element={
                    isAdmin ? (
                      <UserManagement
                        showToast={showToast}
                      />
                    ) : (
                      <Navigate to="/dashboard" replace />
                    )
                  }
                />
                <Route
                  path="/settings"
                  element={
                    canEdit ? (
                      <SettingsPage
                        showToast={showToast}
                        onRefreshAll={fetchDashboardData}
                        isFullScreen={isFullScreen}
                        onOpenAutoBackup={() => setShowAutoBackupModal(true)}
                      />
                    ) : (
                      <Navigate to="/dashboard" replace />
                    )
                  }
                />
                {/* Fallback route */}
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </ErrorBoundary>
          </div>
        </main>
      </div>

      {/* Change Password Modal */}
      <ChangePasswordModal
        isOpen={showChangePasswordModal}
        onClose={() => setShowChangePasswordModal(false)}
        showToast={showToast}
      />

      {/* Auto Backup & Daily Sync Tracking Modal */}
      <AutoBackupModal
        isOpen={showAutoBackupModal}
        onClose={() => setShowAutoBackupModal(false)}
        showToast={showToast}
      />

      {/* Global Toast Container */}
      <Toast toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
