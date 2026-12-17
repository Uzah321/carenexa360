<?php

namespace App\Support;

use DOMDocument;
use DOMElement;
use DOMNode;

/**
 * Cleans rich text from the web editor down to a small allowlist of
 * formatting tags with no attributes, so it is safe to render as HTML in the
 * app and in printed / Word exports. Anything else — scripts, styles, links,
 * event handlers, unknown tags — is dropped, keeping only its text.
 *
 * Mirrored in web/src/lib/richText.ts, which runs the same allowlist before
 * rendering (defence in depth) — keep the two in step.
 */
class RichText
{
    public const ALLOWED_TAGS = ['p', 'br', 'div', 'b', 'strong', 'i', 'em', 'u', 'mark', 'ul', 'ol', 'li'];

    /** Tags whose content is dropped along with the tag. */
    protected const DROP_WITH_CONTENT = ['script', 'style', 'iframe', 'object', 'embed', 'template', 'head', 'title'];

    /** What a whole written document can use on top of ALLOWED_TAGS. */
    public const DOCUMENT_TAGS = [...self::ALLOWED_TAGS, 'h1', 'h2', 'h3', 'span', 's', 'hr', 'blockquote'];

    /** Tags that carry a paragraph's alignment. */
    protected const ALIGNABLE_TAGS = ['p', 'h1', 'h2', 'h3'];

    /** The typefaces the document editor offers; anything else is dropped. */
    public const FONTS = ['Arial', 'Calibri', 'Verdana', 'Georgia', 'Times New Roman', 'Courier New'];

    public static function sanitize(?string $html): ?string
    {
        return self::clean($html, false);
    }

    /**
     * For a document written in the full editor (risk assessments): the same
     * clean-up, also keeping headings, typefaces, text sizes and alignment.
     * Styles are rebuilt from the few values allowed, never passed through.
     */
    public static function sanitizeDocument(?string $html): ?string
    {
        return self::clean($html, true);
    }

    protected static function clean(?string $html, bool $isDocument): ?string
    {
        if ($html === null || trim($html) === '') {
            return null;
        }

        $doc = new DOMDocument;
        $previous = libxml_use_internal_errors(true);
        // The XML encoding hint stops DOMDocument from reading UTF-8 as Latin-1.
        $doc->loadHTML('<?xml encoding="UTF-8"><body>'.$html.'</body>', LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD | LIBXML_NONET);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        $body = $doc->getElementsByTagName('body')->item(0);
        if (! $body) {
            return null;
        }

        $out = '';
        foreach (iterator_to_array($body->childNodes) as $child) {
            $out .= self::render($child, $isDocument);
        }

        $out = trim($out);

        // An editor left with only empty markup (e.g. "<br>") holds no content.
        return trim(strip_tags($out)) === '' ? null : $out;
    }

    protected static function render(DOMNode $node, bool $isDocument): string
    {
        if ($node->nodeType === XML_TEXT_NODE) {
            return htmlspecialchars($node->textContent, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }

        if (! $node instanceof DOMElement) {
            return '';
        }

        $tag = strtolower($node->tagName);

        if (in_array($tag, self::DROP_WITH_CONTENT, true)) {
            return '';
        }

        $inner = '';
        foreach (iterator_to_array($node->childNodes) as $child) {
            $inner .= self::render($child, $isDocument);
        }

        // The small editor's highlight comes through as a background-coloured
        // span. The document editor writes <mark> itself, and text pasted
        // into it from Word often has a (white) background that isn't one.
        if (! $isDocument && $tag === 'span' && preg_match('/background(-color)?\s*:/i', $node->getAttribute('style'))) {
            $tag = 'mark';
        }

        if (! in_array($tag, $isDocument ? self::DOCUMENT_TAGS : self::ALLOWED_TAGS, true)) {
            return $inner;
        }

        if (in_array($tag, ['br', 'hr'], true)) {
            return "<{$tag}>";
        }

        $style = $isDocument ? self::documentStyle($tag, $node->getAttribute('style')) : '';

        // A span is only there for its style.
        if ($tag === 'span' && $style === '') {
            return $inner;
        }

        return $style === '' ? "<{$tag}>{$inner}</{$tag}>" : "<{$tag} style=\"{$style}\">{$inner}</{$tag}>";
    }

    /** The allowed part of a style attribute, written out afresh. */
    protected static function documentStyle(string $tag, string $style): string
    {
        $declared = [];
        foreach (explode(';', $style) as $declaration) {
            [$property, $value] = [...explode(':', $declaration, 2), ''];
            $declared[strtolower(trim($property))] = trim($value);
        }

        if (in_array($tag, self::ALIGNABLE_TAGS, true)) {
            $align = strtolower($declared['text-align'] ?? '');

            return in_array($align, ['center', 'right', 'justify'], true) ? "text-align: {$align}" : '';
        }

        if ($tag !== 'span') {
            return '';
        }

        $kept = [];

        $family = strtolower(trim(explode(',', $declared['font-family'] ?? '')[0], " \"'"));
        foreach (self::FONTS as $font) {
            if (strtolower($font) === $family) {
                $kept[] = "font-family: {$font}";
            }
        }

        if (preg_match('/^(\d+(?:\.\d+)?)(pt|px)$/i', $declared['font-size'] ?? '', $size)) {
            $points = round((float) $size[1] * (strtolower($size[2]) === 'px' ? 0.75 : 1) * 2) / 2;
            $kept[] = 'font-size: '.max(6, min(72, $points)).'pt';
        }

        return implode('; ', $kept);
    }
}
