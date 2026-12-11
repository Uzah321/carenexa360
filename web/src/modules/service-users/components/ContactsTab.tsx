import { useState, type FormEvent } from "react";
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FormField,
  Input,
  Modal,
  RowActionsMenu,
  Select,
  StatusBadge,
  Textarea,
  type Column,
} from "../../../design-system";
import { apiErrorMessage } from "../../../lib/api-error";
import {
  CONTACT_TYPE_LABELS,
  LASTING_POWER_OF_ATTORNEY_LABELS,
  SERVICE_USER_CONTACT_TYPES,
  type LastingPowerOfAttorney,
  type ServiceUserContact,
} from "../../../lib/types";
import {
  useCreateServiceUserContact,
  useDeleteServiceUserContact,
  useGrantPortalAccess,
  useServiceUserContacts,
  useUpdateServiceUserContact,
  type CreateContactInput,
} from "../api";

/** Contact types for people around the client, as opposed to professionals and services. */
const PERSONAL_TYPES: ServiceUserContact["type"][] = ["emergency_contact", "next_of_kin", "family", "friend", "legal_representative"];

interface ContactDraft {
  type: ServiceUserContact["type"];
  name: string;
  relationship: string;
  organisation: string;
  phone: string;
  mobile: string;
  email: string;
  address: string;
  notes: string;
  is_emergency_contact: boolean;
  is_key_holder: boolean;
  lasting_power_of_attorney: LastingPowerOfAttorney | "";
}

const EMPTY_DRAFT: ContactDraft = {
  type: "next_of_kin",
  name: "",
  relationship: "",
  organisation: "",
  phone: "",
  mobile: "",
  email: "",
  address: "",
  notes: "",
  is_emergency_contact: false,
  is_key_holder: false,
  lasting_power_of_attorney: "",
};

function draftFrom(contact: ServiceUserContact): ContactDraft {
  return {
    type: contact.type,
    name: contact.name,
    relationship: contact.relationship ?? "",
    organisation: contact.organisation ?? "",
    phone: contact.phone ?? "",
    mobile: contact.mobile ?? "",
    email: contact.email ?? "",
    address: contact.address ?? "",
    notes: contact.notes ?? "",
    is_emergency_contact: contact.is_emergency_contact,
    is_key_holder: contact.is_key_holder,
    lasting_power_of_attorney: contact.lasting_power_of_attorney ?? "",
  };
}

function toInput(draft: ContactDraft): CreateContactInput {
  const blank = (value: string) => (value.trim() === "" ? null : value.trim());
  return {
    type: draft.type,
    name: draft.name.trim(),
    relationship: blank(draft.relationship),
    organisation: blank(draft.organisation),
    phone: blank(draft.phone),
    mobile: blank(draft.mobile),
    email: blank(draft.email),
    address: blank(draft.address),
    notes: blank(draft.notes),
    is_emergency_contact: draft.is_emergency_contact,
    is_key_holder: draft.is_key_holder,
    lasting_power_of_attorney: draft.lasting_power_of_attorney || null,
  };
}

/**
 * Everyone involved with the client: next of kin and family, and the GP,
 * pharmacy, social worker and other professionals. The Overview's GP and
 * pharmacy, and the printable profile's emergency contacts, are read from
 * here so nothing is entered twice.
 */
export function ContactsTab({ serviceUserId }: { serviceUserId: number }) {
  const { data: contacts, isLoading } = useServiceUserContacts(serviceUserId);
  const createContact = useCreateServiceUserContact(serviceUserId);
  const updateContact = useUpdateServiceUserContact(serviceUserId);
  const deleteContact = useDeleteServiceUserContact(serviceUserId);

  const [editing, setEditing] = useState<ServiceUserContact | "new" | null>(null);
  const [draft, setDraft] = useState<ContactDraft>(EMPTY_DRAFT);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ServiceUserContact | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [portalAccessContact, setPortalAccessContact] = useState<ServiceUserContact | null>(null);

  const all = contacts ?? [];
  const personal = all.filter((c) => PERSONAL_TYPES.includes(c.type));
  const professional = all.filter((c) => !PERSONAL_TYPES.includes(c.type));

  function openNew() {
    setDraft(EMPTY_DRAFT);
    setError(null);
    setEditing("new");
  }

  function openEdit(contact: ServiceUserContact) {
    setDraft(draftFrom(contact));
    setError(null);
    setEditing(contact);
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      if (editing === "new") {
        await createContact.mutateAsync(toInput(draft));
      } else if (editing) {
        await updateContact.mutateAsync({ contactId: editing.id, input: toInput(draft) });
      }
      setEditing(null);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save this contact. Please try again."));
    }
  }

  async function handleRemove() {
    if (!removing) return;
    setRemoveError(null);
    try {
      await deleteContact.mutateAsync(removing.id);
      setRemoving(null);
    } catch (err) {
      setRemoveError(apiErrorMessage(err, "Could not remove this contact. Please try again."));
    }
  }

  const columns = (showPortal: boolean): Column<ServiceUserContact>[] => [
    {
      key: "name",
      header: "Name",
      render: (row) => (
        <div>
          <div className="font-medium text-ink">{row.name}</div>
          <div className="text-xs text-inksoft">{[row.relationship, row.organisation].filter(Boolean).join(" · ") || CONTACT_TYPE_LABELS[row.type]}</div>
        </div>
      ),
    },
    { key: "type", header: "Type", render: (row) => CONTACT_TYPE_LABELS[row.type] ?? row.type },
    {
      key: "numbers",
      header: "Phone",
      render: (row) => (
        <div className="text-sm">
          {row.phone && <div>{row.phone}</div>}
          {row.mobile && <div>{row.mobile}</div>}
          {!row.phone && !row.mobile && "—"}
        </div>
      ),
    },
    { key: "email", header: "Email", render: (row) => row.email ?? "—" },
    {
      key: "flags",
      header: "",
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {(row.is_emergency_contact || row.type === "emergency_contact") && <StatusBadge label="Emergency" tone="danger" />}
          {row.is_key_holder && <StatusBadge label="Key holder" tone="info" />}
          {row.lasting_power_of_attorney && <StatusBadge label="LPA" tone="warning" />}
          {showPortal && row.has_portal_access && <StatusBadge label="Portal access" tone="success" />}
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      render: (row) => (
        <RowActionsMenu
          label={`${row.name} actions`}
          actions={[
            { label: "Edit", onClick: () => openEdit(row) },
            { label: "Grant portal access", onClick: () => setPortalAccessContact(row), hidden: !showPortal || row.has_portal_access },
            { label: "Remove", onClick: () => setRemoving(row), tone: "danger" },
          ]}
        />
      ),
    },
  ];

  function section(title: string, rows: ServiceUserContact[], empty: string, showPortal: boolean) {
    return (
      <Card>
        <CardHeader>{title}</CardHeader>
        <CardBody>
          {!isLoading && rows.length === 0 ? (
            <EmptyState message={empty} />
          ) : (
            <DataTable columns={columns(showPortal)} rows={rows} rowKey={(row) => row.id} isLoading={isLoading} />
          )}
        </CardBody>
      </Card>
    );
  }

  const set = (field: keyof ContactDraft) => (e: { target: { value: string } }) => setDraft({ ...draft, [field]: e.target.value });
  const isProfessional = !PERSONAL_TYPES.includes(draft.type);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-inksoft">
          Emergency contacts and next of kin appear on the printable profile; the GP and pharmacy also show on the Overview.
        </p>
        <Button onClick={openNew}>Add contact</Button>
      </div>

      {section("Next of kin, family and friends", personal, "No next of kin or family recorded yet.", true)}
      {section("Professionals and services", professional, "No GP, pharmacy, social worker or other professionals recorded yet.", false)}

      <Modal
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? "Add contact" : "Edit contact"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button form="contact-form" type="submit" isLoading={createContact.isPending || updateContact.isPending}>
              Save
            </Button>
          </>
        }
      >
        <form id="contact-form" onSubmit={handleSave}>
          {error && (
            <div className="mb-4">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Type" htmlFor="contact-type">
              <Select
                id="contact-type"
                required
                value={draft.type}
                onChange={(e) => setDraft({ ...draft, type: e.target.value as ContactDraft["type"] })}
              >
                {SERVICE_USER_CONTACT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {CONTACT_TYPE_LABELS[type]}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Name" htmlFor="contact-name">
              <Input id="contact-name" required value={draft.name} onChange={set("name")} />
            </FormField>
            <FormField label={isProfessional ? "Role" : "Relationship to the client"} htmlFor="contact-relationship">
              <Input
                id="contact-relationship"
                placeholder={isProfessional ? "e.g. Practice manager" : "e.g. Daughter"}
                value={draft.relationship}
                onChange={set("relationship")}
              />
            </FormField>
            <FormField label="Organisation" htmlFor="contact-organisation">
              <Input
                id="contact-organisation"
                placeholder={isProfessional ? "e.g. High Street Surgery" : "Optional"}
                value={draft.organisation}
                onChange={set("organisation")}
              />
            </FormField>
            <FormField label="Phone" htmlFor="contact-phone">
              <Input id="contact-phone" type="tel" value={draft.phone} onChange={set("phone")} />
            </FormField>
            <FormField label="Mobile" htmlFor="contact-mobile">
              <Input id="contact-mobile" type="tel" value={draft.mobile} onChange={set("mobile")} />
            </FormField>
          </div>
          <FormField label="Email" htmlFor="contact-email">
            <Input id="contact-email" type="email" value={draft.email} onChange={set("email")} />
          </FormField>
          <FormField label="Address" htmlFor="contact-address">
            <Textarea id="contact-address" value={draft.address} onChange={set("address")} />
          </FormField>
          <div className="mb-4 space-y-2">
            <Checkbox
              id="contact-emergency"
              label="Emergency contact — call them in an emergency"
              checked={draft.is_emergency_contact || draft.type === "emergency_contact"}
              disabled={draft.type === "emergency_contact"}
              onChange={(e) => setDraft({ ...draft, is_emergency_contact: e.target.checked })}
            />
            <Checkbox
              id="contact-key-holder"
              label="Key holder"
              checked={draft.is_key_holder}
              onChange={(e) => setDraft({ ...draft, is_key_holder: e.target.checked })}
            />
          </div>
          <FormField label="Lasting power of attorney" htmlFor="contact-lpa">
            <Select
              id="contact-lpa"
              value={draft.lasting_power_of_attorney}
              onChange={(e) => setDraft({ ...draft, lasting_power_of_attorney: e.target.value as ContactDraft["lasting_power_of_attorney"] })}
            >
              <option value="">None</option>
              {(Object.keys(LASTING_POWER_OF_ATTORNEY_LABELS) as LastingPowerOfAttorney[]).map((key) => (
                <option key={key} value={key}>
                  {LASTING_POWER_OF_ATTORNEY_LABELS[key]}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Notes" htmlFor="contact-notes">
            <Textarea
              id="contact-notes"
              placeholder="Best times to call, opening hours, anything else useful"
              value={draft.notes}
              onChange={set("notes")}
            />
          </FormField>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(removing)}
        title="Remove contact"
        message={removing ? `Remove ${removing.name} from this client's contacts?` : ""}
        confirmLabel="Remove"
        tone="danger"
        isLoading={deleteContact.isPending}
        error={removeError}
        onConfirm={handleRemove}
        onCancel={() => {
          setRemoving(null);
          setRemoveError(null);
        }}
      />

      {portalAccessContact && (
        <GrantPortalAccessModal serviceUserId={serviceUserId} contact={portalAccessContact} onClose={() => setPortalAccessContact(null)} />
      )}
    </div>
  );
}

function GrantPortalAccessModal({
  serviceUserId,
  contact,
  onClose,
}: {
  serviceUserId: number;
  contact: ServiceUserContact;
  onClose: () => void;
}) {
  const grantPortalAccess = useGrantPortalAccess(serviceUserId);
  const [email, setEmail] = useState(contact.email ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await grantPortalAccess.mutateAsync({ contactId: contact.id, email, password });
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not grant portal access. Please try again."));
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Grant Portal Access — ${contact.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button form="grant-portal-access-form" type="submit" isLoading={grantPortalAccess.isPending}>
            Grant Access
          </Button>
        </>
      }
    >
      <form id="grant-portal-access-form" onSubmit={handleSubmit}>
        {error && (
          <div className="mb-4">
            <Alert tone="danger">{error}</Alert>
          </div>
        )}
        <FormField label="Email" htmlFor="portal-access-email">
          <Input id="portal-access-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </FormField>
        <FormField label="Temporary password" htmlFor="portal-access-password">
          <Input
            id="portal-access-password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </FormField>
      </form>
    </Modal>
  );
}
