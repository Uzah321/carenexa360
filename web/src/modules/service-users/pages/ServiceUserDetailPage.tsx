import { useState } from "react";
import { useParams } from "react-router-dom";
import { Card, CardBody, Tabs } from "../../../design-system";
import { ACCESS } from "../../../lib/access";
import { useAuth } from "../../../lib/auth-context";
import { useServiceUser } from "../api";
import { ClientProfileHeader } from "../components/ClientProfileHeader";
import { OverviewTab, type ProfileTabKey } from "../components/OverviewTab";
import { ContactsTab } from "../components/ContactsTab";
import { MedicalHistoryTab } from "../components/MedicalHistoryTab";
import { CarePlanTab } from "../components/CarePlanTab";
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
  // Incidents are their own area: without it the list would only hold the
  // ones you reported, so the tab is left off rather than shown part-empty.
  const canSeeIncidents = useAuth().hasAnyRole(ACCESS.INCIDENT_MANAGEMENT);

  const { data: serviceUser, isLoading } = useServiceUser(id);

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
          { key: "assessments", label: "Assessments" },
          { key: "medications", label: "Medications" },
          { key: "observations", label: "Observations" },
          { key: "consent", label: "Consent & MCA" },
          ...(canSeeIncidents ? [{ key: "incidents", label: "Incidents" }] : []),
          { key: "documents", label: "Documents" },
          { key: "communication", label: "Communication" },
        ]}
        activeKey={tab}
        onChange={setTab}
      />
      <div className="mt-4">
        {tab === "overview" && <OverviewTab serviceUser={serviceUser} onOpenTab={(key: ProfileTabKey) => setTab(key)} />}
        {tab === "contacts" && <ContactsTab serviceUserId={id} />}
        {tab === "medical-history" && <MedicalHistoryTab serviceUser={serviceUser} />}
        {tab === "care-plan" && <CarePlanTab serviceUserId={id} serviceUser={serviceUser} />}
        {tab === "assessments" && <AssessmentsTab serviceUserId={id} />}
        {tab === "medications" && <MedicationsTab serviceUserId={id} />}
        {tab === "observations" && <ObservationsTab serviceUserId={id} />}
        {tab === "incidents" && canSeeIncidents && <IncidentsTab serviceUserId={id} />}
        {tab === "documents" && <DocumentsTab serviceUserId={id} />}
        {tab === "communication" && <CommunicationTab serviceUserId={id} />}
        {tab === "consent" && <ConsentTab serviceUser={serviceUser} />}
      </div>
    </div>
  );
}
