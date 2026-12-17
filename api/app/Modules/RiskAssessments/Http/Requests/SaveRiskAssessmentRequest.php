<?php

namespace App\Modules\RiskAssessments\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** Create (POST) and save a new version (PATCH). The whole assessment is sent each time. */
class SaveRiskAssessmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        // The tenant-ownership check happens in the controller.
        return true;
    }

    public function rules(): array
    {
        return [
            'risk_name' => ['required', 'string', 'max:255'],
            'risk_triggers' => ['required', 'string', 'max:20000'],
            'risk_management' => ['required', 'string', 'max:20000'],
            // HTML from the document editor; cleaned before it's stored.
            'report' => ['nullable', 'string', 'max:500000'],
            // The version being edited, so a save can't silently undo
            // someone else's.
            ...($this->isMethod('patch') ? ['base_version' => ['required', 'integer', 'min:1']] : []),
        ];
    }

    public function attributes(): array
    {
        return [
            'risk_name' => 'risk name',
            'risk_triggers' => 'risk triggers',
            'risk_management' => 'risk management',
            'report' => 'written report',
        ];
    }
}
