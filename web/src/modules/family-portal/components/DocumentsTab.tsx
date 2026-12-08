import { useState } from "react";
import { Alert, Card, CardBody, CardHeader, EmptyState } from "../../../design-system";
import { apiErrorMessage } from "../../../lib/api-error";
import { formatDate } from "../../../lib/preferences";
import type { CareDocument } from "../../../lib/types";
import { downloadFamilyDocument } from "../api";

export function DocumentsTab({ serviceUserId, documents }: { serviceUserId: number; documents: CareDocument[] }) {
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  async function download(doc: CareDocument) {
    setError(null);
    setDownloadingId(doc.id);
    try {
      await downloadFamilyDocument(serviceUserId, doc.id, doc.original_filename);
    } catch (err) {
      setError(apiErrorMessage(err, "That document couldn't be downloaded. Please try again."));
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <span className="font-semibold text-ink">Shared documents</span>
      </CardHeader>
      <CardBody>
        {error && (
          <div className="mb-3">
            <Alert tone="danger">{error}</Alert>
          </div>
        )}
        {documents.length === 0 ? (
          <EmptyState message="No documents have been shared yet." />
        ) : (
          <ul className="divide-y divide-line">
            {documents.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div>
                  <p className="text-ink">{doc.original_filename}</p>
                  <p className="text-xs text-inksoft">
                    {[doc.category, formatDate(doc.created_at)].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <button
                  type="button"
                  className="font-medium text-teal hover:text-teal/90 disabled:opacity-60"
                  disabled={downloadingId === doc.id}
                  onClick={() => void download(doc)}
                >
                  {downloadingId === doc.id ? "Downloading…" : "Download"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
