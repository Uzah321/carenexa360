import { useState } from "react";
import { useBlocker, useParams } from "react-router-dom";
import { Card, CardBody, ConfirmDialog, Tabs } from "../../../design-system";
import { ACCESS } from "../../../lib/access";
import { useAuth } from "../../../lib/auth-context";
import { useServiceUser } from "../api";
import { ClientProfileHeader } from "../components/ClientProfileHeader";
import { OverviewTab, type ProfileTabKey } from "../components/OverviewTab";
import { ContactsTab } from "../components/ContactsTab";
import { MedicalHistoryTab } from "../components/MedicalHistoryTab";
import { CalendarTab } from "../components/CalendarTab";
import { CarePlanTab } from "../components/CarePlanTab";
import { RiskAssessmentsTab } from "../components/RiskAssessmentsTab";
import { AssessmentsTab } from "../components/AssessmentsTab";
import { DocumentsTab } from "../components/DocumentsTab";
import { CommunicationTab } from "../components/CommunicationTab";
import { ConsentTab } from "../components/ConsentTab";
import { MedicationsTab } from "../components/MedicationsTab";
import { ObservationsTab } from "../components/ObservationsTab";
import { IncidentsTab } from "../components/IncidentsTab";

export function ServiceUserDetailPage() {
  const { serviceUserId } = useParams<{ serviceUserId: string }>();
  const id = Number(serviceUserId);
  const [tab, setTab] = useState("overview");
  // A risk assessment can be a long piece of writing: leaving the tab, or the
  // page altogether, with one unsaved asks first.
  const [isDirty, setIsDirty] = useState(false);
  const [leavingFor, setLeavingFor] = useState<string | null>(null);
  const leavingPage = useBlocker(
    ({ currentLocation, nextLocation }) => isDirty && currentLocation.pathname !== nextLocation.pathname,
  );
  // Incidents are their own area: without it the list would only hold the
  // ones you reported, so the tab is left off rather than shown part-empty.
  const canSeeIncidents = useAuth().hasAnyRole(ACCESS.INCIDENT_MANAGEMENT);

  const { data: serviceUser, isLoading } = useServiceUser(id);

  function openTab(key: string) {
    if (key === tab) return;
    if (isDirty) setLeavingFor(key);
    else setTab(key);
  }

  if (isLoading || !serviceUser) {
    return (
      <Card>
        <CardBody>Loading…</CardBody>
      </Card>
    );
  }

  return (
    <div>
      <ClientProfileHeader serviceUser={serviceUser} />
      <Tabs
        items={[
          { key: "overview", label: "Overview" },
          { key: "contacts", label: "Contacts" },
          { key: "medical-history", label: "Medical History" },
          { key: "care-plan", label: "Care Plan" },
          { key: "risk-assessment", label: "Risk Assessment" },
          { key: "calendar", label: "Calendar" },
          { key: "assessments", label: "Assessments" },
          { key: "medications", label: "Medications" },
          { key: "observations", label: "Observations" },
          ...(canSeeIncidents ? [{ key: "incidents", label: "Incidents" }] : []),
          { key: "documents", label: "Documents" },
          { key: "communication", label: "Communication" },
          { key: "consent", label: "Consent & MCA" },
        ]}
        activeKey={tab}
        onChange={openTab}
      />
      <div className="mt-4">
        {tab === "overview" && <OverviewTab serviceUser={serviceUser} onOpenTab={(key: ProfileTabKey) => setTab(key)} />}
        {tab === "contacts" && <ContactsTab serviceUserId={id} />}
        {tab === "medical-history" && <MedicalHistoryTab serviceUser={serviceUser} />}
        {tab === "care-plan" && <CarePlanTab serviceUserId={id} serviceUser={serviceUser} />}
        {tab === "risk-assessment" && <RiskAssessmentsTab serviceUser={serviceUser} onDirtyChange={setIsDirty} />}
        {tab === "calendar" && <CalendarTab serviceUser={serviceUser} />}
        {tab === "assessments" && <AssessmentsTab serviceUserId={id} />}
        {tab === "medications" && <MedicationsTab serviceUserId={id} />}
        {tab === "observations" && <ObservationsTab serviceUserId={id} />}
        {tab === "incidents" && canSeeIncidents && <IncidentsTab serviceUserId={id} />}
        {tab === "documents" && <DocumentsTab serviceUserId={id} />}
        {tab === "communication" && <CommunicationTab serviceUserId={id} />}
        {tab === "consent" && <ConsentTab serviceUser={serviceUser} />}
      </div>
      <ConfirmDialog
        isOpen={leavingFor !== null || leavingPage.state === "blocked"}
        title="Leave without saving?"
        message="The risk assessment you're writing hasn't been saved. What you've written since you last saved will be lost."
        confirmLabel="Leave without saving"
        tone="danger"
        onConfirm={() => {
          if (leavingFor) setTab(leavingFor);
          setLeavingFor(null);
          leavingPage.proceed?.();
        }}
        onCancel={() => {
          setLeavingFor(null);
          leavingPage.reset?.();
        }}
      />
    </div>
  );
}
