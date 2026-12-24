import { Navigate, Route, Routes } from 'react-router-dom';
import { hrPages } from './hr-pages.js';
import HrPlaceholder from './HrPlaceholder.jsx';
import CompanyDetails from './CompanyDetails.jsx';
import UserPermissions from './UserPermissions.jsx';
import SalaryManagement from './SalaryManagement.jsx';

export default function HrRoutes({ role }) {
  if (role !== 'admin') return <Navigate to="/admin" replace />;
  return <Routes>
    <Route index element={<Navigate to="/hr/overview" replace />} />
    {hrPages.map(page => <Route key={page.slug} path={page.slug} element={page.slug === 'company-settings' ? <CompanyDetails /> : page.slug === 'permissions' ? <UserPermissions /> : page.slug === 'payroll' ? <SalaryManagement /> : <HrPlaceholder page={page} />} />)}
    <Route path="*" element={<Navigate to="/hr/overview" replace />} />
  </Routes>;
}
