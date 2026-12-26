import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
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
        <Route path="/admin/system" element={<AdminAreaMenuPage />} />
        <Route path="/admin/staff" element={<StaffManagementPage />} />
        <Route path="/admin/clients" element={<ClientsManagementPage />} />
        <Route path="/admin/duties" element={<DutiesSetupPage />} />
        <Route path="/admin/libraries" element={<LibrariesSetupPage />} />
        <Route path="/admin/templates" element={<TemplatesSetupPage />} />
        <Route path="/admin/displays" element={<DisplaysOverviewPage />} />
        <Route path="/admin/plan" element={<PlanningWizardPage />} />
        <Route path="/admin/plan/:date" element={<PlanningWizardPage />} />
        <Route path="/display/:displayId" element={<PlanDisplayPage />} />
      </Routes>
    </BrowserRouter>
  );
}
