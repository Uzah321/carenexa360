<?php

namespace App\Modules\Medications\Console;

use App\Modules\Medications\Support\DmdImporter;
use Illuminate\Console\Command;
use RuntimeException;

class ImportDmd extends Command
{
    protected $signature = 'dmd:import {path : Folder holding the unzipped NHSBSA dm+d release (its f_vmp2_*.xml and f_amp2_*.xml files)}';

    protected $description = 'Load the NHS Dictionary of Medicines and Devices for the medicine lookup';

    public function handle(DmdImporter $importer): int
    {
        try {
            $result = $importer->import($this->argument('path'));
        } catch (RuntimeException $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $this->info(sprintf(
            'Loaded %s generic products (VMPs) and %s supplier products (AMPs); removed %s no longer in dm+d.',
            number_format($result['vmp']),
            number_format($result['amp']),
            number_format($result['removed']),
        ));

        return self::SUCCESS;
    }
}
