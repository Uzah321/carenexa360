<?php

namespace Tests\Concerns;

/** A client's registration with everything it can't be saved without. */
trait RegistersClients
{
    protected function carePathway(array $overrides = []): array
    {
        return [
            'communication_needs' => 'Speaks clearly and can say what they need.',
            'sensory_cognition_needs' => 'Wears reading glasses.',
            'personal_care_needs' => 'Help with washing each morning.',
            'dietary_needs' => 'Eats and drinks without help.',
            'mobility_notes' => 'Walks with a frame.',
            ...$overrides,
        ];
    }

    protected function registration(array $overrides = []): array
    {
        return [
            'first_name' => 'Ruth',
            'last_name' => 'Chikafu',
            'resuscitation_status' => 'not_confirmed',
            ...$this->carePathway(),
            ...$overrides,
        ];
    }
}
