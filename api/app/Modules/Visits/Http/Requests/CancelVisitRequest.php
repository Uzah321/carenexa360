<?php

namespace App\Modules\Visits\Http\Requests;

use App\Modules\Visits\Models\Visit;
use Illuminate\Foundation\Http\FormRequest;

class CancelVisitRequest extends FormRequest
{
    public function authorize(): bool
    {
        /** @var Visit $visit */
        $visit = $this->route('visit');

        return $this->user()->tenant_id === $visit->tenant_id;
    }

    public function rules(): array
    {
        return [
            // Offered from the organisation's cancellation reasons list
            // (Settings → Reference data), but free text is accepted like
            // every other reference list.
            'reason' => ['required', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:5000'],
            // "Cancel visit – Charge" vs "Cancel visit – No charge": some
            // funders still pay for calls cancelled for certain reasons.
            'charge' => ['required', 'boolean'],
        ];
    }
}
