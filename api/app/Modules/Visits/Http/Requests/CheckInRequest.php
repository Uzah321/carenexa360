<?php

namespace App\Modules\Visits\Http\Requests;

use App\Modules\Visits\Models\Visit;
use Illuminate\Foundation\Http\FormRequest;

class CheckInRequest extends FormRequest
{
    public function authorize(): bool
    {
        /** @var Visit $visit */
        $visit = $this->route('visit');

        return $this->user()->ownsTenant($visit->tenant_id);
    }

    protected function prepareForValidation(): void
    {
        // Read out over the phone, so "123 456" and "123-456" both count.
        if (is_string($this->input('override_code'))) {
            $this->merge(['override_code' => preg_replace('/\D/', '', $this->input('override_code'))]);
        }
    }

    public function rules(): array
    {
        return [
            // A carer with no GPS fix at all can still check in with an
            // override code from the office.
            'latitude' => ['nullable', 'required_without_all:override_code,override_reason', 'numeric', 'between:-90,90'],
            'longitude' => ['nullable', 'required_with:latitude', 'numeric', 'between:-180,180'],
            'accuracy' => ['nullable', 'numeric'],
            'override_code' => ['nullable', 'string', 'max:12'],
            // Only for office staff checking a visit in or out on a carer's
            // behalf; a carer's own visit needs an override code instead.
            'override_reason' => ['nullable', 'string', 'max:500'],
        ];
    }
}
