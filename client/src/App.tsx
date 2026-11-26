import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminDashboard } from './pages/AdminDashboard';
import { PlanDisplayPage } from './pages/PlanDisplayPage';
import { PlanningWizardPage } from './pages/PlanningWizardPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/admin" replace />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/admin/plan" element={<PlanningWizardPage />} />
        <Route path="/admin/plan/:date" element={<PlanningWizardPage />} />
        <Route path="/display/:displayId" element={<PlanDisplayPage />} />
      </Routes>
    </BrowserRouter>
  );
}
