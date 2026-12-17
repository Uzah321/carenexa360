import { createBrowserRouter, Route, RouterProvider, Routes } from "react-router-dom";
import { PageCrash } from "./PageCrash";
import { Providers } from "./Providers";
import { DefaultRedirect, FamilyPortalRoute, HomeRoute, ProtectedRoute } from "./ProtectedRoute";
import { LoginPage } from "../modules/identity/pages/LoginPage";
import { RegisterPage } from "../modules/identity/pages/RegisterPage";
import { MyAccountPage } from "../modules/account/pages/MyAccountPage";
import { OrganizationsPage } from "../modules/organization/pages/OrganizationsPage";
import { TenantDetailPage } from "../modules/organization/pages/TenantDetailPage";
import { AuditLogPage } from "../modules/audit/pages/AuditLogPage";
import { ServiceUsersPage } from "../modules/service-users/pages/ServiceUsersPage";
import { ServiceUserDetailPage } from "../modules/service-users/pages/ServiceUserDetailPage";
import { AssessmentTemplatesPage } from "../modules/assessments/pages/AssessmentTemplatesPage";
import { StaffPage } from "../modules/staff/pages/StaffPage";
import { VisitsPage } from "../modules/visits/pages/VisitsPage";
import { SchedulePage } from "../modules/visits/pages/SchedulePage";
import { VisitDetailPage } from "../modules/visits/pages/VisitDetailPage";
import { RoutePage } from "../modules/visits/pages/RoutePage";
import { RosteringPage } from "../modules/rostering/pages/RosteringPage";
import { IncidentsPage } from "../modules/incidents/pages/IncidentsPage";
import { ComplaintsPage } from "../modules/quality/pages/ComplaintsPage";
import { SpotChecksPage } from "../modules/quality/pages/SpotChecksPage";
import { SafeguardingPage } from "../modules/safeguarding/pages/SafeguardingPage";
import { BillingPage } from "../modules/billing/pages/BillingPage";
import { PayrollPage } from "../modules/payroll/pages/PayrollPage";
import { LeavePage } from "../modules/hr/pages/LeavePage";
import { TrainingPage } from "../modules/training/pages/TrainingPage";
import { AnnouncementsPage } from "../modules/communication/pages/AnnouncementsPage";
import { MyDayPage } from "../modules/visits/pages/MyDayPage";
import { FamilyPortalPage } from "../modules/family-portal/pages/FamilyPortalPage";
import { TodayPage } from "../modules/analytics/pages/TodayPage";
import { OperationsDashboardPage } from "../modules/analytics/pages/OperationsDashboardPage";
import { LiveMapPage } from "../modules/tracking/pages/LiveMapPage";
import { CompliancePage } from "../modules/compliance/pages/CompliancePage";
import { ReportsPage } from "../modules/reports/pages/ReportsPage";
import { SystemSettingsPage } from "../modules/settings/pages/SystemSettingsPage";
import { UserRolesPermissionsPage } from "../modules/settings/pages/UserRolesPermissionsPage";
import { ACCESS, PLATFORM_ADMIN_ROLES } from "../lib/access";

function Routing() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route
        path="/account"
        element={
          <ProtectedRoute>
            <MyAccountPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/organizations"
        element={
          <ProtectedRoute roles={PLATFORM_ADMIN_ROLES}>
            <OrganizationsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/organizations/:tenantId"
        element={
          <ProtectedRoute roles={PLATFORM_ADMIN_ROLES}>
            <TenantDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/audit-log"
        element={
          <ProtectedRoute roles={ACCESS.AUDIT_LOG}>
            <AuditLogPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/service-users"
        element={
          <ProtectedRoute roles={ACCESS.SERVICE_USERS}>
            <ServiceUsersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/service-users/:serviceUserId"
        element={
          <ProtectedRoute roles={ACCESS.SERVICE_USERS}>
            <ServiceUserDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/assessment-templates"
        element={
          <ProtectedRoute roles={ACCESS.SERVICE_USERS}>
            <AssessmentTemplatesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/staff"
        element={
          <ProtectedRoute roles={ACCESS.STAFF_DIRECTORY}>
            <StaffPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/visits/route"
        element={
          <ProtectedRoute>
            <RoutePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/visits/:visitId"
        element={
          <ProtectedRoute>
            <VisitDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/visits"
        element={
          <ProtectedRoute roles={ACCESS.SCHEDULING}>
            <VisitsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/schedule"
        element={
          <ProtectedRoute roles={ACCESS.SCHEDULING}>
            <SchedulePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/rostering"
        element={
          <ProtectedRoute roles={ACCESS.SCHEDULING}>
            <RosteringPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/incidents"
        element={
          <ProtectedRoute>
            <IncidentsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/complaints"
        element={
          <ProtectedRoute roles={ACCESS.AUDIT_MANAGEMENT}>
            <ComplaintsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/spot-checks"
        element={
          <ProtectedRoute roles={ACCESS.AUDIT_MANAGEMENT}>
            <SpotChecksPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/safeguarding"
        element={
          <ProtectedRoute roles={ACCESS.SAFEGUARDING}>
            <SafeguardingPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/billing"
        element={
          <ProtectedRoute roles={ACCESS.FINANCE}>
            <BillingPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/payroll"
        element={
          <ProtectedRoute roles={ACCESS.FINANCE}>
            <PayrollPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/leave"
        element={
          <ProtectedRoute>
            <LeavePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/training"
        element={
          <ProtectedRoute>
            <TrainingPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/announcements"
        element={
          <ProtectedRoute>
            <AnnouncementsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/my-day"
        element={
          <ProtectedRoute>
            <MyDayPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/family-portal"
        element={
          <FamilyPortalRoute>
            <FamilyPortalPage />
          </FamilyPortalRoute>
        }
      />
      <Route
        path="/today"
        element={
          <ProtectedRoute roles={ACCESS.OPERATIONS_DASHBOARD}>
            <TodayPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/operations-dashboard"
        element={
          <ProtectedRoute roles={ACCESS.OPERATIONS_DASHBOARD}>
            <OperationsDashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/live-map"
        element={
          <ProtectedRoute roles={ACCESS.OPERATIONS_DASHBOARD}>
            <LiveMapPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/compliance"
        element={
          <ProtectedRoute roles={ACCESS.RECRUITMENT_COMPLIANCE}>
            <CompliancePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports"
        element={
          <ProtectedRoute roles={ACCESS.REPORTS}>
            <ReportsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute roles={ACCESS.SETTINGS}>
            <SystemSettingsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/roles-permissions"
        element={
          <ProtectedRoute roles={ACCESS.ADMINISTRATION}>
            <UserRolesPermissionsPage />
          </ProtectedRoute>
        }
      />
      <Route path="/" element={<HomeRoute />} />
      <Route path="*" element={<DefaultRedirect />} />
    </Routes>
  );
}

// A data router rather than <BrowserRouter>, because only that can hold a
// navigation back (useBlocker) while someone has unsaved writing open.
const router = createBrowserRouter([
  {
    path: "*",
    element: (
      <Providers>
        <Routing />
      </Providers>
    ),
    errorElement: <PageCrash />,
  },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
