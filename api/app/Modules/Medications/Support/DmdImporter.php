<?php

namespace App\Modules\Medications\Support;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use XMLReader;

/**
 * Loads the dm+d generic (VMP) and supplier (AMP) products from an unzipped
 * NHSBSA dm+d release — the f_vmp2_*.xml and f_amp2_*.xml files. Streams the
 * XML, since the AMP file alone runs to hundreds of megabytes. Products
 * dm+d has marked invalid are skipped, and any no longer in the release are
 * removed, so a weekly re-import keeps the list current.
 */
class DmdImporter
{
    private const CHUNK = 1000;

    /** @return array{vmp: int, amp: int, removed: int} */
    public function import(string $folder): array
    {
        $vmpFile = $this->find($folder, 'f_vmp2_');
        $ampFile = $this->find($folder, 'f_amp2_');
        $startedAt = Carbon::now()->subSecond();

        $vmps = $this->load($vmpFile, 'VMP', fn (array $p) => [
            'dmd_id' => $p['VPID'] ?? null,
            'type' => 'vmp',
            'name' => $p['NM'] ?? null,
            'description' => null,
            'vmp_id' => null,
        ]);

        $amps = $this->load($ampFile, 'AMP', fn (array $p) => [
            'dmd_id' => $p['APID'] ?? null,
            'type' => 'amp',
            'name' => $p['NM'] ?? null,
            'description' => $p['DESC'] ?? null,
            'vmp_id' => $p['VPID'] ?? null,
        ]);

        $removed = DB::table('dmd_products')->where('updated_at', '<', $startedAt)->delete();

        return ['vmp' => $vmps, 'amp' => $amps, 'removed' => $removed];
    }

    private function find(string $folder, string $prefix): string
    {
        if (! is_dir($folder)) {
            throw new RuntimeException("No folder at {$folder}.");
        }

        $iterator = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($folder, \FilesystemIterator::SKIP_DOTS));
        foreach ($iterator as $file) {
            $name = strtolower($file->getFilename());
            if (str_starts_with($name, $prefix) && str_ends_with($name, '.xml')) {
                return $file->getPathname();
            }
        }

        throw new RuntimeException("No {$prefix}*.xml file in {$folder}. Unzip the dm+d release (not the supplementary files) there.");
    }

    /** @param callable(array<string, string>): array $map */
    private function load(string $file, string $element, callable $map): int
    {
        $reader = new XMLReader;
        if (! $reader->open($file)) {
            throw new RuntimeException("Couldn't read {$file}.");
        }

        $rows = [];
        $count = 0;
        $now = Carbon::now();

        while ($reader->read()) {
            if ($reader->nodeType !== XMLReader::ELEMENT || $reader->localName !== $element) {
                continue;
            }

            $node = simplexml_load_string($reader->readOuterXml());
            if ($node === false) {
                continue;
            }

            $fields = [];
            foreach ($node->children() as $child) {
                $fields[$child->getName()] = trim((string) $child);
            }

            if (($fields['INVALID'] ?? '') === '1') {
                continue;
            }

            $row = $map($fields);
            if (! $row['dmd_id'] || ! $row['name']) {
                continue;
            }

            $rows[] = [
                ...$row,
                'name' => mb_substr($row['name'], 0, 255),
                'description' => $row['description'] !== null ? mb_substr($row['description'], 0, 255) : null,
                'created_at' => $now,
                'updated_at' => $now,
            ];

            if (count($rows) >= self::CHUNK) {
                $count += $this->flush($rows);
                $rows = [];
            }
        }

        $reader->close();

        return $count + $this->flush($rows);
    }

    private function flush(array $rows): int
    {
        if ($rows === []) {
            return 0;
        }

        DB::table('dmd_products')->upsert($rows, ['dmd_id'], ['type', 'name', 'description', 'vmp_id', 'updated_at']);

        return count($rows);
    }
}
