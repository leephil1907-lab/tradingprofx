import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./lib/store";
import { AdminLayout, MarketingShell, PortalLayout } from "./components/Layout";
import { Spinner, Toasts } from "./components/UI";
import { LandingPage, MarketsPage, AccountsPage, PlatformsPage, EducationPage, AboutPage, LegalPage, ContactPage } from "./pages/Marketing";
import { FundedTraderPage, ChallengesPage, RulesPage, HowItWorksPage, PlatformPage } from "./pages/PropMarketing";
import { LoginPage, RegisterPage } from "./pages/Auth";
import OverviewPage from "./pages/portal/Overview";
import TerminalPage from "./pages/portal/Terminal";
import { OrdersPage, HistoryPage } from "./pages/portal/Orders";
import BacktestsPage from "./pages/portal/Backtests";
import FundingPage from "./pages/portal/Funding";
import { KycPage, SettingsPage } from "./pages/portal/Account";
import SupportPage from "./pages/portal/Support";
import DashboardHome, { DashboardAccounts, DashboardAnalytics, DashboardJournal, DashboardPayouts } from "./pages/portal/Funded";
import { AdminOverview, AdminUsers, AdminUserDetail, AdminFunding, AdminKyc, AdminTickets, AdminInstruments, AdminAudit, AdminProp } from "./pages/admin/AdminPages";

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="auth-screen"><span className="spinner" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="auth-screen"><span className="spinner" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "admin") return <Navigate to="/app" replace />;
  return <>{children}</>;
}

export default function App() {
  const { init, ready } = useAuth();
  useEffect(() => {
    void init();
  }, []);
  if (!ready) return <div className="auth-screen"><Spinner /></div>;
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route element={<MarketingShell />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/markets" element={<MarketsPage />} />
          <Route path="/accounts" element={<AccountsPage />} />
          <Route path="/platforms" element={<PlatformsPage />} />
          <Route path="/education" element={<EducationPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/legal" element={<LegalPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/funded-trader" element={<FundedTraderPage />} />
          <Route path="/challenges" element={<ChallengesPage />} />
          <Route path="/rules" element={<RulesPage />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/platform" element={<PlatformPage />} />
        </Route>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/app"
          element={
            <RequireAuth>
              <PortalLayout />
            </RequireAuth>
          }
        >
          <Route index element={<OverviewPage />} />
          <Route path="terminal" element={<TerminalPage />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="backtests" element={<BacktestsPage />} />
          <Route path="funding" element={<FundingPage />} />
          <Route path="kyc" element={<KycPage />} />
          <Route path="support" element={<SupportPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route
          path="/dashboard"
          element={
            <RequireAuth>
              <PortalLayout />
            </RequireAuth>
          }
        >
          <Route index element={<DashboardHome />} />
          <Route path="accounts" element={<DashboardAccounts />} />
          <Route path="analytics" element={<DashboardAnalytics />} />
          <Route path="journal" element={<DashboardJournal />} />
          <Route path="payouts" element={<DashboardPayouts />} />
        </Route>
        <Route
          path="/admin"
          element={
            <RequireAdmin>
              <AdminLayout />
            </RequireAdmin>
          }
        >
          <Route index element={<AdminOverview />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="users/:id" element={<AdminUserDetail />} />
          <Route path="funding" element={<AdminFunding />} />
          <Route path="kyc" element={<AdminKyc />} />
          <Route path="tickets" element={<AdminTickets />} />
          <Route path="instruments" element={<AdminInstruments />} />
          <Route path="audit" element={<AdminAudit />} />
          <Route path="prop" element={<AdminProp />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toasts />
    </>
  );
}
