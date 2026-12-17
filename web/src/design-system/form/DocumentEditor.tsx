import { Highlight } from "@tiptap/extension-highlight";
import { Placeholder } from "@tiptap/extension-placeholder";
import { TextAlign } from "@tiptap/extension-text-align";
import { FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Highlighter,
  Italic,
  List,
  ListOrdered,
  Minus,
  Redo2,
  RemoveFormatting,
  Underline,
  Undo2,
} from "lucide-react";
import type { ReactNode } from "react";
import { DOCUMENT_FONTS, documentIsEmpty, sanitizeDocument } from "../../lib/richText";

const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36];
/** What text is before anyone changes it; matches .document-text and the PDF. */
const DEFAULT_SIZE = 11;
const DEFAULT_FONT = "Arial";

const BLOCKS = [
  { value: "paragraph", label: "Normal text" },
  { value: "1", label: "Heading 1" },
  { value: "2", label: "Heading 2" },
  { value: "3", label: "Heading 3" },
] as const;

const EXTENSIONS = [
  StarterKit.configure({ heading: { levels: [1, 2, 3] }, code: false, codeBlock: false, link: false }),
  TextStyle,
  FontFamily,
  FontSize,
  Highlight,
  TextAlign.configure({ types: ["heading", "paragraph"] }),
];

interface DocumentEditorProps {
  id: string;
  /** What the editor starts with. It keeps its own copy from then on. */
  initialValue: string;
  onChange: (html: string) => void;
  placeholder?: string;
  "aria-label": string;
}

/**
 * A word-processor-style editor for a whole written document: styles,
 * typefaces, sizes, lists and alignment, on a page. RichTextEditor is the
 * smaller one, for a field within a form.
 *
 * Import it with React.lazy: the editor is large, and only needed once
 * someone opens a document to write in.
 */
export default function DocumentEditor({ id, initialValue, onChange, placeholder, ...rest }: DocumentEditorProps) {
  const editor = useEditor({
    extensions: [...EXTENSIONS, Placeholder.configure({ placeholder: placeholder ?? "" })],
    content: sanitizeDocument(initialValue),
    editorProps: {
      attributes: {
        id,
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": rest["aria-label"],
        class: "document-text min-h-[26rem] focus:outline-none",
      },
    },
    onUpdate: ({ editor: current }) => {
      const html = current.getHTML();
      onChange(documentIsEmpty(html) ? "" : sanitizeDocument(html));
    },
  });

  return (
    <div className="rounded-lg border border-line shadow-sm focus-within:border-teal focus-within:ring-1 focus-within:ring-teal">
      <Toolbar editor={editor} />
      <div className="max-h-[70vh] overflow-y-auto rounded-b-lg bg-paper p-3 sm:p-6">
        <div
          className="mx-auto max-w-[50rem] cursor-text border border-line bg-white px-5 py-6 shadow-sm sm:px-12 sm:py-10"
          // Clicking the page's margin carries on writing, as it would in Word.
          onClick={(event) => event.target === event.currentTarget && editor.commands.focus("end")}
        >
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}

function ToolButton({ label, isOn, disabled, onClick, children }: { label: string; isOn?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={isOn}
      disabled={disabled}
      // Keeps the selection in the document while clicking.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`rounded-lg p-1.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal disabled:cursor-not-allowed disabled:opacity-40 ${
        isOn ? "bg-tealtint text-teal" : "text-inksoft hover:bg-white hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span className="mx-1 h-5 w-px bg-line" aria-hidden />;
}

const PICKER =
  "h-8 rounded-lg border border-line bg-white px-2 text-sm text-ink focus:border-teal focus:outline-none focus:ring-1 focus:ring-teal";

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const style = e.getAttributes("textStyle") as { fontFamily?: string | null; fontSize?: string | null };
      const level = ([1, 2, 3] as const).find((l) => e.isActive("heading", { level: l }));
      return {
        block: level ? String(level) : "paragraph",
        font: DOCUMENT_FONTS.find((font) => font.toLowerCase() === (style.fontFamily ?? "").split(",")[0].replaceAll(/["']/g, "").trim().toLowerCase()) ?? "",
        size: style.fontSize ? String(Number.parseFloat(style.fontSize)) : "",
        bold: e.isActive("bold"),
        italic: e.isActive("italic"),
        underline: e.isActive("underline"),
        highlight: e.isActive("highlight"),
        bullets: e.isActive("bulletList"),
        numbers: e.isActive("orderedList"),
        align: (["center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left",
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
      };
    },
  });
  const run = () => editor.chain().focus();
  const icon = "h-4 w-4";

  return (
    <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 rounded-t-lg border-b border-line bg-paper/60 px-2 py-1.5">
      <ToolButton label="Undo" disabled={!state.canUndo} onClick={() => run().undo().run()}>
        <Undo2 className={icon} />
      </ToolButton>
      <ToolButton label="Redo" disabled={!state.canRedo} onClick={() => run().redo().run()}>
        <Redo2 className={icon} />
      </ToolButton>
      <Divider />
      <select
        aria-label="Text style"
        className={PICKER}
        value={state.block}
        onChange={(e) =>
          e.target.value === "paragraph"
            ? run().setParagraph().run()
            : run()
                .setHeading({ level: Number(e.target.value) as 1 | 2 | 3 })
                .run()
        }
      >
        {BLOCKS.map((block) => (
          <option key={block.value} value={block.value}>
            {block.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Font"
        className={`${PICKER} ml-1 w-36`}
        value={state.font || DEFAULT_FONT}
        style={{ fontFamily: state.font || DEFAULT_FONT }}
        onChange={(e) => (e.target.value === DEFAULT_FONT ? run().unsetFontFamily().run() : run().setFontFamily(e.target.value).run())}
      >
        {DOCUMENT_FONTS.map((font) => (
          <option key={font} value={font} style={{ fontFamily: font }}>
            {font}
          </option>
        ))}
      </select>
      <select
        aria-label="Font size"
        className={`${PICKER} ml-1 w-16`}
        // A heading's own size isn't a font size anyone chose.
        value={state.size || (state.block === "paragraph" ? String(DEFAULT_SIZE) : "")}
        onChange={(e) => run().setFontSize(`${e.target.value}pt`).run()}
      >
        {state.size === "" && state.block !== "paragraph" && <option value="">Auto</option>}
        {/* A size that came in with pasted text. */}
        {state.size !== "" && !SIZES.includes(Number(state.size)) && <option value={state.size}>{state.size}</option>}
        {SIZES.map((size) => (
          <option key={size} value={size}>
            {size}
          </option>
        ))}
      </select>
      <Divider />
      <ToolButton label="Bold" isOn={state.bold} onClick={() => run().toggleBold().run()}>
        <Bold className={icon} />
      </ToolButton>
      <ToolButton label="Italic" isOn={state.italic} onClick={() => run().toggleItalic().run()}>
        <Italic className={icon} />
      </ToolButton>
      <ToolButton label="Underline" isOn={state.underline} onClick={() => run().toggleUnderline().run()}>
        <Underline className={icon} />
      </ToolButton>
      <ToolButton label="Highlight" isOn={state.highlight} onClick={() => run().toggleHighlight().run()}>
        <Highlighter className={icon} />
      </ToolButton>
      <Divider />
      <ToolButton label="Bulleted list" isOn={state.bullets} onClick={() => run().toggleBulletList().run()}>
        <List className={icon} />
      </ToolButton>
      <ToolButton label="Numbered list" isOn={state.numbers} onClick={() => run().toggleOrderedList().run()}>
        <ListOrdered className={icon} />
      </ToolButton>
      <Divider />
      <ToolButton label="Align left" isOn={state.align === "left"} onClick={() => run().unsetTextAlign().run()}>
        <AlignLeft className={icon} />
      </ToolButton>
      <ToolButton label="Centre" isOn={state.align === "center"} onClick={() => run().setTextAlign("center").run()}>
        <AlignCenter className={icon} />
      </ToolButton>
      <ToolButton label="Align right" isOn={state.align === "right"} onClick={() => run().setTextAlign("right").run()}>
        <AlignRight className={icon} />
      </ToolButton>
      <ToolButton label="Justify" isOn={state.align === "justify"} onClick={() => run().setTextAlign("justify").run()}>
        <AlignJustify className={icon} />
      </ToolButton>
      <Divider />
      <ToolButton label="Line across the page" onClick={() => run().setHorizontalRule().run()}>
        <Minus className={icon} />
      </ToolButton>
      <ToolButton label="Clear formatting" onClick={() => run().unsetAllMarks().clearNodes().unsetTextAlign().run()}>
        <RemoveFormatting className={icon} />
      </ToolButton>
    </div>
  );
}
