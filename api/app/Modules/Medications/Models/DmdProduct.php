<?php

namespace App\Modules\Medications\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/** A product from the NHS Dictionary of Medicines and Devices. */
class DmdProduct extends Model
{
    protected $fillable = ['dmd_id', 'type', 'name', 'description', 'vmp_id'];

    /**
     * Every word typed must appear somewhere in the name, so "para 500 tab"
     * finds "Paracetamol 500mg tablets". Generic products come first, then
     * names that start with what was typed, then the shortest.
     */
    public function scopeSearch(Builder $query, string $term): Builder
    {
        $words = array_filter(preg_split('/\s+/', mb_strtolower(trim($term))) ?: []);

        foreach ($words as $word) {
            $like = '%'.str_replace(['\\', '%', '_'], ['\\\\', '\%', '\_'], $word).'%';
            $query->where(fn ($q) => $q->whereRaw('LOWER(name) LIKE ?', [$like])->orWhereRaw('LOWER(description) LIKE ?', [$like]));
        }

        $first = $words ? str_replace(['\\', '%', '_'], ['\\\\', '\%', '\_'], reset($words)).'%' : '%';

        return $query
            ->orderByRaw("CASE WHEN type = 'vmp' THEN 0 ELSE 1 END")
            ->orderByRaw('CASE WHEN LOWER(name) LIKE ? THEN 0 ELSE 1 END', [$first])
            ->orderByRaw('LENGTH(name)')
            ->orderBy('name');
    }
}
