<?php

namespace App\Modules\Documents\Http\Requests;

use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\ServiceUsers\Support\ResuscitationRecord;
use Illuminate\Foundation\Http\FormRequest;

class StoreDocumentRequest extends FormRequest
{
    public function authorize(): bool
    {
        /** @var ServiceUser $serviceUser */
        $serviceUser = $this->route('serviceUser');

        return $this->user()->ownsTenant($serviceUser->tenant_id);
    }

    public function rules(): array
    {
        return [
            // A DNACPR form has to be readable on any device, so PDF or image.
            'file' => $this->input('category') === ResuscitationRecord::DOCUMENT_CATEGORY
                ? ['required', ...ResuscitationRecord::FILE_RULES]
                : ['required', 'file', 'max:20480'],
            'category' => ['nullable', 'string', 'max:255'],
            'expiry_date' => ['nullable', 'date'],
            'visible_to_family' => ['nullable', 'boolean'],
        ];
    }
}
