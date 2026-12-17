<?php

namespace App\Modules\ServiceUsers\Support;

use App\Models\User;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Support\DocumentStore;
use App\Modules\ServiceUsers\Models\ServiceUser;
use Illuminate\Http\UploadedFile;

/**
 * A client's resuscitation decision and the form that supports it.
 *
 * They're two separate facts. `resuscitation_status` says what the decision
 * is, with who recorded it and when; `dnacpr_document_id` points at the
 * signed form, whose own record says who uploaded it and when. Recording a
 * DNACPR decision needs the form, but clients marked DNACPR before that was
 * required may not have one, and the app says so rather than guessing.
 */
class ResuscitationRecord
{
    /**
     * The form is an ordinary client document in this category, so it's on
     * the Documents tab too. Mirrored in web/src/modules/service-users/dnacpr.ts.
     */
    public const DOCUMENT_CATEGORY = 'DNACPR / ReSPECT';

    /** Only what can be read on any device: a PDF, a scan or a photo. */
    public const FILE_RULES = ['file', 'mimes:pdf,jpg,jpeg,png,webp', 'max:20480'];

    /**
     * Whether a decision of DNACPR could be recorded now without a new
     * upload: the form is already linked, or was uploaded on the Documents
     * tab since the last decision was recorded. One left over from an
     * earlier decision doesn't count.
     */
    public static function hasUsableDocument(ServiceUser $serviceUser): bool
    {
        return ($serviceUser->resuscitation_status === 'dnacpr' && $serviceUser->dnacpr_document_id !== null)
            || self::unlinkedDocument($serviceUser) !== null;
    }

    /** Fills in who recorded the decision and when. Call before saving the client. */
    public static function stamp(ServiceUser $serviceUser, User $user): void
    {
        if (! $serviceUser->isDirty('resuscitation_status')) {
            return;
        }

        // Found before the stamp below moves the line it's judged by.
        $alreadyUploaded = $serviceUser->exists && $serviceUser->resuscitation_status === 'dnacpr'
            ? self::unlinkedDocument($serviceUser)
            : null;

        $serviceUser->resuscitation_recorded_at = $serviceUser->resuscitation_status ? now() : null;
        $serviceUser->resuscitation_recorded_by = $serviceUser->resuscitation_status ? $user->id : null;
        $serviceUser->dnacpr_document_id = $alreadyUploaded?->id;
    }

    /** Stores the uploaded form and makes it the one supporting the decision. */
    public static function attach(ServiceUser $serviceUser, UploadedFile $file, User $user): Document
    {
        $document = DocumentStore::forServiceUser($serviceUser, $file, $user, ['category' => self::DOCUMENT_CATEGORY]);
        $serviceUser->update(['dnacpr_document_id' => $document->id]);

        return $document;
    }

    /**
     * A form uploaded on the Documents tab for a decision that has none yet
     * becomes its supporting document.
     */
    public static function linkIfMissing(ServiceUser $serviceUser, Document $document): void
    {
        if ($document->category === self::DOCUMENT_CATEGORY
            && $serviceUser->resuscitation_status === 'dnacpr'
            && $serviceUser->dnacpr_document_id === null) {
            $serviceUser->update(['dnacpr_document_id' => $document->id]);
        }
    }

    /** Whether this is the form a DNACPR decision now in place rests on. */
    public static function isInUse(Document $document): bool
    {
        return ServiceUser::query()
            ->where('dnacpr_document_id', $document->id)
            ->where('resuscitation_status', 'dnacpr')
            ->exists();
    }

    private static function unlinkedDocument(ServiceUser $serviceUser): ?Document
    {
        $recordedAt = $serviceUser->resuscitation_recorded_at;

        return $serviceUser->documents()
            ->where('category', self::DOCUMENT_CATEGORY)
            ->when($recordedAt, fn ($query) => $query->where('created_at', '>', $recordedAt))
            ->latest('id')
            ->first();
    }
}
