import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Button,
  ConfirmDialog,
  DataTable,
  FilterBar,
  FormField,
  Input,
  PageHeader,
  Pagination,
  RowActionsMenu,
  Select,
  StatusBadge,
  type Column,
} from "../../../design-system";
import { ACCESS } from "../../../lib/access";
import { apiErrorMessage } from "../../../lib/api-error";
import { useAuth } from "../../../lib/auth-context";
import {
  useDeleteServiceUser,
  useServiceUsers,
  useSetServiceUserActive,
  useUpdateServiceUserStatus,
} from "../api";
import { type ServiceUser } from "../../../lib/types";
import { ServiceUserFormModal } from "../components/ServiceUserFormModal";

const STATUS_TONE: Record<ServiceUser["status"], "success" | "warning" | "neutral"> = {
  active: "success",
  inactive: "neutral",
  discharged: "warning",
};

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
  const [editingServiceUser, setEditingServiceUser] = useState<ServiceUser | null>(null);

  // Deactivating and deleting a client is an Administrator
  // decision — the API enforces it; this just hides what they can't use.
  const { hasAnyRole } = useAuth();
  const isAdmin = hasAnyRole(ACCESS.ADMINISTRATION);
  const [pendingAction, setPendingAction] = useState<{ kind: "deactivate" | "delete"; serviceUser: ServiceUser } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const deleteServiceUser = useDeleteServiceUser();
  const setServiceUserActive = useSetServiceUserActive();
  const updateStatus = useUpdateServiceUserStatus();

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
            { label: "Edit", onClick: () => setEditingServiceUser(row) },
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

      {isCreateOpen && <ServiceUserFormModal onClose={() => setIsCreateOpen(false)} />}
      {editingServiceUser && <ServiceUserFormModal serviceUser={editingServiceUser} onClose={() => setEditingServiceUser(null)} />}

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
