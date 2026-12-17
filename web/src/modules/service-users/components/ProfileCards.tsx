import type { FormEvent, ReactNode } from "react";
import { Alert, Button, Card, CardBody, CardHeader, Modal } from "../../../design-system";

/** A short value on one line: label on the left, value on the right. */
export function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line py-2 text-sm last:border-0">
      <dt className="shrink-0 text-inksoft">{label}</dt>
      <dd className="text-right font-medium text-ink">{value === null || value === undefined || value === "" ? "—" : value}</dd>
    </div>
  );
}

/** A value that can run to a paragraph: label above, text below with its line breaks kept. */
export function TextBlock({ label, value, empty = "Not recorded" }: { label: string; value: string | null | undefined; empty?: string }) {
  return (
    <div className="border-b border-line py-2.5 last:border-0">
      <dt className="mb-0.5 text-sm text-inksoft">{label}</dt>
      <dd className={`text-sm whitespace-pre-line ${value ? "text-ink" : "text-inksoft italic"}`}>{value || empty}</dd>
    </div>
  );
}

/**
 * A Card with an Edit button that opens a Modal form — the shape every
 * Overview section shares, so a save always follows the same pattern: local
 * draft state, PATCH, close on success.
 */
export function EditableCard({
  title,
  subtitle,
  formId,
  isOpen,
  onOpenChange,
  isSaving,
  error,
  onSubmit,
  children,
  form,
  headerExtra,
  className = "",
  canEdit = true,
  size,
}: {
  title: string;
  subtitle?: string;
  formId: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  isSaving: boolean;
  error: string | null;
  onSubmit: (event: FormEvent) => void;
  children: ReactNode;
  form: ReactNode;
  headerExtra?: ReactNode;
  className?: string;
  canEdit?: boolean;
  size?: "default" | "wide";
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div>
            <span>{title}</span>
            {subtitle && <p className="mt-0.5 text-xs font-normal text-inksoft">{subtitle}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerExtra}
            {canEdit && (
              <Button variant="secondary" className="px-3 py-1.5" onClick={() => onOpenChange(true)}>
                Edit
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardBody>{children}</CardBody>

      <Modal
        isOpen={isOpen}
        onClose={() => onOpenChange(false)}
        size={size}
        title={`Edit ${title}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button form={formId} type="submit" isLoading={isSaving}>
              Save
            </Button>
          </>
        }
      >
        <form id={formId} onSubmit={onSubmit}>
          {error && (
            <div className="mb-4">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}
          {form}
        </form>
      </Modal>
    </Card>
  );
}
