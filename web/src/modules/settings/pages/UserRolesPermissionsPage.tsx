import { useState, type FormEvent } from "react";
import {
  Alert,
  Button,
  Card,
  CardBody,
  ConfirmDialog,
  DataTable,
  FormField,
  Input,
  Modal,
  PageHeader,
  RowActionsMenu,
  StatusBadge,
  type Column,
  type RowAction,
} from "../../../design-system";
import { useAuth } from "../../../lib/auth-context";
import { apiErrorMessage } from "../../../lib/api-error";
import { ACCESS, CARER_DOMESTIC, FAMILY_MEMBER } from "../../../lib/access";
import type { UserRoleAssignment } from "../../../lib/types";
import { ClientPicker } from "../../identity/components/ClientPicker";
import { RoleBadges, RolePicker } from "../../identity/components/RolePicker";
import {
  useCreateUserRole,
  useDeleteUser,
  useSetUserActive,
  useUpdateUserRole,
  useUserRoles,
  type CreateUserInput,
} from "../../identity/api";

const EMPTY_NEW_USER: CreateUserInput = { name: "", email: "", password: "", roles: [CARER_DOMESTIC], service_user_ids: [] };

/** A family login needs at least one client; staff roles don't use the list. */
function isComplete(roles: readonly string[], clientIds: readonly number[]): boolean {
  if (roles.length === 0) return false;
  return !roles.includes(FAMILY_MEMBER) || clientIds.length > 0;
}

function NewUserModal({ onClose }: { onClose: () => void }) {
  const createUser = useCreateUserRole();
  const [form, setForm] = useState<CreateUserInput>(EMPTY_NEW_USER);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const isFamily = form.roles.includes(FAMILY_MEMBER);
      await createUser.mutateAsync({ ...form, service_user_ids: isFamily ? form.service_user_ids : undefined });
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not create this user. Please try again."));
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="New User"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            form="new-user-form"
            type="submit"
            isLoading={createUser.isPending}
            disabled={!isComplete(form.roles, form.service_user_ids ?? [])}
          >
            Create
          </Button>
        </>
      }
    >
      <form id="new-user-form" onSubmit={handleSubmit}>
        {error && (
          <div className="mb-4">
            <Alert tone="danger">{error}</Alert>
          </div>
        )}
        <FormField label="Name" htmlFor="new-user-name">
          <Input
            id="new-user-name"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </FormField>
        <FormField label="Email" htmlFor="new-user-email">
          <Input
            id="new-user-email"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </FormField>
        <FormField label="Temporary password" htmlFor="new-user-password">
          <Input
            id="new-user-password"
            type="text"
            required
            minLength={8}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
        </FormField>
        <RolePicker
          idPrefix="new-user-role"
          value={form.roles}
          onChange={(roles) => setForm({ ...form, roles })}
          allowFamily
        />
        {form.roles.includes(FAMILY_MEMBER) && (
          <ClientPicker
            idPrefix="new-user"
            value={form.service_user_ids ?? []}
            onChange={(service_user_ids) => setForm({ ...form, service_user_ids })}
          />
        )}
      </form>
    </Modal>
  );
}

function ChangeRoleModal({
  target,
  onClose,
}: {
  target: UserRoleAssignment;
  onClose: () => void;
}) {
  const updateRole = useUpdateUserRole();
  const [roles, setRoles] = useState<string[]>(target.roles);
  const [clientIds, setClientIds] = useState<number[]>((target.clients ?? []).map((c) => c.id));
  const [error, setError] = useState<string | null>(null);
  // Set when the server says this person still has visits to do: saving
  // again confirms they should be unassigned.
  const [visitsToUnassign, setVisitsToUnassign] = useState<string | null>(null);

  const wasFamily = target.roles.includes(FAMILY_MEMBER);
  const isFamily = roles.includes(FAMILY_MEMBER);

  async function handleSubmit() {
    setError(null);
    try {
      await updateRole.mutateAsync({
        id: target.id,
        roles,
        service_user_ids: isFamily ? clientIds : undefined,
        unassign_upcoming: visitsToUnassign !== null || undefined,
      });
      onClose();
    } catch (err) {
      const response = (err as { response?: { status?: number; data?: { message?: string } } }).response;
      if (response?.status === 409) {
        setVisitsToUnassign(response.data?.message ?? "Their upcoming visits will be unassigned.");
        return;
      }
      setError(apiErrorMessage(err, "Could not change these roles. Please try again."));
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Change roles — ${target.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} isLoading={updateRole.isPending} disabled={!isComplete(roles, clientIds)}>
            {visitsToUnassign ? "Unassign visits and switch" : "Save"}
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      {visitsToUnassign && (
        <div className="mb-4">
          <Alert tone="warning">{visitsToUnassign} Check the Schedule afterwards.</Alert>
        </div>
      )}
      {isFamily !== wasFamily && (
        <p className="mb-3 text-sm text-inksoft">
          {isFamily
            ? `${target.name} will stop being staff: they'll be signed out, taken off the Staff list and duty, and only see the family portal. Their staff file is kept, so you can switch them back.`
            : `${target.name} will become staff again and lose family portal access. They'll be signed out so they come back to the staff app.`}
        </p>
      )}
      <RolePicker
        idPrefix="change-roles"
        value={roles}
        onChange={(next) => {
          setRoles(next);
          setVisitsToUnassign(null);
        }}
        allowFamily
      />
      {isFamily && <ClientPicker idPrefix="change-roles" value={clientIds} onChange={setClientIds} known={target.clients} />}
    </Modal>
  );
}

export function UserRolesPermissionsPage() {
  const { user, hasAnyRole } = useAuth();
  const isAuthorized = hasAnyRole(ACCESS.ADMINISTRATION);
  const { data: users, isLoading } = useUserRoles();
  const [editTarget, setEditTarget] = useState<UserRoleAssignment | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const setUserActive = useSetUserActive();
  const deleteUser = useDeleteUser();
  const [pendingAction, setPendingAction] = useState<{ kind: "deactivate" | "delete"; target: UserRoleAssignment } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function handleConfirmAction() {
    if (!pendingAction) return;
    setActionError(null);
    const { kind, target } = pendingAction;
    try {
      if (kind === "delete") {
        await deleteUser.mutateAsync(target.id);
      } else {
        await setUserActive.mutateAsync({ id: target.id, active: false });
      }
      setPendingAction(null);
    } catch (err) {
      setActionError(apiErrorMessage(err, `Could not ${kind} this account. Please try again.`));
    }
  }

  if (!isAuthorized) {
    return (
      <Card>
        <CardBody>
          <Alert tone="danger">You don't have permission to manage user roles.</Alert>
        </CardBody>
      </Card>
    );
  }

  const columns: Column<UserRoleAssignment>[] = [
    { key: "name", header: "Name", render: (row) => row.name },
    { key: "email", header: "Email", render: (row) => row.email },
    { key: "job_title", header: "Job Title", render: (row) => row.job_title ?? "—" },
    {
      key: "roles",
      header: "Roles",
      render: (row) => (
        <>
          <RoleBadges roles={row.roles} />
          {row.clients && (
            <p className="mt-1 text-xs text-inksoft">
              {row.clients.length > 0 ? `Sees ${row.clients.map((c) => c.name).join(", ")}` : "Not linked to any client"}
            </p>
          )}
        </>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <StatusBadge label={row.status} tone={row.status === "inactive" ? "neutral" : "success"} />
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => {
        // You can't lock yourself out — the API refuses it as well.
        const isSelf = row.id === user?.id;
        const actions: RowAction[] = [
          {
            label: "Change roles",
            onClick: () => setEditTarget(row),
            hidden: isSelf,
          },
          {
            label: "Reactivate",
            onClick: () => setUserActive.mutate({ id: row.id, active: true }),
            hidden: row.status !== "inactive",
          },
          {
            label: "Deactivate",
            tone: "danger",
            onClick: () => setPendingAction({ kind: "deactivate", target: row }),
            hidden: isSelf || row.status === "inactive",
          },
          {
            label: "Delete",
            tone: "danger",
            onClick: () => setPendingAction({ kind: "delete", target: row }),
            hidden: isSelf,
          },
        ];
        return <RowActionsMenu actions={actions} label={`${row.name} actions`} />;
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="User Roles & Permissions"
        description="What each person can see and do is all of their roles combined. Relatives get the Family Member role and only see the clients you choose. Nobody can change their own roles."
        actions={<Button onClick={() => setIsCreateOpen(true)}>New User</Button>}
      />

      <DataTable columns={columns} rows={users ?? []} rowKey={(row) => row.id} isLoading={isLoading} />

      {editTarget && <ChangeRoleModal target={editTarget} onClose={() => setEditTarget(null)} />}
      {isCreateOpen && <NewUserModal onClose={() => setIsCreateOpen(false)} />}

      <ConfirmDialog
        isOpen={Boolean(pendingAction)}
        title={pendingAction?.kind === "delete" ? "Delete account" : "Deactivate account"}
        message={
          pendingAction?.kind === "delete"
            ? `Permanently delete ${pendingAction.target.name}'s account? They'll be signed out and removed from the system, along with their HR documents. Care records they wrote are kept. This cannot be undone.`
            : `Deactivate ${pendingAction?.target.name}? They'll be signed out and won't be able to log in until reactivated.`
        }
        confirmLabel={pendingAction?.kind === "delete" ? "Delete permanently" : "Deactivate"}
        tone="danger"
        isLoading={setUserActive.isPending || deleteUser.isPending}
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
