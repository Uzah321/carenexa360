import { escapeHtml, fileSlug, htmlDocument, printHtmlDocument } from "../../lib/htmlDocument";
import { formatDate } from "../../lib/preferences";
import type { ServiceUser, ServiceUserContact } from "../../lib/types";
import {
  allergySummary,
  carersPerVisitText,
  conditionsOf,
  contactNumbers,
  contactsOfType,
  dnarState,
  emergencyContacts,
  fullName,
} from "./essentialInfo";

/**
 * The printable "My Essential Information" profile, laid out like the paper
 * sheet it replaces: two columns of brush-edged boxes on one
 * framed A4 page. Built from the client's saved record, and profile
 * information only: no care notes, visit logs, check-in records, maps or
 * geofence. Printed through the browser, where "Save as PDF" makes the PDF,
 * like the care plan and medical history.
 */

const COLOURS = { blue: "#517fad", green: "#73a244", red: "#ff3131", orange: "#ee8631" } as const;
type Colour = keyof typeof COLOURS;

/** The printable area of an A4 page inside the 8mm margins set below. */
const PAGE_WIDTH_MM = 194;
const PAGE_HEIGHT_MM = 280;

/** Scales tried, largest first, to get the profile onto one page. */
const FIT_STEPS = [1, 0.96, 0.92, 0.88, 0.84, 0.8];
/** Smaller than that is hard to read, so a longer profile runs over to more pages at this size. */
const MULTI_PAGE_FIT = 0.92;

/**
 * A rough, brush-painted square frame, used as a CSS border image. The
 * wobble is worked out from the seed, so a printout looks the same each time.
 */
function brushFrame(colour: string, seed: number): string {
  let state = seed;
  const wobble = (amount: number) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return (state / 2147483648 - 0.5) * 2 * amount;
  };
  const size = 400;
  const edge = (inset: number, amount: number) => {
    const near = inset;
    const far = size - inset;
    const points: string[] = [];
    const along = (from: number, to: number) => Array.from({ length: 40 }, (_, i) => from + ((to - from) * i) / 40);
    for (const x of along(near, far)) points.push(`${x.toFixed(1)},${(near + wobble(amount)).toFixed(1)}`);
    for (const y of along(near, far)) points.push(`${(far + wobble(amount)).toFixed(1)},${y.toFixed(1)}`);
    for (const x of along(far, near)) points.push(`${x.toFixed(1)},${(far + wobble(amount)).toFixed(1)}`);
    for (const y of along(far, near)) points.push(`${(near + wobble(amount)).toFixed(1)},${y.toFixed(1)}`);
    return `M${points.join("L")}Z`;
  };
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<path fill="${colour}" fill-rule="evenodd" d="${edge(5, 4)}${edge(22, 4)}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 28`;
}

/** Boxes and the page frame close off at the foot of each page and start again on the next. */
const MULTI_PAGE_STYLES = `
  .page, .box { -webkit-box-decoration-break: clone; box-decoration-break: clone; }
  .page { display: block; min-height: 0; }
  .columns { display: table; width: 100%; table-layout: fixed; border-spacing: 0; }
  .column { display: table-cell; vertical-align: top; }
  .column:first-child { padding-right: 3mm; }
  .column:last-child { padding-left: 3mm; }
  .box { break-inside: auto; margin-bottom: 2.5mm; }
  .box.centre { display: block; }
  .photo { break-inside: avoid; }
  .box h2 { break-after: avoid; }
`;

function styles(fit: number, onePage: boolean): string {
  const frames = (Object.keys(COLOURS) as Colour[])
    .map((name, i) => `.${name} { border-image: ${brushFrame(COLOURS[name], 7 + i * 31)} stretch; }`)
    .join("\n  ");

  return `
  @page { size: A4; margin: 8mm; }
  body { margin: 0; font-size: 10.5pt; color: #000; }
  .page { box-sizing: border-box; display: flex; flex-direction: column; zoom: ${fit}; width: ${(PAGE_WIDTH_MM / fit).toFixed(2)}mm; min-height: ${(PAGE_HEIGHT_MM / fit).toFixed(2)}mm; padding: 4mm 6mm 2mm; border: 8px solid ${COLOURS.blue}; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 8mm; padding: 2mm 3mm 4mm; }
  .top h1 { margin: 0; font-size: 24pt; letter-spacing: 0.5px; color: #9bb984; }
  .top .org { font-size: 13pt; font-weight: bold; text-align: right; }
  .columns { display: flex; flex: 1; gap: 6mm; align-items: stretch; }
  .column { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 2.5mm; }
  .box { border: 8px solid transparent; padding: 1.5mm 3mm; break-inside: avoid; overflow-wrap: anywhere; }
  .box.thin { border-width: 5px; text-align: center; }
  .box.grow { flex-grow: 1; }
  .box.centre { display: flex; flex-direction: column; justify-content: center; }
  ${frames}
  .photo { display: flex; align-items: center; justify-content: center; min-height: 52mm; }
  .photo img { width: 50mm; height: 50mm; object-fit: cover; border-radius: 50%; }
  .photo svg { width: 46mm; height: 46mm; }
  .box h2 { margin: 0 0 1.5mm; padding: 0; border: 0; font-size: 11pt; color: #000; text-align: center; }
  .box h2.next { margin-top: 2mm; }
  .box p { margin: 0 0 1.4mm; line-height: 1.4; }
  .box p:last-child { margin-bottom: 0; }
  .about p { margin-bottom: 2.4mm; }
  .alert { color: #e02020; }
  .risks { columns: 2; column-gap: 4mm; margin: 0; padding-left: 5mm; }
  .risks li { margin-bottom: 0.8mm; break-inside: avoid; }
  .footer { margin: 2mm 0 0; font-size: 7.5pt; color: #555; text-align: center; }
  .muted { color: #666; font-style: italic; }
${onePage ? "" : MULTI_PAGE_STYLES}`;
}

const NOT_RECORDED = '<span class="muted">Not recorded</span>';

const NO_PHOTO = `<svg viewBox="0 0 100 100" role="img" aria-label="No photo">
  <g fill="#6d6771"><path d="M26 39h14l4-8h15l4 8h3v-3h6v3h2a4 4 0 0 1 4 4v22a4 4 0 0 1-4 4H26a4 4 0 0 1-4-4V43a4 4 0 0 1 4-4z"/></g>
  <circle cx="51" cy="54" r="11" fill="#6d6771" stroke="#fff" stroke-width="3.5"/>
  <path d="M19 19 81 81" stroke="#fff" stroke-width="13"/>
  <path d="M19 19 81 81" stroke="#6d6771" stroke-width="8"/>
  <circle cx="50" cy="50" r="45" fill="none" stroke="#6d6771" stroke-width="8"/>
</svg>`;

function text(value: string | null | undefined): string {
  return value && value.trim() ? escapeHtml(value.trim()).replaceAll("\n", "<br>") : NOT_RECORDED;
}

function line(label: string, value: string | null | undefined, className = ""): string {
  return `<p${className ? ` class="${className}"` : ""}><b>${escapeHtml(label)}:</b> ${text(value)}</p>`;
}

/** A line left off altogether when there's nothing to say. */
function optionalLine(label: string, value: string | null | undefined): string {
  return value && value.trim() ? line(label, value) : "";
}

function block(label: string, value: string | null | undefined): string {
  return `<p><b>${escapeHtml(label)}:</b><br>${text(value)}</p>`;
}

/** "Grace Chikafu (Daughter), 12 High Street - 07700 900123" */
function contactText(contact: ServiceUserContact, withAddress = false): string {
  const who = [contact.name, contact.organisation].filter(Boolean).join(", ");
  const where = withAddress && contact.address ? `, ${contact.address.trim().replace(/\s*\n\s*/g, ", ")}` : "";
  const numbers = contactNumbers(contact);
  return `${who}${contact.relationship ? ` (${contact.relationship})` : ""}${where}${numbers ? ` - ${numbers}` : ""}`;
}

function need(title: string, value: string | null, colour: Colour): string {
  return `<section class="box thin grow centre ${colour}"><h2>${escapeHtml(title)}</h2><p>${text(value)}</p></section>`;
}

/** 1950-01-31 as 31/01/1950, the way the sheet writes it. */
function dayMonthYear(iso: string | null): string | null {
  return iso ? iso.split("-").reverse().join("/") : null;
}

export function clientProfileHtml(
  serviceUser: ServiceUser,
  contacts: ServiceUserContact[],
  organisationName: string | null,
  photo: string | null,
  fit = 1,
  onePage = true,
): string {
  const name = fullName(serviceUser);
  const dnar = dnarState(serviceUser);
  const gps = contactsOfType(contacts, "gp");
  const pharmacies = contactsOfType(contacts, "pharmacy");
  const emergency = emergencyContacts(contacts);
  const nextOfKin = emergency.filter((c) => c.type === "next_of_kin");
  const otherEmergency = emergency.filter((c) => c.type !== "next_of_kin");
  const risks = serviceUser.immediate_risks ?? [];
  const list = (people: ServiceUserContact[], withAddress = false) => people.map((c) => contactText(c, withAddress)).join("; ") || null;

  const photoBox = `<section class="box green photo grow">${photo ? `<img src="${photo}" alt="">` : NO_PHOTO}</section>`;

  const personalBox = `<section class="box blue about grow centre">${[
    line("Name", name),
    line("Preferred Name", serviceUser.preferred_name),
    line("DOB", dayMonthYear(serviceUser.date_of_birth)),
    line("Pronouns", serviceUser.pronouns),
    line("NHS Number", serviceUser.nhs_number),
    line("Ethnicity", serviceUser.ethnicity),
    line("Language", serviceUser.language),
    line("Interpreter Needs", serviceUser.interpreter_needs),
    line("Religious Background", serviceUser.religious_background),
    optionalLine("Address", serviceUser.address),
    optionalLine("Phone", serviceUser.phone),
    optionalLine("Email", serviceUser.email),
  ].join("")}</section>`;

  const medicationBox = `<section class="box red about grow"><h2>My Medication</h2>${[
    block("Where is my medication stored", serviceUser.medication_storage),
    block(
      "How I take my medication and support I require",
      [serviceUser.medication_how_taken, serviceUser.medication_support].filter(Boolean).join("\n"),
    ),
    line("Frequency of my medication", serviceUser.medication_frequency),
    optionalLine("My pharmacy", list(pharmacies)),
  ].join("")}</section>`;

  const importantBox = `<section class="box green"><h2>Important information about me</h2>${[
    line("Medical Condition", conditionsOf(serviceUser).join(", "), "alert"),
    line("Allergies", allergySummary(serviceUser), "alert"),
    line("DNAR in place", dnar === "in_place" ? "Yes" : dnar === "not_in_place" ? "No" : null, "alert"),
    line("I live with", serviceUser.living_arrangements),
    line("GP", list(gps, true)),
    `<h2 class="next">Emergency Contact</h2>`,
    line("Next of Kin", list(nextOfKin) ?? "No next of kin recorded"),
    optionalLine("Also call", list(otherEmergency)),
  ].join("")}</section>`;

  const visitsBox = `<section class="box green about grow"><h2>Important Information about my visits</h2>${[
    line("Preference of carers", serviceUser.carer_preferences),
    line("Number of visits per day", serviceUser.visit_pattern),
    line("Number of carers per visit", carersPerVisitText(serviceUser)),
    `<p><b>Immediate Risks:</b>${risks.length === 0 ? ` ${NOT_RECORDED}` : ""}</p>`,
    risks.length > 0
      ? // Long risks written with a slash can break onto a second line after it.
        `<ul class="risks">${risks.map((risk) => `<li>${escapeHtml(risk).replaceAll("/", "/<wbr>")}</li>`).join("")}</ul>`
      : "",
  ].join("")}</section>`;

  const body = `
    <div class="page blue">
      <div class="top">
        <h1>My Essential Information</h1>
        ${organisationName ? `<div class="org">${escapeHtml(organisationName)}</div>` : ""}
      </div>
      <div class="columns">
        <div class="column">${photoBox}${medicationBox}${visitsBox}</div>
        <div class="column">${personalBox}${importantBox}${[
          need("My Communication", serviceUser.communication_needs, "orange"),
          need("My Sensory Needs and Cognition", serviceUser.sensory_cognition_needs, "blue"),
          need("My Toileting/Personal Hygiene needs", serviceUser.personal_care_needs, "green"),
          need("My Nutrition and Hydration Needs", serviceUser.dietary_needs, "orange"),
          need("My Mobility and Transfers needs", serviceUser.mobility_notes, "blue"),
        ].join("")}</div>
      </div>
      <p class="footer">Printed ${escapeHtml(formatDate(new Date()))} from ${escapeHtml(name)}'s record in CareNexa360.</p>
    </div>
  `;

  return htmlDocument(`My Essential Information — ${name}`, body, styles(fit, onePage));
}

/** Reads the photo into the document itself, so it prints without another request. */
async function photoDataUrl(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const response = await fetch(url, { credentials: "same-origin" });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** The largest scale that keeps the profile on one page, found by laying it out off-screen; null if none does. */
function fitToOnePage(html: string): number | null {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;left:-10000px;top:0;width:400mm;height:300mm;border:0;visibility:hidden;";
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument;
    if (!doc) return 1;
    doc.open();
    doc.write(html);
    doc.close();
    const page = doc.querySelector<HTMLElement>(".page");
    if (!page) return 1;

    // Measured unscaled: at scale f there's 1/f as much room both ways.
    page.style.zoom = "1";
    page.style.minHeight = "0";
    const pxPerMm = 96 / 25.4;
    return (
      FIT_STEPS.find((fit) => {
        page.style.width = `${PAGE_WIDTH_MM / fit}mm`;
        return page.offsetHeight <= (PAGE_HEIGHT_MM / fit) * pxPerMm;
      }) ?? null
    );
  } finally {
    iframe.remove();
  }
}

/** Builds the profile from what's saved now and opens the print dialog ("Save as PDF"). */
export async function printClientProfile(
  serviceUser: ServiceUser,
  contacts: ServiceUserContact[],
  organisationName: string | null,
): Promise<void> {
  const photo = await photoDataUrl(serviceUser.photo_url);
  const build = (fit: number, onePage: boolean) => clientProfileHtml(serviceUser, contacts, organisationName, photo, fit, onePage);
  const fit = fitToOnePage(build(1, true));
  printHtmlDocument(
    fit === null ? build(MULTI_PAGE_FIT, false) : build(fit, true),
    fileSlug(`my-essential-information-${fullName(serviceUser)}`),
  );
}
