<?php

namespace App\Modules\RiskAssessments\Support;

use App\Modules\Organization\Models\Tenant;
use App\Modules\RiskAssessments\Models\RiskAssessment;
use App\Modules\RiskAssessments\Models\RiskAssessmentVersion;
use App\Support\RichText;
use App\Support\Time\TenantClock;
use Dompdf\Dompdf;
use Dompdf\Options;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;

/**
 * One version of a risk assessment as an A4 PDF: whose it is, the
 * structured fields, then the written report with its formatting.
 */
class RiskAssessmentPdf
{
    /** The PDF's built-in typeface closest to each one the editor offers. */
    private const BUILT_IN = [
        'Arial' => 'Helvetica',
        'Calibri' => 'Helvetica',
        'Verdana' => 'Helvetica',
        'Georgia' => 'Times',
        'Times New Roman' => 'Times',
        'Courier New' => 'Courier',
    ];

    /** The same, for text the built-in ones have no letters for ("Łukasz"). */
    private const WIDE = [
        'Arial' => 'DejaVu Sans',
        'Calibri' => 'DejaVu Sans',
        'Verdana' => 'DejaVu Sans',
        'Georgia' => 'DejaVu Serif',
        'Times New Roman' => 'DejaVu Serif',
        'Courier New' => 'DejaVu Sans Mono',
    ];

    public static function render(RiskAssessment $riskAssessment, RiskAssessmentVersion $version): string
    {
        $html = self::html($riskAssessment, $version);

        // The built-in typefaces only cover Western European text.
        $needsWideFont = @iconv('UTF-8', 'CP1252', html_entity_decode(strip_tags($html), ENT_QUOTES | ENT_HTML5, 'UTF-8')) === false;
        $fonts = $needsWideFont ? self::WIDE : self::BUILT_IN;
        foreach ($fonts as $font => $substitute) {
            $html = str_replace("font-family: {$font}", "font-family: {$substitute}", $html);
        }

        $cache = storage_path('framework/cache/dompdf');
        File::ensureDirectoryExists($cache);

        // Nothing in the document may fetch a file or run code.
        $pdf = new Dompdf(new Options([
            'isRemoteEnabled' => false,
            'isPhpEnabled' => false,
            'isJavascriptEnabled' => false,
            'chroot' => $cache,
            'fontDir' => $cache,
            'fontCache' => $cache,
            'defaultFont' => $fonts['Arial'],
        ]));
        $pdf->setPaper('A4');
        $pdf->loadHtml($html, 'UTF-8');
        $pdf->render();

        $canvas = $pdf->getCanvas();
        $font = $pdf->getFontMetrics()->getFont($fonts['Arial']);
        $colour = [0.42, 0.36, 0.48];
        $canvas->page_text(42, $canvas->get_height() - 32, "Confidential  ·  Version {$version->version}", $font, 8, $colour);
        $canvas->page_text($canvas->get_width() - 100, $canvas->get_height() - 32, 'Page {PAGE_NUM} of {PAGE_COUNT}', $font, 8, $colour);

        return (string) $pdf->output();
    }

    public static function filename(RiskAssessment $riskAssessment, RiskAssessmentVersion $version): string
    {
        $client = $riskAssessment->serviceUser;

        return Str::slug("risk-assessment {$client?->first_name} {$client?->last_name} {$version->risk_name} v{$version->version}").'.pdf';
    }

    private static function html(RiskAssessment $riskAssessment, RiskAssessmentVersion $version): string
    {
        $client = $riskAssessment->serviceUser;
        $tenantId = $riskAssessment->tenant_id;
        $day = fn (?\DateTimeInterface $at) => $at ? TenantClock::local($tenantId, $at)->format('j F Y') : null;

        $details = array_filter([
            'Client' => trim("{$client?->first_name} {$client?->last_name}"),
            'Date of birth' => $client?->date_of_birth?->format('j F Y'),
            'NHS number' => $client?->nhs_number,
            'Version' => "{$version->version}, saved ".implode(' by ', array_filter([$day($version->created_at), $version->savedBy?->name])),
            'First written' => implode(' by ', array_filter([$day($riskAssessment->created_at), $riskAssessment->createdBy?->name])),
        ]);
        $rows = collect($details)->map(fn ($value, $label) => '<tr><th>'.e($label).'</th><td>'.e($value).'</td></tr>')->implode('');

        $block = fn (string $label, string $text) => '<h2>'.e($label).'</h2><p>'.nl2br(e($text)).'</p>';

        // Cleaned on the way in; cleaned again here because this is where
        // it's turned into markup.
        $report = RichText::sanitizeDocument($version->report);

        return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>'.e($version->risk_name).'</title><style>'.self::STYLES.'</style></head><body>'
            .'<p class="organisation">'.e((string) Tenant::find($tenantId)?->name).'</p>'
            .'<h1 class="title">Risk Assessment: '.e($version->risk_name).'</h1>'
            ."<table>{$rows}</table>"
            .$block('Risk triggers', $version->risk_triggers)
            .$block('Risk management', $version->risk_management)
            .($report ? '<h2>Report</h2><div class="report">'.$report.'</div>' : '')
            .'</body></html>';
    }

    private const STYLES = '
        @page { margin: 42pt 42pt 54pt; }
        body { font-size: 11pt; line-height: 1.4; color: #29183a; }
        .organisation { margin: 0 0 4pt; font-size: 9pt; font-weight: bold; color: #6a5c7b; }
        .title { margin: 0 0 10pt; padding-bottom: 8pt; font-size: 18pt; line-height: 1.2; color: #32144c; border-bottom: 2pt solid #ecae30; }
        body > h2 { margin: 16pt 0 4pt; font-size: 12pt; color: #5f2e94; }
        table { width: 100%; border-collapse: collapse; }
        th, td { padding: 3pt 6pt; border: 0.5pt solid #ddd4e8; font-size: 9.5pt; text-align: left; vertical-align: top; }
        th { width: 26%; background: #f9f6fc; }
        p { margin: 0 0 6pt; }
        .report h1 { margin: 12pt 0 4pt; font-size: 17pt; }
        .report h2 { margin: 10pt 0 4pt; font-size: 14pt; }
        .report h3 { margin: 8pt 0 3pt; font-size: 12pt; }
        .report ul, .report ol { margin: 0 0 6pt; padding-left: 20pt; }
        .report li p { margin: 0 0 2pt; }
        .report mark { background: #fde68a; }
        .report hr { border: 0; border-top: 0.75pt solid #ddd4e8; margin: 8pt 0; }
        .report blockquote { margin: 0 0 6pt 12pt; padding-left: 8pt; border-left: 2pt solid #ddd4e8; }
    ';
}
