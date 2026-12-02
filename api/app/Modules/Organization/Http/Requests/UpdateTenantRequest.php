<?php

namespace App\Modules\Organization\Http\Requests;

use App\Modules\Identity\Support\RoleAccess;
use App\Modules\Organization\Models\Tenant;
use App\Modules\Organization\Support\TenantSettings;
use Illuminate\Foundation\Http\FormRequest;

class UpdateTenantRequest extends FormRequest
{
    public function authorize(): bool
    {
        /** @var Tenant $tenant */
        $tenant = $this->route('tenant');

        if ($this->user()->isPlatformAdmin()) {
            return true;
        }

        if ($this->user()->tenant_id !== $tenant->id) {
            return false;
        }

        // Each System Settings section has its own roles, so every section
        // this request touches must be one the user may change.
        foreach ($this->sectionsTouched() as $roles) {
            if (! $this->user()->hasAnyRole($roles)) {
                return false;
            }
        }

        return true;
    }

    /** @return array<string, list<string>> the roles allowed for each section the request changes */
    private function sectionsTouched(): array
    {
        $sections = [];

        if ($this->hasAny(['name', 'country', 'timezone', 'currency', 'locale'])) {
            $sections['company_details'] = RoleAccess::COMPANY_DETAILS;
        }

        foreach (array_keys((array) $this->input('settings', [])) as $key) {
            match ($key) {
                'reference_data' => $sections['reference_data'] = RoleAccess::REFERENCE_DATA,
                'care_pathway' => $sections['care_pathway'] = RoleAccess::CARE_PATHWAY,
                default => $sections['general_settings'] = RoleAccess::GENERAL_SETTINGS,
            };
        }

        // An empty request changes nothing, but still needs some settings access.
        return $sections ?: ['settings' => RoleAccess::SETTINGS];
    }

    public function rules(): array
    {
        return [
            // Deliberately excludes slug/plan/status — those are
            // identifier/billing concerns a tenant shouldn't self-serve;
            // only a platform admin changes them (via a future dedicated
            // action, not this general-purpose update).
            'name' => ['sometimes', 'string', 'max:255'],
            'country' => ['sometimes', 'string', 'max:255'],
            // Used for every "today" and local-time calculation — an
            // unrecognised zone would break them all, so it must be a real one.
            'timezone' => ['sometimes', 'string', 'timezone:all'],
            'currency' => ['sometimes', 'string', 'size:3', 'alpha'],
            'locale' => ['sometimes', 'string', 'regex:/^[a-z]{2,3}(-[A-Z]{2})?$/'],
            ...TenantSettings::rules(),
        ];
    }
}
