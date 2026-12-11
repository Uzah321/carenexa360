<?php

namespace App\Modules\Medications\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreMedicationRequest extends FormRequest
{
    public function authorize(): bool
    {
        // The real tenant-ownership check happens in the controller (against
        // the service user this medication belongs to) — this request has no
        // route param to check against, and blocking platform admins here
        // unconditionally would leave them permanently unable to reach it.
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'dmd_code' => ['nullable', 'string', 'max:20', 'exists:dmd_products,dmd_id'],
            'strength' => ['nullable', 'string', 'max:100'],
            'form' => ['nullable', 'string', 'max:100'],
            'dose' => ['required', 'string', 'max:100'],
            'route' => ['required', 'string', 'max:100'],
            'frequency' => ['required', 'string', 'max:255'],
            'schedule' => ['nullable', 'array'],
            'schedule.*' => ['string', 'date_format:H:i'],
            // Leave stock_on_hand empty to not track stock for this medication.
            'stock_on_hand' => ['nullable', 'numeric', 'min:0', 'max:99999'],
            'reorder_level' => ['nullable', 'numeric', 'min:0', 'max:99999'],
            'units_per_dose' => ['sometimes', 'numeric', 'min:0.01', 'max:1000'],
            'start_date' => ['required', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'prescriber' => ['nullable', 'string', 'max:255'],
            'pharmacy' => ['nullable', 'string', 'max:255'],
            'instructions' => ['nullable', 'string'],
            'is_prn' => ['nullable', 'boolean'],
            'prn_instructions' => ['nullable', 'string', 'required_if:is_prn,true'],
            'is_controlled_drug' => ['nullable', 'boolean'],
        ];
    }
}
