import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminAreaGuard } from './components/AdminAreaGuard';
import { AdminAreaMenuPage } from './pages/AdminAreaMenuPage';
import { AdminDashboard } from './pages/AdminDashboard';
import { ClientsManagementPage } from './pages/ClientsManagementPage';
import { DisplaysOverviewPage } from './pages/DisplaysOverviewPage';
import { DutiesSetupPage } from './pages/DutiesSetupPage';
import { LibrariesSetupPage } from './pages/LibrariesSetupPage';
import { PeopleDutiesMenuPage } from './pages/PeopleDutiesMenuPage';
import { PlanDisplayPage } from './pages/PlanDisplayPage';
import { PlanningWizardPage } from './pages/PlanningWizardPage';
import { StaffManagementPage } from './pages/StaffManagementPage';
import { TemplatesSetupPage } from './pages/TemplatesSetupPage';
import { ViewsSetupPage } from './pages/ViewsSetupPage';

export function App() {
  const { i18n } = useTranslation();

  useEffect(() => {
    document.documentElement.lang = i18n.language || 'de';
  }, [i18n.language]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/admin" replace />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/admin/people-duties" element={<PeopleDutiesMenuPage />} />
        <Route
          path="/admin/system"
          element={
            <AdminAreaGuard>
              <AdminAreaMenuPage />
            </AdminAreaGuard>
          }
        />
        <Route path="/admin/staff" element={<StaffManagementPage />} />
        <Route path="/admin/clients" element={<ClientsManagementPage />} />
        <Route path="/admin/duties" element={<DutiesSetupPage />} />
        <Route
          path="/admin/libraries"
          element={
            <AdminAreaGuard>
              <LibrariesSetupPage />
            </AdminAreaGuard>
          }
        />
        <Route
          path="/admin/templates"
          element={
            <AdminAreaGuard>
              <TemplatesSetupPage />
            </AdminAreaGuard>
          }
        />
        <Route
          path="/admin/views"
          element={
            <AdminAreaGuard>
              <ViewsSetupPage />
            </AdminAreaGuard>
          }
        />
        <Route
          path="/admin/displays"
          element={
            <AdminAreaGuard>
              <DisplaysOverviewPage />
            </AdminAreaGuard>
          }
        />
        <Route path="/admin/plan" element={<PlanningWizardPage />} />
        <Route path="/admin/plan/:date" element={<PlanningWizardPage />} />
        <Route path="/display/:displayId" element={<PlanDisplayPage />} />
      </Routes>
    </BrowserRouter>
  );
}
