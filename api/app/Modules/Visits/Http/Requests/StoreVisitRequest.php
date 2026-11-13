<?php

namespace App\Modules\Visits\Http\Requests;

use App\Modules\Visits\Models\Visit;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class StoreVisitRequest extends FormRequest
{
    public function authorize(): bool
    {
        return ! $this->user()->isPlatformAdmin();
    }

    public function rules(): array
    {
        $tenantId = $this->user()->tenant_id;

        return [
            'service_user_id' => [
                'required',
                'integer',
                Rule::exists('service_users', 'id')->where('tenant_id', $tenantId),
            ],
            'carer_id' => [
                'nullable',
                'integer',
                Rule::exists('users', 'id')->where('tenant_id', $tenantId),
            ],
            'visit_date' => ['required', 'date'],
            'start_time' => ['required', 'date_format:H:i'],
            'end_time' => ['required', 'date_format:H:i', 'after:start_time'],
            'care_tasks' => ['nullable', 'array'],
            'care_tasks.*' => ['string', 'max:255'],
            'medication_tasks' => ['nullable', 'boolean'],
            'required_skills' => ['nullable', 'array'],
            'required_skills.*' => ['string', 'max:255'],
            'priority' => ['nullable', 'string', Rule::in(Visit::PRIORITIES)],
            'notes' => ['nullable', 'string'],
            'recurrence' => ['nullable', 'array'],
            'recurrence.weekdays' => ['required_with:recurrence', 'array', 'min:1'],
            'recurrence.weekdays.*' => ['integer', 'between:0,6'],
            'recurrence.until' => ['required_with:recurrence', 'date', 'after_or_equal:visit_date'],
            // Double-up calls: carer_id fills slot 1, additional_carer_ids the
            // rest in order. Slots left without a carer are created unassigned.
            'carers_required' => ['nullable', 'integer', 'between:1,'.Visit::MAX_CARERS],
            'additional_carer_ids' => ['nullable', 'array', 'max:'.(Visit::MAX_CARERS - 1)],
            'additional_carer_ids.*' => [
                'nullable',
                'integer',
                Rule::exists('users', 'id')->where('tenant_id', $tenantId),
            ],
        ];
    }

    public function after(): array
    {
        return [
            function (Validator $validator) {
                $required = (int) ($this->input('carers_required') ?: 1);
                $additional = array_filter((array) $this->input('additional_carer_ids', []), fn ($id) => $id !== null && $id !== '');

                if (count($additional) > $required - 1) {
                    $validator->errors()->add('additional_carer_ids', "This call needs {$required} carer(s) — remove the extra carers or raise the number required.");
                }

                $carers = array_filter([$this->input('carer_id'), ...$additional], fn ($id) => $id !== null && $id !== '');
                if (count($carers) !== count(array_unique(array_map('intval', $carers)))) {
                    $validator->errors()->add('additional_carer_ids', 'The same carer can only fill one place on a call.');
                }
            },
        ];
    }
}
