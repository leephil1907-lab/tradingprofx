import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useAuth } from "./lib/store";
import { AdminLayout, MarketingShell, PortalLayout } from "./components/Layout";
import { RouteTransition } from "./components/Motion";
import { Toasts } from "./components/UI";

const ChallengesPage = lazy(() => import("./pages/Challenges"));
const HomePage = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.HomePage })));
const MarketsPage = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.MarketsPage })));
const ToolsPage = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.ToolsPage })));
const StatusPage = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.StatusPage })));
const AccountsPage = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.AccountsPage })));
const PlatformsPage = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.PlatformsPage })));
const EducationPage = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.EducationPage })));
const AboutPage = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.AboutPage })));
const LegalPage = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.LegalPage })));
const ContactPage = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.ContactPage })));
const NotFoundPage = lazy(() => import("./pages/NotFound"));
const LoginPage = lazy(() => import("./pages/Auth").then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import("./pages/Auth").then((m) => ({ default: m.RegisterPage })));
const OverviewPage = lazy(() => import("./pages/portal/Overview"));
const PropDashboard = lazy(() => import("./pages/portal/Prop"));
const TerminalPage = lazy(() => import("./pages/portal/Terminal"));
const OrdersPage = lazy(() => import("./pages/portal/Orders").then((m) => ({ default: m.OrdersPage })));
const HistoryPage = lazy(() => import("./pages/portal/Orders").then((m) => ({ default: m.HistoryPage })));
const BacktestsPage = lazy(() => import("./pages/portal/Backtests"));
const FundingPage = lazy(() => import("./pages/portal/Funding"));
const KycPage = lazy(() => import("./pages/portal/Account").then((m) => ({ default: m.KycPage })));
const SettingsPage = lazy(() => import("./pages/portal/Account").then((m) => ({ default: m.SettingsPage })));
const SupportPage = lazy(() => import("./pages/portal/Support"));
const AdminOverview = lazy(() => import("./pages/admin/AdminPages").then((m) => ({ default: m.AdminOverview })));
const AdminUsers = lazy(() => import("./pages/admin/AdminPages").then((m) => ({ default: m.AdminUsers })));
const AdminUserDetail = lazy(() => import("./pages/admin/AdminPages").then((m) => ({ default: m.AdminUserDetail })));
const AdminFunding = lazy(() => import("./pages/admin/AdminPages").then((m) => ({ default: m.AdminFunding })));
const AdminKyc = lazy(() => import("./pages/admin/AdminPages").then((m) => ({ default: m.AdminKyc })));
const AdminTickets = lazy(() => import("./pages/admin/AdminPages").then((m) => ({ default: m.AdminTickets })));
const AdminInstruments = lazy(() => import("./pages/admin/AdminPages").then((m) => ({ default: m.AdminInstruments })));
const AdminAudit = lazy(() => import("./pages/admin/AdminPages").then((m) => ({ default: m.AdminAudit })));
const AdminEmails = lazy(() => import("./pages/admin/AdminPages").then((m) => ({ default: m.AdminEmails })));
const AdminProp = lazy(() => import("./pages/admin/AdminProp"));

function RouteLoader() {
  return (
    <div className="route-loader">
      <div className="spinner" />
      <span>Loading workspace</span>
    </div>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="route-loader"><div className="spinner" /><span>Checking session</span></div>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="route-loader"><div className="spinner" /><span>Checking session</span></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "admin") return <Navigate to="/app" replace />;
  return <>{children}</>;
}

function PublicPage({ children }: { children: React.ReactNode }) {
  return <RouteTransition>{children}</RouteTransition>;
}

export default function App() {
  const { init, ready } = useAuth();
  const location = useLocation();
  useEffect(() => {
    void init();
  }, []);
  if (!ready) {
    return (
      <div className="auth-screen">
        <div className="route-loader">
          <div className="spinner" />
          <span>TradingProFX</span>
        </div>
      </div>
    );
  }
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<RouteLoader />}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={location.pathname.split("/").slice(0, 2).join("/") || "/"}>
            <Routes location={location}>
              <Route element={<MarketingShell />}>
                <Route path="/" element={<PublicPage><HomePage /></PublicPage>} />
                <Route path="/challenges" element={<PublicPage><ChallengesPage /></PublicPage>} />
                <Route path="/markets" element={<PublicPage><MarketsPage /></PublicPage>} />
                <Route path="/tools" element={<PublicPage><ToolsPage /></PublicPage>} />
                <Route path="/status" element={<PublicPage><StatusPage /></PublicPage>} />
                <Route path="/accounts" element={<PublicPage><AccountsPage /></PublicPage>} />
                <Route path="/platforms" element={<PublicPage><PlatformsPage /></PublicPage>} />
                <Route path="/education" element={<PublicPage><EducationPage /></PublicPage>} />
                <Route path="/about" element={<PublicPage><AboutPage /></PublicPage>} />
                <Route path="/legal" element={<PublicPage><LegalPage /></PublicPage>} />
                <Route path="/contact" element={<PublicPage><ContactPage /></PublicPage>} />
                <Route path="*" element={<PublicPage><NotFoundPage /></PublicPage>} />
              </Route>
              <Route path="/login" element={<RouteTransition><LoginPage /></RouteTransition>} />
              <Route path="/register" element={<RouteTransition><RegisterPage /></RouteTransition>} />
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
                <Route path="prop" element={<PropDashboard />} />
                <Route path="funding" element={<FundingPage />} />
                <Route path="kyc" element={<KycPage />} />
                <Route path="support" element={<SupportPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/app" replace />} />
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
                <Route path="prop" element={<AdminProp />} />
                <Route path="kyc" element={<AdminKyc />} />
                <Route path="tickets" element={<AdminTickets />} />
                <Route path="instruments" element={<AdminInstruments />} />
                <Route path="emails" element={<AdminEmails />} />
                <Route path="audit" element={<AdminAudit />} />
                <Route path="*" element={<Navigate to="/admin" replace />} />
              </Route>
            </Routes>
          </motion.div>
        </AnimatePresence>
      </Suspense>
      <Toasts />
    </>
  );
}
