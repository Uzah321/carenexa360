import { Camera, FileDown, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";
import { Alert, Button, Modal, StatusBadge } from "../../../design-system";
import { apiClient } from "../../../lib/api-client";
import { apiErrorMessage } from "../../../lib/api-error";
import { useAuth } from "../../../lib/auth-context";
import { formatDate } from "../../../lib/preferences";
import type { ServiceUser, ServiceUserContact } from "../../../lib/types";
import { useRemoveServiceUserPhoto, useUploadServiceUserPhoto } from "../api";
import { ageFrom, conditionsOf, DNAR_LABEL, dnarState, fullName, initials } from "../essentialInfo";
import { printClientProfile } from "../profileExport";

const STATUS_TONE = {
  active: "success",
  inactive: "neutral",
  discharged: "warning",
} as const;

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** How many conditions show before the rest fold into "+N more". */
const VISIBLE_CONDITIONS = 5;

export function ClientAvatar({ serviceUser, size = "md" }: { serviceUser: ServiceUser; size?: "md" | "lg" }) {
  const dimensions = size === "lg" ? "size-40 text-4xl" : "size-16 text-xl";
  return serviceUser.photo_url ? (
    <img src={serviceUser.photo_url} alt={fullName(serviceUser)} className={`${dimensions} rounded-full object-cover ring-2 ring-white`} />
  ) : (
    <span className={`${dimensions} flex items-center justify-center rounded-full bg-tealtint font-display font-bold text-teal`} aria-hidden>
      {initials(serviceUser)}
    </span>
  );
}

/**
 * The top of a client's record: their photo and name, and beside them what
 * anyone must know before doing anything — DNAR, allergies and conditions.
 */
export function ClientProfileHeader({ serviceUser }: { serviceUser: ServiceUser }) {
  const { user } = useAuth();
  const [isPhotoOpen, setIsPhotoOpen] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);

  const name = fullName(serviceUser);
  const age = ageFrom(serviceUser.date_of_birth);
  const dnar = dnarState(serviceUser);
  const conditions = conditionsOf(serviceUser);
  const allergies = serviceUser.allergies ?? [];

  const details = [
    serviceUser.preferred_name ? `Known as ${serviceUser.preferred_name}` : null,
    serviceUser.date_of_birth ? `Born ${formatDate(serviceUser.date_of_birth)}${age !== null ? ` (${age})` : ""}` : null,
    serviceUser.nhs_number ? `NHS ${serviceUser.nhs_number}` : null,
  ].filter(Boolean);

  async function createProfilePdf() {
    setPrintError(null);
    setIsPrinting(true);
    try {
      // Always the latest saved record, not whatever this page loaded earlier.
      const [{ data: fresh }, { data: contacts }] = await Promise.all([
        apiClient.get<{ data: ServiceUser }>(`/service-users/${serviceUser.id}`),
        apiClient.get<{ data: ServiceUserContact[] }>(`/service-users/${serviceUser.id}/contacts`),
      ]);
      await printClientProfile(fresh.data, contacts.data, user?.tenant?.name ?? null);
    } catch (err) {
      setPrintError(apiErrorMessage(err, "Could not create the profile. Please try again."));
    } finally {
      setIsPrinting(false);
    }
  }

  return (
    <div className="sticky top-0 z-10 mb-4 rounded-lg border border-line bg-white px-4 py-4 shadow-sm sm:px-5 print:static print:shadow-none">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center">
        <div className="flex min-w-0 items-center gap-4 xl:w-[30%] xl:shrink-0">
          <button
            type="button"
            onClick={() => setIsPhotoOpen(true)}
            className="group relative shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal focus-visible:ring-offset-2"
            aria-label={serviceUser.photo_url ? "Change profile photo" : "Add a profile photo"}
            title={serviceUser.photo_url ? "Change photo" : "Add photo"}
          >
            <ClientAvatar serviceUser={serviceUser} />
            <span className="absolute -right-0.5 -bottom-0.5 flex size-6 items-center justify-center rounded-full bg-teal text-white ring-2 ring-white transition-transform group-hover:scale-110">
              <Camera className="size-3.5" aria-hidden />
            </span>
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">{name}</h1>
              <StatusBadge label={serviceUser.status} tone={STATUS_TONE[serviceUser.status]} />
            </div>
            {details.length > 0 && <p className="mt-0.5 text-sm text-inksoft">{details.join(" · ")}</p>}
          </div>
        </div>

        <div className="grid min-w-0 flex-1 grid-cols-1 gap-x-6 gap-y-2 rounded-lg border border-coral/30 bg-coraltint/40 p-3 sm:grid-cols-[auto_1fr]">
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-inksoft uppercase">DNAR</p>
            <p
              className={`mt-1 inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-sm font-semibold ${
                dnar === "in_place" ? "bg-coral text-white" : dnar === "not_in_place" ? "bg-white text-ink ring-1 ring-line" : "bg-ambertint text-ink ring-1 ring-amber/40"
              }`}
            >
              {dnar === "in_place" && <TriangleAlert className="size-3.5" aria-hidden />}
              {DNAR_LABEL[dnar]}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-wide text-inksoft uppercase">Allergies</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {allergies.length > 0 ? (
                allergies.map((allergy) => (
                  <span key={allergy} className="rounded-lg bg-coral px-2 py-0.5 text-xs font-semibold text-white">
                    {allergy}
                  </span>
                ))
              ) : serviceUser.no_known_allergies ? (
                <span className="text-sm font-medium text-ink">No known allergies</span>
              ) : (
                <span className="rounded-lg bg-ambertint px-2 py-0.5 text-xs font-semibold text-ink ring-1 ring-amber/40">Not recorded</span>
              )}
            </div>
          </div>
          {/* A row of its own: a list of conditions needs the width. */}
          <div className="min-w-0 sm:col-span-2">
            <p className="text-[11px] font-semibold tracking-wide text-inksoft uppercase">Medical conditions</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {conditions.length === 0 ? (
                <span className="text-sm text-inksoft">None recorded</span>
              ) : (
                <>
                  {conditions.slice(0, VISIBLE_CONDITIONS).map((condition) => (
                    <span key={condition} className="rounded-lg bg-white px-2 py-0.5 text-xs font-medium text-ink ring-1 ring-line">
                      {condition}
                    </span>
                  ))}
                  {conditions.length > VISIBLE_CONDITIONS && (
                    <span className="px-1 py-0.5 text-xs font-medium text-inksoft" title={conditions.slice(VISIBLE_CONDITIONS).join(", ")}>
                      +{conditions.length - VISIBLE_CONDITIONS} more
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button onClick={createProfilePdf} isLoading={isPrinting}>
            <FileDown className="size-4" aria-hidden /> Create Profile PDF
          </Button>
        </div>
      </div>
      {printError && (
        <div className="mt-3">
          <Alert tone="danger">{printError}</Alert>
        </div>
      )}

      {isPhotoOpen && <PhotoModal serviceUser={serviceUser} onClose={() => setIsPhotoOpen(false)} />}
    </div>
  );
}

function PhotoModal({ serviceUser, onClose }: { serviceUser: ServiceUser; onClose: () => void }) {
  const upload = useUploadServiceUserPhoto(serviceUser.id);
  const remove = useRemoveServiceUserPhoto(serviceUser.id);
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File) {
    setError(null);
    if (file.size > MAX_PHOTO_BYTES) {
      setError("That photo is over 5 MB. Please choose a smaller one.");
      return;
    }
    try {
      await upload.mutateAsync(file);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not upload this photo. Please try again."));
    }
  }

  async function handleRemove() {
    setError(null);
    try {
      await remove.mutateAsync();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not remove the photo. Please try again."));
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Profile photo"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      <div className="flex flex-col items-center gap-4">
        <ClientAvatar serviceUser={serviceUser} size="lg" />
        <p className="text-center text-sm text-inksoft">A clear, recent head-and-shoulders photo. JPG, PNG or WebP, up to 5 MB.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => inputRef.current?.click()} isLoading={upload.isPending}>
            {serviceUser.photo_url ? "Change photo" : "Upload photo"}
          </Button>
          {serviceUser.photo_url && (
            <Button variant="danger" onClick={handleRemove} isLoading={remove.isPending}>
              Remove photo
            </Button>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
            e.target.value = "";
          }}
        />
      </div>
    </Modal>
  );
}
