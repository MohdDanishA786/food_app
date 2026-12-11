import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, PANEL_META, getDefaultPanelForUser, useAuth } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';
import RestaurantsPage from './pages/RestaurantsPage';
import MenuCartPage from './pages/MenuCartPage';
import CheckoutPage from './pages/CheckoutPage';
import OrdersHistoryPage from './pages/OrdersHistoryPage';
import OrderTrackingPage from './pages/OrderTrackingPage';
import CustomerAccountPage from './pages/CustomerAccountPage';
import StaffBoardPage from './pages/StaffBoardPage';
import PartnerTasksPage from './pages/PartnerTasksPage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import AnalyticsDashboardPage from './pages/AnalyticsDashboardPage';
import LoginPage from './pages/LoginPage';
import { LoadingState } from './components/StateViews';

function HomeRedirect() {
  const { user, loading, activePanel } = useAuth();
  if (loading) return <LoadingState label="Restoring session..." />;
  if (!user) return <Navigate to="/customer" replace />;
  const roles = user.roles || [user.role];
  const target = activePanel && roles.includes(activePanel) ? activePanel : getDefaultPanelForUser(user);
  return <Navigate to={PANEL_META[target]?.path || '/customer'} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <div className="min-h-screen bg-stone-50 text-stone-900">
            <Navbar />
            <main className="mx-auto max-w-7xl px-4 py-6">
              <Routes>
                <Route path="/" element={<HomeRedirect />} />
                <Route path="/login" element={<LoginPage />} />

                {/* Customer Panel */}
                <Route path="/customer" element={<RestaurantsPage />} />
                <Route path="/customer/restaurants/:id" element={<MenuCartPage />} />
                <Route
                  path="/customer/checkout"
                  element={
                    <ProtectedRoute allowedRoles={['customer']}>
                      <CheckoutPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/customer/orders"
                  element={
                    <ProtectedRoute allowedRoles={['customer']}>
                      <OrdersHistoryPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/customer/orders/:id"
                  element={
                    <ProtectedRoute allowedRoles={['customer', 'restaurant_staff', 'delivery_partner', 'admin']}>
                      <OrderTrackingPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/customer/account"
                  element={
                    <ProtectedRoute allowedRoles={['customer']}>
                      <CustomerAccountPage />
                    </ProtectedRoute>
                  }
                />

                {/* Backward-compatible route aliases */}
                <Route path="/restaurants/:id" element={<MenuCartPage />} />
                <Route
                  path="/checkout"
                  element={
                    <ProtectedRoute allowedRoles={['customer']}>
                      <CheckoutPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/orders"
                  element={
                    <ProtectedRoute allowedRoles={['customer']}>
                      <OrdersHistoryPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/orders/:id"
                  element={
                    <ProtectedRoute allowedRoles={['customer', 'restaurant_staff', 'delivery_partner', 'admin']}>
                      <OrderTrackingPage />
                    </ProtectedRoute>
                  }
                />

                {/* Restaurant Panel */}
                <Route
                  path="/restaurant"
                  element={
                    <ProtectedRoute allowedRoles={['restaurant_staff']}>
                      <StaffBoardPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/staff" element={<Navigate to="/restaurant" replace />} />

                {/* Delivery Partner Panel */}
                <Route
                  path="/delivery"
                  element={
                    <ProtectedRoute allowedRoles={['delivery_partner']}>
                      <PartnerTasksPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/partner" element={<Navigate to="/delivery" replace />} />

                {/* Platform Admin Panel */}
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <AdminDashboardPage />
                    </ProtectedRoute>
                  }
                />

                {/* SQLite Analytics */}
                <Route
                  path="/analytics"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <AnalyticsDashboardPage />
                    </ProtectedRoute>
                  }
                />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </main>
          </div>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
