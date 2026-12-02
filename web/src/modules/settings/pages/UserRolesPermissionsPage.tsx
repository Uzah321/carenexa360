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
import { ACCESS, CARER_DOMESTIC } from "../../../lib/access";
import type { UserRoleAssignment } from "../../../lib/types";
import { RoleBadges, RolePicker } from "../../identity/components/RolePicker";
import {
  useCreateUserRole,
  useDeleteUser,
  useSetUserActive,
  useUpdateUserRole,
  useUserRoles,
  type CreateUserInput,
} from "../../identity/api";

const EMPTY_NEW_USER: CreateUserInput = { name: "", email: "", password: "", roles: [CARER_DOMESTIC] };

function NewUserModal({ onClose }: { onClose: () => void }) {
  const createUser = useCreateUserRole();
  const [form, setForm] = useState<CreateUserInput>(EMPTY_NEW_USER);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await createUser.mutateAsync(form);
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
          <Button form="new-user-form" type="submit" isLoading={createUser.isPending} disabled={form.roles.length === 0}>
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
        <RolePicker idPrefix="new-user-role" value={form.roles} onChange={(roles) => setForm({ ...form, roles })} />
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
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    setError(null);
    try {
      await updateRole.mutateAsync({ id: target.id, roles });
      onClose();
    } catch (err) {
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
          <Button onClick={handleSubmit} isLoading={updateRole.isPending} disabled={roles.length === 0}>
            Save
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      <RolePicker idPrefix="change-roles" value={roles} onChange={setRoles} />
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
      render: (row) => <RoleBadges roles={row.roles} />,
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
        description="What each person can see and do is all of their roles combined. Nobody can change their own roles."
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
