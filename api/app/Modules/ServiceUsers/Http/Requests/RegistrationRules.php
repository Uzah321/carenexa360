<?php

namespace App\Modules\ServiceUsers\Http\Requests;

use App\Modules\ServiceUsers\Models\ServiceUser;
use App\Modules\ServiceUsers\Support\ResuscitationRecord;
use Illuminate\Validation\Validator;

/** What a client's record can't be saved without: the address, Care Pathway and DNACPR rules. */
trait RegistrationRules
{
    /**
     * Who the client is. Saving any of these is saving the client's record,
     * which needs a complete Care Pathway. Day-to-day changes (status, care
     * team, check-in zone, health background, visits) don't, so a client
     * registered before this rule can still be looked after.
     */
    private const IDENTITY_FIELDS = [
        'first_name', 'last_name', 'preferred_name', 'date_of_birth', 'nhs_number', 'gender', 'pronouns',
        'ethnicity', 'language', 'interpreter_needs', 'religious_background', 'living_arrangements',
    ];

    protected function prepareForValidation(): void
    {
        $postcode = $this->input('postcode');

        // "bl25ee" becomes "BL2 5EE". Anything that isn't shaped like a UK
        // postcode is left alone: not every organisation is in the UK.
        if (is_string($postcode) && preg_match('/^\s*([a-z]{1,2}\d[a-z\d]?)\s*(\d[a-z]{2})\s*$/i', $postcode, $match)) {
            $this->merge(['postcode' => strtoupper("{$match[1]} {$match[2]}")]);
        }
    }

    protected function addressRules(): array
    {
        return [
            'address' => ['nullable', 'string'],
            'address_line_1' => ['nullable', 'string', 'max:255'],
            'address_line_2' => ['nullable', 'string', 'max:255'],
            'town' => ['nullable', 'string', 'max:100'],
            'county' => ['nullable', 'string', 'max:100'],
            'postcode' => ['nullable', 'string', 'max:12'],
        ];
    }

    /** Required together, so every message names the part that's missing. */
    protected function checkCarePathway(Validator $validator, ?ServiceUser $serviceUser = null): void
    {
        $fields = array_keys(ServiceUser::CARE_PATHWAY_FIELDS);

        if ($serviceUser && ! $this->hasAny([...$fields, ...self::IDENTITY_FIELDS])) {
            return;
        }

        foreach (ServiceUser::CARE_PATHWAY_FIELDS as $field => $label) {
            $value = $this->has($field) ? $this->input($field) : $serviceUser?->{$field};

            if (! is_string($value) || trim($value) === '') {
                $validator->errors()->add($field, "Care Pathway: {$label} is required.");
            }
        }
    }

    /** A DNACPR decision is recorded with its form, and a form only with a decision. */
    protected function checkDnacprDocument(Validator $validator, ?ServiceUser $serviceUser = null): void
    {
        $status = $this->has('resuscitation_status') ? $this->input('resuscitation_status') : $serviceUser?->resuscitation_status;
        $hasFile = $this->hasFile('dnacpr_document');

        if ($hasFile && $status !== 'dnacpr') {
            $validator->errors()->add('dnacpr_document', 'A DNACPR form can only be added when the status is "DNACPR in place".');
        }

        if ($this->input('resuscitation_status') === 'dnacpr'
            && ! $hasFile
            && ! ($serviceUser && ResuscitationRecord::hasUsableDocument($serviceUser))) {
            $validator->errors()->add(
                'dnacpr_document',
                'Upload the DNACPR form (PDF or photo) to record this decision. If you haven\'t seen the form yet, choose "Not yet confirmed".',
            );
        }
    }

    public function messages(): array
    {
        return [
            'resuscitation_status.required' => 'Choose the client\'s DNACPR status. If it isn\'t known yet, choose "Not yet confirmed".',
            'dnacpr_document.mimes' => 'The DNACPR form must be a PDF or an image (JPG, PNG or WebP).',
            'dnacpr_document.max' => 'The DNACPR form must be 20 MB or smaller.',
        ];
    }
}
