import { Navigate, Route, Routes } from 'react-router-dom';
import { getAdminToken } from './api/client';
import AdminLayout from './layouts/AdminLayout';
import Bookings from './pages/Bookings';
import CalendarPage from './pages/Calendar';
import Dashboard from './pages/Dashboard';
import Deposits from './pages/Deposits';
import Login from './pages/Login';
import Policies from './pages/Policies';
import StudioEditor from './pages/StudioEditor';
import Studios from './pages/Studios';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  if (!getAdminToken()) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="studios" element={<Studios />} />
        <Route path="studios/new" element={<StudioEditor />} />
        <Route path="studios/:id" element={<StudioEditor />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="deposits" element={<Deposits />} />
        <Route path="policies" element={<Policies />} />
        <Route path="calendar" element={<CalendarPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
