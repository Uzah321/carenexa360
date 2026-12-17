// Mirrors api/app/Support/RichText.php — the same allowlist of formatting
// tags with no attributes. The API sanitises on save; this runs again before
// anything is rendered as HTML, so a bad value can never reach the page.

const ALLOWED_TAGS = new Set(["p", "br", "div", "b", "strong", "i", "em", "u", "mark", "ul", "ol", "li"]);
/** What a whole written document can use as well. */
const DOCUMENT_TAGS = new Set([...ALLOWED_TAGS, "h1", "h2", "h3", "span", "s", "hr", "blockquote"]);
const ALIGNABLE_TAGS = new Set(["p", "h1", "h2", "h3"]);
/** The typefaces the document editor offers. */
export const DOCUMENT_FONTS = ["Arial", "Calibri", "Verdana", "Georgia", "Times New Roman", "Courier New"] as const;
const DROP_WITH_CONTENT = new Set(["script", "style", "iframe", "object", "embed", "template", "head", "title"]);

function escapeText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function render(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return escapeText(node.textContent ?? "");
  if (!(node instanceof Element)) return "";

  let tag = node.tagName.toLowerCase();
  if (DROP_WITH_CONTENT.has(tag)) return "";

  const inner = Array.from(node.childNodes).map(render).join("");

  // The editor's highlight comes through as a background-coloured span.
  if (tag === "span" && /background(-color)?\s*:/i.test(node.getAttribute("style") ?? "")) tag = "mark";
  // Some browsers emit styled spans for bold/italic/underline instead of tags.
  if (tag === "span") {
    const style = node.getAttribute("style") ?? "";
    if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(style)) return `<b>${inner}</b>`;
    if (/font-style\s*:\s*italic/i.test(style)) return `<i>${inner}</i>`;
    if (/text-decoration[^;]*underline/i.test(style)) return `<u>${inner}</u>`;
  }

  if (!ALLOWED_TAGS.has(tag)) return inner;
  return tag === "br" ? "<br>" : `<${tag}>${inner}</${tag}>`;
}

export function sanitizeRichText(html: string | null | undefined): string {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  return Array.from(doc.body.childNodes).map(render).join("").trim();
}

export function richTextIsEmpty(html: string | null | undefined): boolean {
  if (!html) return true;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  return (doc.body.textContent ?? "").trim() === "";
}

/**
 * Safe HTML for display. Values saved before a field became rich text are
 * plain text, so those are escaped with their line breaks kept.
 */
export function richTextToHtml(value: string | null | undefined): string {
  if (!value) return "";
  if (!/<[a-z][\s\S]*>/i.test(value)) return escapeText(value).replaceAll("\n", "<br>");
  return sanitizeRichText(value);
}

/** The allowed part of an element's style, written out afresh. Mirrors RichText::documentStyle. */
function documentStyle(tag: string, element: Element): string {
  const declared = new Map(
    (element.getAttribute("style") ?? "").split(";").map((declaration) => {
      const colon = declaration.indexOf(":");
      return [declaration.slice(0, colon).trim().toLowerCase(), declaration.slice(colon + 1).trim()] as const;
    }),
  );

  if (ALIGNABLE_TAGS.has(tag)) {
    const align = (declared.get("text-align") ?? "").toLowerCase();
    return ["center", "right", "justify"].includes(align) ? `text-align: ${align}` : "";
  }
  if (tag !== "span") return "";

  const kept: string[] = [];
  const family = (declared.get("font-family") ?? "").split(",")[0].replaceAll(/["']/g, "").trim().toLowerCase();
  const font = DOCUMENT_FONTS.find((f) => f.toLowerCase() === family);
  if (font) kept.push(`font-family: ${font}`);

  const size = /^(\d+(?:\.\d+)?)(pt|px)$/i.exec(declared.get("font-size") ?? "");
  if (size) {
    const points = Math.round(Number(size[1]) * (size[2].toLowerCase() === "px" ? 0.75 : 1) * 2) / 2;
    kept.push(`font-size: ${Math.max(6, Math.min(72, points))}pt`);
  }
  return kept.join("; ");
}

function renderDocument(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return escapeText(node.textContent ?? "");
  if (!(node instanceof Element)) return "";
  const tag = node.tagName.toLowerCase();
  if (DROP_WITH_CONTENT.has(tag)) return "";

  const inner = Array.from(node.childNodes).map(renderDocument).join("");
  if (!DOCUMENT_TAGS.has(tag)) return inner;
  if (tag === "br" || tag === "hr") return `<${tag}>`;

  const style = documentStyle(tag, node);
  if (tag === "span" && !style) return inner;
  return style ? `<${tag} style="${style}">${inner}</${tag}>` : `<${tag}>${inner}</${tag}>`;
}

/**
 * Safe HTML for a document from the full editor: what sanitizeRichText
 * keeps, plus headings, typefaces, sizes and alignment.
 */
export function sanitizeDocument(html: string | null | undefined): string {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  return Array.from(doc.body.childNodes).map(renderDocument).join("").trim();
}

export const documentIsEmpty = richTextIsEmpty;
