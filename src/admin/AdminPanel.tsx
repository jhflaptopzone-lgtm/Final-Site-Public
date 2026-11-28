import React, { useState, useEffect } from 'react';
import { useAdminAuth } from './authContext';
import { useAdminStore } from './adminStore';
import { AdminLoginPage } from './components/AdminLoginPage';
import { AdminLayout, AdminModule } from './components/AdminLayout';
import { DashboardView } from './components/DashboardView';
import { ProductsView } from './components/ProductsView';
import { OrdersView } from './components/OrdersView';
import { InventoryView } from './components/InventoryView';
import { CustomersView } from './components/CustomersView';
import { FinanceView } from './components/FinanceView';
import { UsersAndRbacView } from './components/UsersAndRbacView';
import { SettingsView } from './components/SettingsView';
import { AuditLogsView } from './components/AuditLogsView';
import { SetupGuideModal } from './components/SetupGuideModal';
import { FirebaseConfigModal } from './components/FirebaseConfigModal';
import { EmiManagementView } from './components/EmiManagementView';
import { CustomerDueReportView } from './components/CustomerDueReportView';
import { SupplierManagementView } from './components/SupplierManagementView';
import { BackupRestoreView } from './components/BackupRestoreView';
import { ReportsView } from './components/ReportsView';
import { ZonesAndSoftwareManagerView } from './components/ZonesAndSoftwareManagerView';
import { ReconditionManagementView } from './components/ReconditionManagementView';
import { SecurityAndDownloadIntelligenceView } from './components/SecurityAndDownloadIntelligenceView';
import { CustomerReviewsAndCommentsView } from './components/CustomerReviewsAndCommentsView';
import { DataCenterView } from './components/DataCenterView';
import { ServiceZoneView } from './components/service/ServiceZoneView';
import { SecurityCommandCenterView } from './components/SecurityCommandCenterView';
import { ServiceRequestsView } from './components/ServiceRequestsView';
import { LatitudeInventoryView } from './components/LatitudeInventoryView';
import { ProductImageManagerView } from './components/ProductImageManagerView';
import { QuotationsView } from './components/quotation/QuotationsView';
import { ErpApp, ErpTabId } from '../erp/ErpApp';
import { AdminErrorBoundary } from './components/AdminErrorBoundary';
import { safeWriteSession } from '../utils/safeStorage';

const SESSION_ADMIN_MODULE_KEY = 'jhf_admin_current_module';

const VALID_ADMIN_MODULES = new Set<string>([
  'dashboard', 'recondition', 'products', 'quotations', 'image_manager', 'latitude_inventory',
  'add_product', 'trash_products', 'orders', 'customers', 'sales', 'reviews', 'comments',
  'emi', 'due_report', 'suppliers', 'inventory', 'stock_in', 'stock_out', 'reports', 'backup',
  'hosting_panel', 'testing_zone', 'os_zone', 'software_zone', 'media_cards', 'zones_downloads',
  'security_downloads', 'finance', 'finance_revenue', 'finance_expenses', 'analytics',
  'security_center', 'security_ip', 'security_risk', 'data_center', 'users', 'settings', 'logs',
  'service_dashboard', 'service_new', 'service_active', 'service_estimates', 'service_engineers',
  'service_parts', 'service_warranty', 'service_invoices', 'service_reports', 'service_requests',
  'erp_dashboard', 'erp_inventory', 'erp_sales', 'erp_sales_history', 'erp_emi', 'erp_due_report',
  'erp_suppliers', 'erp_supplier_ledger', 'erp_supplier_payment', 'erp_supplier_report',
  'erp_reports', 'erp_staff', 'erp_settings',
]);

function resolveInitialAdminModule(): AdminModule {
  if (typeof window === 'undefined') return 'dashboard';
  const match = window.location.pathname.match(/^\/admin\/([^/]+)/);
  if (match && match[1]) {
    const candidate = decodeURIComponent(match[1]);
    if (VALID_ADMIN_MODULES.has(candidate)) {
      return candidate as AdminModule;
    }
  }
  try {
    const saved = window.sessionStorage.getItem(SESSION_ADMIN_MODULE_KEY);
    if (saved && VALID_ADMIN_MODULES.has(saved)) {
      return saved as AdminModule;
    }
  } catch {
    // ignore
  }
  return 'dashboard';
}

interface AdminPanelProps {
  onSwitchToWebsite: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ onSwitchToWebsite }) => {
  const { currentUser, isInitialized } = useAdminAuth();
  const { createFullSystemBackup } = useAdminStore();

  const [currentModule, setCurrentModule] = useState<AdminModule>(resolveInitialAdminModule);
  const [moduleNavTick, setModuleNavTick] = useState(0);
  const [moduleResetCounter, setModuleResetCounter] = useState(0);
  const [setupGuideOpen, setSetupGuideOpen] = useState(false);
  const [firebaseConfigOpen, setFirebaseConfigOpen] = useState(false);

  const handleSelectModule = (module: AdminModule) => {
    const next = VALID_ADMIN_MODULES.has(module) ? module : 'dashboard';
    setCurrentModule(next);
    setModuleNavTick((t) => t + 1);
    safeWriteSession(SESSION_ADMIN_MODULE_KEY, next);
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      const targetUrl = `/admin/${encodeURIComponent(next)}`;
      if (window.location.pathname !== targetUrl) {
        window.history.replaceState({ view: 'admin', module: next }, '', targetUrl);
      }
    }
  };

  useEffect(() => {
    safeWriteSession(SESSION_ADMIN_MODULE_KEY, currentModule);
    if (typeof window !== 'undefined') {
      const targetUrl = `/admin/${encodeURIComponent(currentModule)}`;
      if (window.location.pathname === '/admin' || window.location.pathname === '/admin/') {
        window.history.replaceState({ view: 'admin', module: currentModule }, '', targetUrl);
      }
    }
  }, [currentModule]);

  // Deferred Auto Session-Entry Backup (non-blocking & quota-safe)
  useEffect(() => {
    if (!currentUser) return;
    const sessionKey = `jhf_session_bkp_${currentUser.uid || currentUser.email}_${new Date().toISOString().slice(0, 10)}`;
    try {
      if (sessionStorage.getItem(sessionKey)) return;
    } catch {
      return;
    }
    const timer = setTimeout(() => {
      try {
        sessionStorage.setItem(sessionKey, 'recorded');
        createFullSystemBackup(
          'session_entry',
          `Admin Portal Session Started by ${currentUser.name}`,
          `Admin Session Login: ${currentUser.name}`
        );
      } catch (err) {
        console.warn('Deferred session backup skipped cleanly:', err);
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [currentUser]);

  if (!isInitialized) {
    return (
      <div className="min-h-screen bg-slate-950/65 backdrop-blur-sm flex items-center justify-center text-slate-300">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
          <div className="text-xs font-semibold">Initializing JHF Enterprise Admin Portal...</div>
        </div>
      </div>
    );
  }

  // Not logged in -> Show Enterprise Login Page
  if (!currentUser) {
    return (
      <>
        <AdminLoginPage
          onOpenSetupGuide={() => setSetupGuideOpen(true)}
          onOpenFirebaseConfig={() => setFirebaseConfigOpen(true)}
          onBackToWebsite={onSwitchToWebsite}
        />
        <SetupGuideModal
          isOpen={setupGuideOpen}
          onClose={() => setSetupGuideOpen(false)}
          onOpenConfig={() => setFirebaseConfigOpen(true)}
        />
        <FirebaseConfigModal
          isOpen={firebaseConfigOpen}
          onClose={() => setFirebaseConfigOpen(false)}
        />
      </>
    );
  }

  // Logged in -> Render Main Admin Dashboard
  const renderModuleContent = () => {
    switch (currentModule) {
      case 'dashboard':
      case 'analytics':
        return <DashboardView onNavigate={setCurrentModule} />;
      case 'recondition':
        return <ReconditionManagementView />;
      case 'products':
      case 'add_product':
        return (
          <ProductsView
            initialTrashMode={false}
            navigationTick={moduleNavTick}
            onOpenLatitudeImport={() => handleSelectModule('latitude_inventory')}
            onOpenImageManager={() => handleSelectModule('image_manager')}
          />
        );
      case 'image_manager':
        return <ProductImageManagerView />;
      case 'latitude_inventory':
        return <LatitudeInventoryView />;
      case 'trash_products':
        return <ProductsView initialTrashMode={true} navigationTick={moduleNavTick} />;
      case 'orders':
      case 'sales':
        return <OrdersView />;
      case 'quotations':
        return <QuotationsView />;
      case 'emi':
        return <EmiManagementView />;
      case 'due_report':
        return <CustomerDueReportView />;
      case 'suppliers':
        return <SupplierManagementView />;
      case 'reports':
        return <ReportsView />;
      case 'hosting_panel':
      case 'backup':
        return <BackupRestoreView />;
      case 'testing_zone':
        return <ZonesAndSoftwareManagerView initialZone="testing" />;
      case 'os_zone':
        return <ZonesAndSoftwareManagerView initialZone="os" />;
      case 'software_zone':
        return <ZonesAndSoftwareManagerView initialZone="software" />;
      case 'media_cards':
        return <ZonesAndSoftwareManagerView initialZone="cards" />;
      case 'zones_downloads':
        return <ZonesAndSoftwareManagerView initialZone="software" />;
      case 'customers':
        return <CustomersView />;
      case 'inventory':
        return <InventoryView initialAction="none" navigationTick={moduleNavTick} />;
      case 'stock_in':
        return <InventoryView initialAction="stock_in" navigationTick={moduleNavTick} />;
      case 'stock_out':
        return <InventoryView initialAction="stock_out" navigationTick={moduleNavTick} />;
      case 'security_downloads':
        return <SecurityAndDownloadIntelligenceView />;
      case 'comments':
      case 'reviews':
        return <CustomerReviewsAndCommentsView />;
      case 'finance':
      case 'finance_revenue':
      case 'finance_expenses':
        return <FinanceView />;
      case 'users':
        return <UsersAndRbacView />;
      case 'settings':
        return <SettingsView />;
      case 'logs':
        return <AuditLogsView />;
      case 'data_center':
        return <DataCenterView />;
      case 'security_center':
        return <SecurityCommandCenterView initialSubTab="center" navigationTick={moduleNavTick} />;
      case 'security_ip':
        return <SecurityCommandCenterView initialSubTab="ip" navigationTick={moduleNavTick} />;
      case 'security_risk':
        return <SecurityCommandCenterView initialSubTab="risk" navigationTick={moduleNavTick} />;
      case 'service_requests':
        return <ServiceRequestsView />;
      case 'service_dashboard':
        return (
          <ServiceZoneView
            initialTab="dashboard"
            navigationTick={moduleNavTick}
            onTabChange={(tab) => setCurrentModule(`service_${tab}` as AdminModule)}
          />
        );
      case 'service_new':
        return (
          <ServiceZoneView
            initialTab="new"
            navigationTick={moduleNavTick}
            onTabChange={(tab) => setCurrentModule(`service_${tab}` as AdminModule)}
          />
        );
      case 'service_active':
        return (
          <ServiceZoneView
            initialTab="active"
            navigationTick={moduleNavTick}
            onTabChange={(tab) => setCurrentModule(`service_${tab}` as AdminModule)}
          />
        );
      case 'service_estimates':
        return (
          <ServiceZoneView
            initialTab="estimates"
            navigationTick={moduleNavTick}
            onTabChange={(tab) => setCurrentModule(`service_${tab}` as AdminModule)}
          />
        );
      case 'service_engineers':
        return (
          <ServiceZoneView
            initialTab="engineers"
            navigationTick={moduleNavTick}
            onTabChange={(tab) => setCurrentModule(`service_${tab}` as AdminModule)}
          />
        );
      case 'service_parts':
        return (
          <ServiceZoneView
            initialTab="parts"
            navigationTick={moduleNavTick}
            onTabChange={(tab) => setCurrentModule(`service_${tab}` as AdminModule)}
          />
        );
      case 'service_warranty':
        return (
          <ServiceZoneView
            initialTab="warranty"
            navigationTick={moduleNavTick}
            onTabChange={(tab) => setCurrentModule(`service_${tab}` as AdminModule)}
          />
        );
      case 'service_invoices':
        return (
          <ServiceZoneView
            initialTab="invoices"
            navigationTick={moduleNavTick}
            onTabChange={(tab) => setCurrentModule(`service_${tab}` as AdminModule)}
          />
        );
      case 'service_reports':
        return (
          <ServiceZoneView
            initialTab="reports"
            navigationTick={moduleNavTick}
            onTabChange={(tab) => setCurrentModule(`service_${tab}` as AdminModule)}
          />
        );
      case 'erp_dashboard':
      case 'erp_inventory':
      case 'erp_sales':
      case 'erp_sales_history':
      case 'erp_emi':
      case 'erp_due_report':
      case 'erp_suppliers':
      case 'erp_supplier_ledger':
      case 'erp_supplier_payment':
      case 'erp_supplier_report':
      case 'erp_reports':
      case 'erp_staff':
      case 'erp_settings':
        return (
          <ErpApp
            activeTab={currentModule as ErpTabId}
            onTabChange={(tab) => handleSelectModule(tab)}
            adminUser={currentUser}
          />
        );
      default:
        return <DashboardView onNavigate={handleSelectModule} />;
    }
  };

  return (
    <>
      <AdminLayout
        currentModule={currentModule}
        setCurrentModule={handleSelectModule}
        onOpenSetupGuide={() => setSetupGuideOpen(true)}
        onOpenFirebaseConfig={() => setFirebaseConfigOpen(true)}
        onSwitchToWebsite={onSwitchToWebsite}
      >
        <AdminErrorBoundary
          key={`${currentModule}-${moduleResetCounter}`}
          scope="module"
          moduleName={currentModule}
          onResetModule={() => setModuleResetCounter((c) => c + 1)}
          onGoDashboard={() => handleSelectModule('dashboard')}
        >
          {renderModuleContent()}
        </AdminErrorBoundary>
      </AdminLayout>

      <SetupGuideModal
        isOpen={setupGuideOpen}
        onClose={() => setSetupGuideOpen(false)}
        onOpenConfig={() => setFirebaseConfigOpen(true)}
      />
      <FirebaseConfigModal
        isOpen={firebaseConfigOpen}
        onClose={() => setFirebaseConfigOpen(false)}
      />
    </>
  );
};
