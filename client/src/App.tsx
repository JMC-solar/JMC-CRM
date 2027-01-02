import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ConfirmRoot } from "@/lib/confirm";
import NotFound from "@/pages/NotFound";
import { Route, Switch, useLocation } from "wouter";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { homePathForRole } from "@/lib/utils";
import { DashboardLayoutSkeleton } from "@/components/DashboardLayoutSkeleton";
import DashboardLayout from "./components/DashboardLayout";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import Dashboard from "./pages/Dashboard";
import Leads from "./pages/Leads";
import Contacts from "./pages/Contacts";
import Accounts from "./pages/Accounts";
import Opportunities from "./pages/Opportunities";
import Activities from "./pages/Activities";
import Retail from "./pages/Retail";
import Inventory from "./pages/Inventory";
import StockTransactions from "./pages/StockTransactions";
import PurchaseOrders from "./pages/PurchaseOrders";
import PurchaseOrderCreate from "./pages/PurchaseOrderCreate";
import PurchaseOrderDetail from "./pages/PurchaseOrderDetail";
import BomPackages from "./pages/BomPackages";
import Quotations from "./pages/Quotations";
import Analytics from "./pages/Analytics";
import UserManagement from "./pages/UserManagement";
import Suppliers from "./pages/Suppliers";
import Settings from "./pages/Settings";
import TelegramBots from "./pages/TelegramBots";
import Projects from "./pages/Projects";
import ProjectDetail from "./pages/ProjectDetail";
import NetMetering from "./pages/NetMetering";
import StockAdjustments from "./pages/StockAdjustments";
import CashRequests from "./pages/CashRequests";
import MaintenanceRequests from "./pages/MaintenanceRequests";
import InventoryAuditLog from "./pages/InventoryAuditLog";
import WarehouseTransfers from "./pages/WarehouseTransfers";
import Login from "./pages/Login";
import Profile from "./pages/Profile";
import ProjectPayments from "./pages/ProjectPayments";
import NetMeteringPayments from "./pages/NetMeteringPayments";
import SpecialQuotations from "./pages/SpecialQuotations";
import SpecialQuotationEdit from "./pages/SpecialQuotationEdit";
import SpecialQuotationTemplates from "./pages/SpecialQuotationTemplates";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";

// Routes rendered without the dashboard shell: auth screens and the "/" bootstrap
// redirect, which resolves to /dashboard or /login before anything is shown.
function PublicRouter() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/login" component={Login} />
      <Route path="/forgot-password" component={ForgotPassword} />
      <Route path="/reset-password" component={ResetPassword} />
      <Route component={AppRouter} />
    </Switch>
  );
}

// Gate for admin-only pages (Dashboard, Analytics). A non-admin who navigates
// straight to the URL is bounced to their own landing page instead.
function AdminOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const [, setLocation] = useLocation();
  useEffect(() => {
    if (!loading && user && user.role !== "admin") {
      setLocation(homePathForRole(user.role));
    }
  }, [loading, user, setLocation]);
  if (loading) return <DashboardLayoutSkeleton />;
  if (!user || user.role !== "admin") return null;
  return <>{children}</>;
}

// A single DashboardLayout instance wraps every authenticated route so the
// sidebar is never remounted on navigation (preserves its scroll position) and
// no page can forget to render the shell.
function AppRouter() {
  // The Auditor role is scoped to Cash Requests only — bounce it back there from
  // any other route (its own profile page for password changes is allowed).
  const { user, loading } = useAuth();
  const [location, setLocation] = useLocation();
  useEffect(() => {
    if (!loading && user?.role === "auditor" && location !== "/cash-requests" && location !== "/profile") {
      setLocation("/cash-requests");
    }
  }, [loading, user, location, setLocation]);
  return (
    <DashboardLayout>
      <Switch>
        <Route path="/dashboard"><AdminOnly><Dashboard /></AdminOnly></Route>
        <Route path="/leads" component={Leads} />
        <Route path="/contacts" component={Contacts} />
        <Route path="/accounts" component={Accounts} />
        <Route path="/opportunities" component={Opportunities} />
        <Route path="/activities" component={Activities} />
        <Route path="/retail" component={Retail} />
        <Route path="/inventory" component={Inventory} />
        <Route path="/stock-transactions" component={StockTransactions} />
        <Route path="/purchase-orders" component={PurchaseOrders} />
        <Route path="/purchase-orders/new" component={PurchaseOrderCreate} />
        <Route path="/purchase-orders/:id" component={PurchaseOrderDetail} />
        <Route path="/suppliers" component={Suppliers} />
        <Route path="/bom-packages" component={BomPackages} />
        <Route path="/quotations" component={Quotations} />
        <Route path="/analytics"><AdminOnly><Analytics /></AdminOnly></Route>
        <Route path="/users" component={UserManagement} />
        <Route path="/projects" component={Projects} />
        <Route path="/projects/:id" component={ProjectDetail} />
        <Route path="/project-payments" component={ProjectPayments} />
        <Route path="/net-metering" component={NetMetering} />
        <Route path="/nm-payments" component={NetMeteringPayments} />
        <Route path="/special-quotations" component={SpecialQuotations} />
        <Route path="/special-quotations/new" component={SpecialQuotationEdit} />
        <Route path="/special-quotations/:id" component={SpecialQuotationEdit} />
        <Route path="/special-quotation-templates" component={SpecialQuotationTemplates} />
        <Route path="/stock-adjustments" component={StockAdjustments} />
        <Route path="/cash-requests" component={CashRequests} />
        <Route path="/maintenance-requests" component={MaintenanceRequests} />
        <Route path="/inventory-audit" component={InventoryAuditLog} />
        <Route path="/warehouse-transfers" component={WarehouseTransfers} />
        <Route path="/telegram-bots"><AdminOnly><TelegramBots /></AdminOnly></Route>
        <Route path="/settings" component={Settings} />
        <Route path="/profile" component={Profile} />
        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
    </DashboardLayout>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Toaster />
          <ConfirmRoot />
          <PublicRouter />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
