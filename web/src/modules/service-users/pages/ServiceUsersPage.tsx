import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  Alert,
  Button,
  ConfirmDialog,
  DataTable,
  FileUpload,
  FilterBar,
  FormField,
  Input,
  Modal,
  PageHeader,
  Pagination,
  RowActionsMenu,
  Select,
  StatusBadge,
  Textarea,
  type Column,
} from "../../../design-system";
import { ACCESS } from "../../../lib/access";
import { apiErrorMessage } from "../../../lib/api-error";
import { useAuth } from "../../../lib/auth-context";
import { uploadServiceUserDocument } from "../../documents/api";
import {
  useCreateServiceUser,
  useDeleteServiceUser,
  useServiceUsers,
  useSetServiceUserActive,
  useUpdateServiceUser,
  useUpdateServiceUserStatus,
  type ServiceUserInput,
} from "../api";
import { type ServiceUser } from "../../../lib/types";
import { LocationSelect } from "../../organization/components/LocationSelect";

const HOSPITAL_RECORD_CATEGORY = "Hospital Record";

const STATUS_TONE: Record<ServiceUser["status"], "success" | "warning" | "neutral"> = {
  active: "success",
  inactive: "neutral",
  discharged: "warning",
};

const EMPTY_FORM: ServiceUserInput = {
  first_name: "",
  last_name: "",
  preferred_name: "",
  date_of_birth: "",
  nhs_number: "",
  branch_id: null,
  referring_hospital: "",
  hospital_record_number: "",
  discharge_date: "",
  discharge_summary: "",
};

function serviceUserToForm(serviceUser: ServiceUser): ServiceUserInput {
  return {
    first_name: serviceUser.first_name,
    last_name: serviceUser.last_name,
    preferred_name: serviceUser.preferred_name ?? "",
    date_of_birth: serviceUser.date_of_birth ?? "",
    nhs_number: serviceUser.nhs_number ?? "",
    branch_id: serviceUser.branch_id,
    gender: serviceUser.gender ?? "",
    phone: serviceUser.phone ?? "",
    address: serviceUser.address ?? "",
    funding_source: serviceUser.funding_source ?? "",
    status: serviceUser.status,
    referring_hospital: serviceUser.referring_hospital ?? "",
    hospital_record_number: serviceUser.hospital_record_number ?? "",
    discharge_date: serviceUser.discharge_date ?? "",
    discharge_summary: serviceUser.discharge_summary ?? "",
  };
}

export function ServiceUsersPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const { data, isLoading } = useServiceUsers(page, { search, status });

  // Changing a filter has to reset to page 1 — staying on page 3 of the old,
  // wider result set otherwise shows an empty table for a search that matched.
  function applyFilter(apply: () => void) {
    apply();
    setPage(1);
  }
  const createServiceUser = useCreateServiceUser();
  const [form, setForm] = useState<ServiceUserInput>(EMPTY_FORM);
  const [createError, setCreateError] = useState<string | null>(null);
  const [pendingHospitalFile, setPendingHospitalFile] = useState<File | null>(null);
  const [isAttachingFile, setIsAttachingFile] = useState(false);

  const [editingServiceUser, setEditingServiceUser] = useState<ServiceUser | null>(null);
  const [editForm, setEditForm] = useState<ServiceUserInput>(EMPTY_FORM);
  const [editError, setEditError] = useState<string | null>(null);
  const updateServiceUser = useUpdateServiceUser(editingServiceUser?.id ?? 0);

  // Deactivating and deleting a client is an Administrator
  // decision — the API enforces it; this just hides what they can't use.
  const { hasAnyRole } = useAuth();
  const isAdmin = hasAnyRole(ACCESS.ADMINISTRATION);
  const [pendingAction, setPendingAction] = useState<{ kind: "deactivate" | "delete"; serviceUser: ServiceUser } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const deleteServiceUser = useDeleteServiceUser();
  const setServiceUserActive = useSetServiceUserActive();
  const updateStatus = useUpdateServiceUserStatus();

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setCreateError(null);
    let created: ServiceUser;
    try {
      created = await createServiceUser.mutateAsync(form);
    } catch (err) {
      setCreateError(apiErrorMessage(err, "Could not create this service user. Please try again."));
      return;
    }

    // The service user is already saved at this point — a failure from here
    // on is just the attachment, not the record itself, so it keeps the
    // modal open with its own message rather than reporting the whole
    // create as failed.
    if (pendingHospitalFile) {
      setIsAttachingFile(true);
      try {
        await uploadServiceUserDocument(created.id, {
          file: pendingHospitalFile,
          category: HOSPITAL_RECORD_CATEGORY,
        });
      } catch (err) {
        setCreateError(
          apiErrorMessage(
            err,
            `${created.first_name} ${created.last_name} was created, but the attached file failed to upload. You can attach it from their profile page instead.`,
          ),
        );
        setIsAttachingFile(false);
        return;
      }
      setIsAttachingFile(false);
    }

    setIsCreateOpen(false);
    setForm(EMPTY_FORM);
    setPendingHospitalFile(null);
  }

  function openEdit(serviceUser: ServiceUser) {
    setEditingServiceUser(serviceUser);
    setEditForm(serviceUserToForm(serviceUser));
    setEditError(null);
  }

  async function handleEdit(event: FormEvent) {
    event.preventDefault();
    setEditError(null);
    try {
      await updateServiceUser.mutateAsync(editForm);
      setEditingServiceUser(null);
    } catch (err) {
      setEditError(apiErrorMessage(err, "Could not save these changes. Please try again."));
    }
  }

  async function handleConfirmAction() {
    if (!pendingAction) return;
    setActionError(null);
    const { kind, serviceUser } = pendingAction;
    try {
      if (kind === "delete") {
        await deleteServiceUser.mutateAsync(serviceUser.id);
      } else {
        await setServiceUserActive.mutateAsync({ id: serviceUser.id, active: false });
      }
      setPendingAction(null);
    } catch (err) {
      setActionError(apiErrorMessage(err, `Could not ${kind} this service user. Please try again.`));
    }
  }

  const columns: Column<ServiceUser>[] = [
    {
      key: "name",
      header: "Name",
      render: (row) => (
        <Link
          to={`/service-users/${row.id}`}
          className="font-medium text-teal hover:text-teal/90"
        >
          {row.first_name} {row.last_name}
        </Link>
      ),
    },
    {
      key: "dob",
      header: "Date of Birth",
      render: (row) => row.date_of_birth ?? "—",
    },
    { key: "funding_source", header: "Funding", render: (row) => row.funding_source ?? "—" },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusBadge label={row.status} tone={STATUS_TONE[row.status]} />,
    },
    {
      key: "actions",
      header: "",
      className: "w-12 text-right",
      render: (row) => (
        <RowActionsMenu
          actions={[
            { label: "Edit", onClick: () => openEdit(row) },
            {
              label: "Mark as active",
              onClick: () => updateStatus.mutate({ id: row.id, status: "active" }),
              hidden: row.status === "active" || (isAdmin && row.status === "inactive"),
            },
            {
              label: "Mark as discharged",
              onClick: () => updateStatus.mutate({ id: row.id, status: "discharged" }),
              hidden: row.status === "discharged",
            },
            {
              label: "Reactivate",
              onClick: () => setServiceUserActive.mutate({ id: row.id, active: true }),
              hidden: !isAdmin || row.status !== "inactive",
            },
            {
              label: "Deactivate",
              tone: "danger",
              onClick: () => setPendingAction({ kind: "deactivate", serviceUser: row }),
              hidden: !isAdmin || row.status === "inactive",
            },
            {
              label: "Delete",
              tone: "danger",
              onClick: () => setPendingAction({ kind: "delete", serviceUser: row }),
              hidden: !isAdmin,
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Service Users"
        description="People receiving care under your organization."
        actions={<Button onClick={() => setIsCreateOpen(true)}>New Service User</Button>}
      />

      <FilterBar>
        <FormField label="Search" htmlFor="filter-search">
          <Input
            id="filter-search"
            type="search"
            placeholder="Name"
            value={search}
            onChange={(e) => applyFilter(() => setSearch(e.target.value))}
          />
        </FormField>
        <FormField label="Status" htmlFor="filter-status">
          <Select
            id="filter-status"
            value={status}
            onChange={(e) => applyFilter(() => setStatus(e.target.value))}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="discharged">Discharged</option>
          </Select>
        </FormField>
      </FilterBar>

      <DataTable columns={columns} rows={data?.data ?? []} rowKey={(row) => row.id} isLoading={isLoading} />

      {data && (
        <Pagination
          currentPage={data.meta.current_page}
          lastPage={data.meta.last_page}
          onPageChange={setPage}
        />
      )}

      <Modal
        isOpen={isCreateOpen}
        onClose={() => {
          setIsCreateOpen(false);
          setCreateError(null);
          setPendingHospitalFile(null);
        }}
        title="New Service User"
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              form="create-service-user-form"
              type="submit"
              isLoading={createServiceUser.isPending || isAttachingFile}
            >
              Create
            </Button>
          </>
        }
      >
        <form id="create-service-user-form" onSubmit={handleCreate}>
          {createError && (
            <div className="mb-4">
              <Alert tone="danger">{createError}</Alert>
            </div>
          )}
          <FormField label="First name" htmlFor="first_name">
            <Input
              id="first_name"
              required
              value={form.first_name}
              onChange={(e) => setForm({ ...form, first_name: e.target.value })}
            />
          </FormField>
          <FormField label="Last name" htmlFor="last_name">
            <Input
              id="last_name"
              required
              value={form.last_name}
              onChange={(e) => setForm({ ...form, last_name: e.target.value })}
            />
          </FormField>
          <FormField label="Preferred name" htmlFor="preferred_name">
            <Input
              id="preferred_name"
              value={form.preferred_name ?? ""}
              onChange={(e) => setForm({ ...form, preferred_name: e.target.value })}
            />
          </FormField>
          <FormField label="Location" htmlFor="client-location">
            <LocationSelect id="client-location" value={form.branch_id} onChange={(branch_id) => setForm({ ...form, branch_id })} />
          </FormField>
          <FormField label="Date of birth" htmlFor="date_of_birth">
            <Input
              id="date_of_birth"
              type="date"
              value={form.date_of_birth ?? ""}
              onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
            />
          </FormField>
          <FormField label="NHS number" htmlFor="nhs_number">
            <Input
              id="nhs_number"
              placeholder="e.g. 462 423 5614"
              value={form.nhs_number ?? ""}
              onChange={(e) => setForm({ ...form, nhs_number: e.target.value })}
            />
          </FormField>

          <h3 className="mb-2 mt-5 text-sm font-semibold text-ink">Hospital Records</h3>
          <p className="mb-3 text-xs text-inksoft">
            Where they're coming from, so care can pick up from the right starting point.
          </p>
          <FormField label="Referring hospital" htmlFor="referring_hospital">
            <Input
              id="referring_hospital"
              value={form.referring_hospital ?? ""}
              onChange={(e) => setForm({ ...form, referring_hospital: e.target.value })}
            />
          </FormField>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Hospital record number" htmlFor="hospital_record_number">
              <Input
                id="hospital_record_number"
                value={form.hospital_record_number ?? ""}
                onChange={(e) => setForm({ ...form, hospital_record_number: e.target.value })}
              />
            </FormField>
            <FormField label="Discharge date" htmlFor="discharge_date">
              <Input
                id="discharge_date"
                type="date"
                value={form.discharge_date ?? ""}
                onChange={(e) => setForm({ ...form, discharge_date: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Discharge summary" htmlFor="discharge_summary">
            <Textarea
              id="discharge_summary"
              rows={3}
              placeholder="Diagnosis, treatment, and condition at discharge — what the care team should know before the first visit."
              value={form.discharge_summary ?? ""}
              onChange={(e) => setForm({ ...form, discharge_summary: e.target.value })}
            />
          </FormField>
          <FormField label="Discharge letter or scan (optional)" htmlFor="hospital-file">
            <FileUpload accept="application/pdf,image/*" onSelect={setPendingHospitalFile} />
          </FormField>
          <p className="-mt-3 text-xs text-inksoft">PDF or image (photo/scan) of the hospital discharge paperwork.</p>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(editingServiceUser)}
        onClose={() => {
          setEditingServiceUser(null);
          setEditError(null);
        }}
        title="Edit Service User"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditingServiceUser(null)}>
              Cancel
            </Button>
            <Button form="edit-service-user-form" type="submit" isLoading={updateServiceUser.isPending}>
              Save
            </Button>
          </>
        }
      >
        <form id="edit-service-user-form" onSubmit={handleEdit}>
          {editError && (
            <div className="mb-4">
              <Alert tone="danger">{editError}</Alert>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="First name" htmlFor="edit-first-name">
              <Input
                id="edit-first-name"
                required
                value={editForm.first_name}
                onChange={(e) => setEditForm({ ...editForm, first_name: e.target.value })}
              />
            </FormField>
            <FormField label="Last name" htmlFor="edit-last-name">
              <Input
                id="edit-last-name"
                required
                value={editForm.last_name}
                onChange={(e) => setEditForm({ ...editForm, last_name: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Preferred name" htmlFor="edit-preferred-name">
            <Input
              id="edit-preferred-name"
              value={editForm.preferred_name ?? ""}
              onChange={(e) => setEditForm({ ...editForm, preferred_name: e.target.value })}
            />
          </FormField>
          <FormField label="Location" htmlFor="edit-client-location">
            <LocationSelect
              id="edit-client-location"
              value={editForm.branch_id}
              onChange={(branch_id) => setEditForm({ ...editForm, branch_id })}
            />
          </FormField>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Date of birth" htmlFor="edit-dob">
              <Input
                id="edit-dob"
                type="date"
                value={editForm.date_of_birth ?? ""}
                onChange={(e) => setEditForm({ ...editForm, date_of_birth: e.target.value })}
              />
            </FormField>
            <FormField label="Gender" htmlFor="edit-gender">
              <Input
                id="edit-gender"
                value={editForm.gender ?? ""}
                onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Phone" htmlFor="edit-phone">
            <Input
              id="edit-phone"
              value={editForm.phone ?? ""}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
            />
          </FormField>
          <FormField label="Address" htmlFor="edit-address">
            <Input
              id="edit-address"
              value={editForm.address ?? ""}
              onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
            />
          </FormField>
          <FormField label="Funding source" htmlFor="edit-funding-source">
            <Input
              id="edit-funding-source"
              value={editForm.funding_source ?? ""}
              onChange={(e) => setEditForm({ ...editForm, funding_source: e.target.value })}
            />
          </FormField>
          <FormField label="Status" htmlFor="edit-status">
            <Select
              id="edit-status"
              value={editForm.status}
              onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="discharged">Discharged</option>
            </Select>
          </FormField>

          <h3 className="mb-2 mt-5 text-sm font-semibold text-ink">Hospital Records</h3>
          <FormField label="Referring hospital" htmlFor="edit-referring-hospital">
            <Input
              id="edit-referring-hospital"
              value={editForm.referring_hospital ?? ""}
              onChange={(e) => setEditForm({ ...editForm, referring_hospital: e.target.value })}
            />
          </FormField>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Hospital record number" htmlFor="edit-hospital-record-number">
              <Input
                id="edit-hospital-record-number"
                value={editForm.hospital_record_number ?? ""}
                onChange={(e) => setEditForm({ ...editForm, hospital_record_number: e.target.value })}
              />
            </FormField>
            <FormField label="Discharge date" htmlFor="edit-discharge-date">
              <Input
                id="edit-discharge-date"
                type="date"
                value={editForm.discharge_date ?? ""}
                onChange={(e) => setEditForm({ ...editForm, discharge_date: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Discharge summary" htmlFor="edit-discharge-summary">
            <Textarea
              id="edit-discharge-summary"
              rows={3}
              value={editForm.discharge_summary ?? ""}
              onChange={(e) => setEditForm({ ...editForm, discharge_summary: e.target.value })}
            />
          </FormField>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(pendingAction)}
        title={pendingAction?.kind === "delete" ? "Delete service user" : "Deactivate service user"}
        message={
          pendingAction?.kind === "delete"
            ? `Permanently delete ${pendingAction.serviceUser.first_name} ${pendingAction.serviceUser.last_name}? Their care plans, notes, medication records, visits and documents will be deleted too. This cannot be undone.`
            : `Deactivate ${pendingAction?.serviceUser.first_name} ${pendingAction?.serviceUser.last_name}? They'll be marked inactive and their records kept. You can reactivate them at any time.`
        }
        confirmLabel={pendingAction?.kind === "delete" ? "Delete permanently" : "Deactivate"}
        tone="danger"
        isLoading={deleteServiceUser.isPending || setServiceUserActive.isPending}
        error={actionError}
        onConfirm={handleConfirmAction}
        onCancel={() => {
          setPendingAction(null);
          setActionError(null);
        }}
      />
    </div>
  );
}
