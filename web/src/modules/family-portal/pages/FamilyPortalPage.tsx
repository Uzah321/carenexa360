import { useState } from "react";
import { Card, CardBody, EmptyState, Tabs } from "../../../design-system";
import type { ServiceUser } from "../../../lib/types";
import { useFamilyServiceUserDetail, useFamilyServiceUsers } from "../api";
import { CarePlanTab } from "../components/CarePlanTab";
import { ContactTab } from "../components/ContactTab";
import { DocumentsTab } from "../components/DocumentsTab";
import { HealthTab } from "../components/HealthTab";
import { MedicationTab } from "../components/MedicationTab";
import { OverviewTab } from "../components/OverviewTab";
import { VisitsTab } from "../components/VisitsTab";

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "visits", label: "Visits" },
  { key: "care-plan", label: "Care plan" },
  { key: "health", label: "Health" },
  { key: "medication", label: "Medication" },
  { key: "documents", label: "Documents" },
  { key: "contact", label: "Contact us" },
];

function ServiceUserPicker({ serviceUsers, onSelect }: { serviceUsers: ServiceUser[]; onSelect: (id: number) => void }) {
  return (
    <div>
      <h1 className="mb-4 text-xl font-bold text-ink">Who would you like to view?</h1>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {serviceUsers.map((su) => (
          <button
            key={su.id}
            type="button"
            onClick={() => onSelect(su.id)}
            className="block w-full rounded-lg border border-line bg-white px-5 py-4 text-left transition-colors duration-150 hover:border-teal hover:bg-tealtint"
          >
            <div className="font-semibold text-ink">
              {su.first_name} {su.last_name}
            </div>
            <div className="text-sm text-inksoft">{su.address ?? "No address on file"}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function FamilyServiceUserDetail({ serviceUserId, onBack }: { serviceUserId: number; onBack?: () => void }) {
  const { data, isLoading, isError } = useFamilyServiceUserDetail(serviceUserId);
  const [activeTab, setActiveTab] = useState("overview");

  if (isError) {
    return <EmptyState message="We couldn't load this page. Please refresh, or contact your care provider if it keeps happening." />;
  }

  if (isLoading || !data) {
    return (
      <Card>
        <CardBody>Loading…</CardBody>
      </Card>
    );
  }

  const serviceUser = data.service_user;
  const openTab = (key: string) => {
    setActiveTab(key);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="space-y-6">
      {onBack && (
        <button type="button" onClick={onBack} className="text-sm font-medium text-teal hover:text-teal/90">
          ← Back to list
        </button>
      )}

      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">
          {serviceUser.first_name} {serviceUser.last_name}
          {serviceUser.preferred_name && serviceUser.preferred_name !== serviceUser.first_name && (
            <span className="text-lg font-semibold text-inksoft"> ("{serviceUser.preferred_name}")</span>
          )}
        </h1>
        {serviceUser.address && <p className="mt-1 text-sm text-inksoft">{serviceUser.address}</p>}
        {data.organisation.name && <p className="text-sm text-inksoft">Cared for by {data.organisation.name}</p>}
      </div>

      <Tabs items={TABS} activeKey={activeTab} onChange={setActiveTab} />

      {activeTab === "overview" && <OverviewTab detail={data} onOpenTab={openTab} />}
      {activeTab === "visits" && <VisitsTab upcoming={data.upcoming_visits} recent={data.recent_visits} />}
      {activeTab === "care-plan" && <CarePlanTab serviceUser={serviceUser} carePlan={data.care_plan} />}
      {activeTab === "health" && (
        <HealthTab serviceUser={serviceUser} health={data.health} observations={data.observations} incidents={data.incidents} />
      )}
      {activeTab === "medication" && <MedicationTab medications={data.medications} records={data.medication_records} />}
      {activeTab === "documents" && <DocumentsTab serviceUserId={serviceUserId} documents={data.documents} />}
      {activeTab === "contact" && (
        <ContactTab serviceUserId={serviceUserId} careManager={data.care_team.care_manager} concerns={data.concerns} />
      )}
    </div>
  );
}

export function FamilyPortalPage() {
  const { data: serviceUsers, isLoading } = useFamilyServiceUsers();
  const [selectedId, setSelectedId] = useState<number | null>(null);

  if (isLoading) {
    return (
      <Card>
        <CardBody>Loading…</CardBody>
      </Card>
    );
  }

  if (!serviceUsers || serviceUsers.length === 0) {
    return (
      <EmptyState message="No linked profile yet. Please contact your care provider to set up portal access." />
    );
  }

  if (serviceUsers.length === 1) {
    return <FamilyServiceUserDetail serviceUserId={serviceUsers[0].id} />;
  }

  if (selectedId) {
    return <FamilyServiceUserDetail key={selectedId} serviceUserId={selectedId} onBack={() => setSelectedId(null)} />;
  }

  return <ServiceUserPicker serviceUsers={serviceUsers} onSelect={setSelectedId} />;
}
