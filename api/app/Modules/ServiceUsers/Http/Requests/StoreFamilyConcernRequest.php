<?php

namespace App\Modules\ServiceUsers\Http\Requests;

use App\Modules\Quality\Models\Complaint;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * A relative raising a concern from the family portal. Only what they can
 * know is asked for; who raised it, when, and how it came in are filled in
 * by FamilyPortalController.
 */
class StoreFamilyConcernRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'category' => ['required', 'string', Rule::in(Complaint::CATEGORIES)],
            'description' => ['required', 'string', 'max:5000'],
        ];
    }
}
