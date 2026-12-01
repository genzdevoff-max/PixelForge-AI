import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ROUTES } from './config';
import { AuthProvider, ThemeProvider, ToastProvider } from './hooks';
import { AppErrorBoundary, ProtectedRoute } from './components/shared';
import { ToastViewport } from './components/ui';
import { AdminLayout, AppLayout, AuthLayout, PublicLayout } from './layouts';
import {
  AdminPage,
  DashboardPage,
  HelpPage,
  LandingPage,
  LoginPage,
  NewProjectPage,
  NotFoundPage,
  ProjectDetailPage,
  ProjectsPage,
  SettingsPage,
  SignupPage,
  SubscriptionPage,
  TemplatesPage,
  UsagePage,
} from './pages';

export default function App() {
  return (
    <ThemeProvider>
      <AppErrorBoundary>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
            <Routes>
              {/* Public marketing route */}
              <Route element={<PublicLayout />}>
                <Route path={ROUTES.HOME} element={<LandingPage />} />
              </Route>

              {/* Authentication routes */}
              <Route element={<AuthLayout />}>
                <Route path={ROUTES.LOGIN} element={<LoginPage />} />
                <Route path={ROUTES.SIGNUP} element={<SignupPage />} />
              </Route>

              {/* Main authenticated workspace routes */}
              <Route
                path="/app"
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to={ROUTES.APP_DASHBOARD} replace />} />
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="projects" element={<ProjectsPage />} />
                <Route path="projects/new" element={<NewProjectPage />} />
                <Route path="projects/:id" element={<ProjectDetailPage />} />
                <Route path="templates" element={<TemplatesPage />} />
                <Route path="usage" element={<UsagePage />} />
                <Route path="subscription" element={<SubscriptionPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="help" element={<HelpPage />} />
              </Route>

              {/* Server-enforced Admin console route */}
              <Route
                element={
                  <ProtectedRoute requireAdmin>
                    <AdminLayout />
                  </ProtectedRoute>
                }
              >
                <Route path={ROUTES.ADMIN} element={<AdminPage />} />
              </Route>

              {/* Catch-all 404 */}
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
            </BrowserRouter>
            <ToastViewport />
          </AuthProvider>
        </ToastProvider>
      </AppErrorBoundary>
    </ThemeProvider>
  );
}

