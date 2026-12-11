import { Keyboard, Mic, Square, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  FormField,
  Input,
  Select,
  StatusBadge,
  Textarea,
} from "../../../design-system";
import { ACCESS } from "../../../lib/access";
import { apiErrorMessage } from "../../../lib/api-error";
import { useAuth } from "../../../lib/auth-context";
import { formatDateTime } from "../../../lib/preferences";
import { CARE_NOTE_CATEGORIES, CARE_NOTE_CATEGORY_LABELS, type CareNote, type CareNoteCategory } from "../../../lib/types";
import {
  careNoteAudioUrl,
  useDeleteCareNote,
  useRecordCareNote,
  useServiceUserCareNotes,
  useWriteCareNote,
} from "../../care-notes/api";

const PREFERRED_MIME_TYPES = ["audio/webm", "audio/mp4", "audio/ogg"];

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return PREFERRED_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/**
 * The client's communication log: phone calls, messages from family,
 * handovers and anything else worth passing on. Typed, or recorded as a
 * voice note.
 */
export function CommunicationTab({ serviceUserId }: { serviceUserId: number }) {
  const { user, hasAnyRole } = useAuth();
  const { data: notes, isLoading } = useServiceUserCareNotes(serviceUserId);
  const deleteNote = useDeleteCareNote(serviceUserId);
  const [mode, setMode] = useState<"write" | "record">("write");
  const [filter, setFilter] = useState<CareNoteCategory | "">("");
  const [deletingNote, setDeletingNote] = useState<CareNote | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const visible = (notes ?? []).filter((note) => !filter || (note.category ?? "general") === filter);

  async function handleDelete() {
    if (!deletingNote) return;
    setDeleteError(null);
    try {
      await deleteNote.mutateAsync(deletingNote.id);
      setDeletingNote(null);
    } catch (err) {
      setDeleteError(apiErrorMessage(err, "Could not delete this entry. Please try again."));
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>New entry</span>
            <div className="flex rounded-lg border border-line p-0.5" role="tablist" aria-label="How to add the entry">
              {(
                [
                  { key: "write", label: "Type", icon: Keyboard },
                  { key: "record", label: "Record", icon: Mic },
                ] as const
              ).map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={mode === key}
                  onClick={() => setMode(key)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
                    mode === key ? "bg-tealtint text-teal" : "text-inksoft hover:text-ink"
                  }`}
                >
                  <Icon className="size-4" aria-hidden /> {label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardBody>{mode === "write" ? <WriteEntry serviceUserId={serviceUserId} /> : <RecordEntry serviceUserId={serviceUserId} />}</CardBody>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>Communication log</span>
            <div className="w-56">
              <Select aria-label="Show" value={filter} onChange={(e) => setFilter(e.target.value as CareNoteCategory | "")}>
                <option value="">All entries</option>
                {CARE_NOTE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CARE_NOTE_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardBody>
          {isLoading ? (
            <p className="text-sm text-inksoft">Loading…</p>
          ) : visible.length === 0 ? (
            <EmptyState message={filter ? "No entries of this kind yet." : "Nothing recorded yet."} />
          ) : (
            <ul className="space-y-3">
              {visible.map((note) => {
                const canDelete = note.author_id === user?.id || hasAnyRole(ACCESS.CARE_LEADS);
                return (
                  <li key={note.id} className="rounded-lg border border-line p-3">
                    <div className="mb-2 flex items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge label={CARE_NOTE_CATEGORY_LABELS[note.category ?? "general"]} tone="info" />
                        <span className="text-sm font-medium text-ink">{note.author_name ?? "Unknown"}</span>
                        <span className="text-xs text-inksoft">
                          {formatDateTime(note.created_at)}
                          {note.has_audio && note.duration_seconds != null && ` · ${formatDuration(note.duration_seconds)}`}
                        </span>
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          aria-label="Delete entry"
                          className="text-inksoft hover:text-coral"
                          onClick={() => setDeletingNote(note)}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      )}
                    </div>
                    {note.body && <p className="mb-2 text-sm whitespace-pre-line text-ink">{note.body}</p>}
                    {note.caption && <p className="mb-2 text-sm text-ink">{note.caption}</p>}
                    {note.has_audio && <audio controls src={careNoteAudioUrl(note.id)} className="w-full" />}
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>

      <ConfirmDialog
        isOpen={Boolean(deletingNote)}
        title="Delete entry"
        message="Delete this entry? This cannot be undone."
        confirmLabel="Delete"
        tone="danger"
        isLoading={deleteNote.isPending}
        error={deleteError}
        onConfirm={handleDelete}
        onCancel={() => {
          setDeletingNote(null);
          setDeleteError(null);
        }}
      />
    </div>
  );
}

function CategorySelect({ id, value, onChange }: { id: string; value: CareNoteCategory; onChange: (value: CareNoteCategory) => void }) {
  return (
    <FormField label="Kind of entry" htmlFor={id}>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value as CareNoteCategory)}>
        {CARE_NOTE_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {CARE_NOTE_CATEGORY_LABELS[c]}
          </option>
        ))}
      </Select>
    </FormField>
  );
}

function WriteEntry({ serviceUserId }: { serviceUserId: number }) {
  const write = useWriteCareNote(serviceUserId);
  const [category, setCategory] = useState<CareNoteCategory>("general");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setError(null);
    try {
      await write.mutateAsync({ body: body.trim(), category });
      setBody("");
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save this entry. Please try again."));
    }
  }

  return (
    <div>
      {error && (
        <div className="mb-3">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      <div className="max-w-xs">
        <CategorySelect id="write-category" value={category} onChange={setCategory} />
      </div>
      <FormField label="Entry" htmlFor="write-body">
        <Textarea
          id="write-body"
          rows={4}
          maxLength={10000}
          placeholder="What happened, who said what, and anything that needs following up"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </FormField>
      <Button onClick={handleSave} isLoading={write.isPending} disabled={body.trim() === ""}>
        Save entry
      </Button>
    </div>
  );
}

function RecordEntry({ serviceUserId }: { serviceUserId: number }) {
  const recordNote = useRecordCareNote(serviceUserId);
  const canRecordInBrowser =
    typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";

  const [category, setCategory] = useState<CareNoteCategory>("general");
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [micError, setMicError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (timerRef.current) clearInterval(timerRef.current);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
    // Cleanup only, deliberately not re-run on every previewUrl change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startRecording() {
    setMicError(null);
    setSaveError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = pickSupportedMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType ?? "audio/webm" });
        setRecordedBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setElapsedSeconds(0);
      timerRef.current = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    } catch {
      setMicError("Couldn't access the microphone — you can still upload a recorded audio file, or type the entry instead.");
    }
  }

  function stopRecording() {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  function discardRecording() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setRecordedBlob(null);
    setPreviewUrl(null);
    setCaption("");
    setElapsedSeconds(0);
  }

  function handleFileSelected(file: File) {
    setMicError(null);
    setSaveError(null);
    setRecordedBlob(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function handleSave() {
    if (!recordedBlob) return;
    setSaveError(null);
    try {
      await recordNote.mutateAsync({
        audio: recordedBlob,
        category,
        caption: caption.trim() || undefined,
        duration_seconds: elapsedSeconds > 0 ? elapsedSeconds : undefined,
      });
      discardRecording();
    } catch (err) {
      setSaveError(apiErrorMessage(err, "Could not save this recording. Please try again."));
    }
  }

  return (
    <div>
      {micError && (
        <div className="mb-3">
          <Alert tone="warning">{micError}</Alert>
        </div>
      )}
      {saveError && (
        <div className="mb-3">
          <Alert tone="danger">{saveError}</Alert>
        </div>
      )}
      <div className="max-w-xs">
        <CategorySelect id="record-category" value={category} onChange={setCategory} />
      </div>

      {!recordedBlob ? (
        <div className="flex flex-wrap items-center gap-3">
          {canRecordInBrowser && !isRecording && (
            <Button onClick={startRecording}>
              <Mic className="h-4 w-4" aria-hidden /> Start recording
            </Button>
          )}
          {isRecording && (
            <Button variant="danger" onClick={stopRecording}>
              <Square className="h-4 w-4" aria-hidden /> Stop ({formatDuration(elapsedSeconds)})
            </Button>
          )}
          {(!canRecordInBrowser || micError) && !isRecording && (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-paper">
              Upload an audio file
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileSelected(file);
                  e.target.value = "";
                }}
              />
            </label>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <audio controls src={previewUrl ?? undefined} className="w-full" />
          <Input placeholder="Add a short caption (optional)" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={255} />
          <div className="flex gap-2">
            <Button onClick={handleSave} isLoading={recordNote.isPending}>
              Save recording
            </Button>
            <Button variant="secondary" onClick={discardRecording} disabled={recordNote.isPending}>
              Discard
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
