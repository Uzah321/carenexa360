import { escapeHtml, fileSlug, htmlDocument, printHtmlDocument } from "../../lib/htmlDocument";
import { formatDate } from "../../lib/preferences";
import type { ServiceUser, ServiceUserContact } from "../../lib/types";
import {
  ageFrom,
  allergySummary,
  carersPerVisitText,
  conditionsOf,
  contactNumbers,
  contactsOfType,
  dnarState,
  emergencyContacts,
  fullName,
  initials,
} from "./essentialInfo";

/**
 * The printable "My Essential Information" profile: who the client is
 * across the top, then what anyone must know before doing anything (DNAR,
 * allergies, conditions), then how to look after them. Built from the
 * client's saved record, and profile information only: no care notes, visit
 * logs, check-in records, maps or geofence. Printed through the browser,
 * where "Save as PDF" makes the PDF, like the care plan and medical history.
 */

/** The printable area of an A4 page inside the 9mm margins set below. */
const PAGE_WIDTH_MM = 192;
const PAGE_HEIGHT_MM = 278;

/** Scales tried, largest first: a short profile prints bigger, a long one shrinks to fit one page. */
const FIT_STEPS = [1.16, 1.12, 1.08, 1.04, 1, 0.96, 0.92, 0.88, 0.84];
/** Smaller than that is hard to read, so a longer profile runs over to more pages at this size. */
const MULTI_PAGE_FIT = 0.96;

/** Cards close off at the foot of each page and start again on the next. */
const MULTI_PAGE_STYLES = `
  .page { display: block; min-height: 0; }
  .banner, .alerts { margin-bottom: 4mm; }
  .columns { display: table; width: 100%; table-layout: fixed; }
  .column { display: table-cell; vertical-align: top; }
  .column.about { width: 44%; padding-right: 2mm; }
  .column.care { padding-left: 2mm; }
  .card, .card.grow, .card.grow > .inside { display: block; }
  .card { margin-bottom: 4mm; break-inside: auto; }
  .card, .inside { -webkit-box-decoration-break: clone; box-decoration-break: clone; }
  .stack > div { break-inside: avoid; }
  .card h2, .need h3 { break-after: avoid; }
`;

function styles(fit: number, onePage: boolean): string {
  return `
  @page { size: A4; margin: 9mm; }
  body { margin: 0; font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; font-size: 9.5pt; line-height: 1.4; color: #29183a; }
  .page { box-sizing: border-box; display: flex; flex-direction: column; gap: 4mm; zoom: ${fit}; width: ${(PAGE_WIDTH_MM / fit).toFixed(2)}mm; min-height: ${(PAGE_HEIGHT_MM / fit).toFixed(2)}mm; }
  p { margin: 0; }

  .banner { display: flex; align-items: center; gap: 5mm; padding: 4.5mm 6mm; background: #32144c; border-bottom: 1.2mm solid #ecae30; border-radius: 3mm; color: #fff; }
  .face { flex: none; width: 25mm; height: 25mm; border: 0.8mm solid #ecae30; border-radius: 50%; overflow: hidden; background: #f1eafe; color: #743bb6; font-size: 24pt; font-weight: bold; line-height: 25mm; text-align: center; }
  .face img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .who { flex: 1; min-width: 0; }
  .eyebrow { font-size: 8pt; font-weight: 600; letter-spacing: 0.6pt; text-transform: uppercase; color: #ecae30; }
  .who h1 { margin: 0 0 0.5mm; font-size: 22pt; line-height: 1.15; color: #fff; }
  .facts { color: #e6d9f7; }
  .facts span + span::before { content: "\\00b7"; margin: 0 1.6mm; }
  .org { flex: none; max-width: 42mm; font-size: 10.5pt; font-weight: 600; text-align: right; }

  .alerts { display: flex; align-items: stretch; border: 0.5mm solid #b3203a; border-radius: 3mm; overflow: hidden; }
  .alerts > div { flex: 1 1 0; padding: 2mm 4mm; background: #fff5f5; }
  .alerts > div + div { border-left: 0.3mm solid #e3aab3; }
  .alerts .dnar { flex: 0 0 34mm; }
  .alerts .dnar.in-place { background: #b3203a; color: #fff; }
  .alerts .conditions { flex-grow: 2.2; }
  .alerts h2 { margin: 0; padding: 0; border: 0; font-size: 7.5pt; letter-spacing: 0.5pt; text-transform: uppercase; color: #b3203a; }
  .alerts .in-place h2 { color: #fff; }
  .alerts p { font-weight: 600; }

  .columns { display: flex; flex: 1; gap: 4mm; align-items: stretch; }
  .column { min-width: 0; display: flex; flex-direction: column; gap: 4mm; }
  .column.about { flex: 0 0 44%; }
  .column.care { flex: 1; }
  .card { border: 0.3mm solid #d9cbe8; border-radius: 3mm; break-inside: avoid; overflow-wrap: anywhere; }
  .card.grow, .card.grow > .inside { flex-grow: 1; display: flex; flex-direction: column; }
  .card.grow .need { flex-grow: 1; }
  .card > h2 { margin: 0; padding: 1.6mm 4mm; border: 0; border-left: 1.4mm solid #743bb6; border-radius: 2.7mm 2.7mm 0 0; background: #f3ecfb; font-size: 10.5pt; color: #4b2178; }
  .card > .inside { padding: 2.4mm 4mm 2.8mm; }

  dl { margin: 0; }
  .rows > div { display: flex; gap: 3mm; padding: 0.8mm 0; }
  .rows dt { flex: 0 0 27mm; color: #6a5c7b; }
  .rows dd { flex: 1; min-width: 0; margin: 0; font-weight: 600; }
  .stack > div + div { margin-top: 1.8mm; }
  .stack dt { font-size: 8pt; font-weight: 600; color: #743bb6; }
  .stack dd { margin: 0; }

  .chips { display: flex; flex-wrap: wrap; gap: 1.2mm; margin-top: 0.8mm; }
  .chips span { padding: 0.4mm 2.2mm; border: 0.3mm solid #e3aab3; border-radius: 3mm; background: #fff5f5; font-size: 8.5pt; font-weight: 600; color: #8c1a30; }
  .need + .need { margin-top: 2mm; padding-top: 2mm; border-top: 0.3mm solid #eae1f3; }
  .need h3 { margin: 0; font-size: 9.5pt; color: #743bb6; }

  .footer { display: flex; justify-content: space-between; font-size: 7.5pt; color: #6a5c7b; }
  .muted { font-weight: normal; font-style: italic; color: #6a5c7b; }
  .in-place .muted { color: inherit; }
${onePage ? "" : MULTI_PAGE_STYLES}`;
}

const NOT_RECORDED = '<span class="muted">Not recorded</span>';

function text(value: string | null | undefined): string {
  return value && value.trim() ? escapeHtml(value.trim()).replaceAll("\n", "<br>") : NOT_RECORDED;
}

/** A label and what's recorded for it; `optional` leaves it off when nothing is. */
function item(label: string, value: string | null | undefined, optional = false): string {
  if (optional && !value?.trim()) return "";
  return `<div><dt>${escapeHtml(label)}</dt><dd>${text(value)}</dd></div>`;
}

function card(title: string, content: string, grow = false): string {
  return `<section class="card${grow ? " grow" : ""}"><h2>${escapeHtml(title)}</h2><div class="inside">${content}</div></section>`;
}

/** "Grace Chikafu, daughter" on one line, then where and how to reach them. */
function contactText(contact: ServiceUserContact, withAddress = false): string {
  const who = [contact.name, contact.organisation].filter(Boolean).join(", ");
  const reach = [withAddress ? contact.address?.trim().replace(/\s*\n\s*/g, ", ") : null, contactNumbers(contact)].filter(Boolean);
  return [`${who}${contact.relationship ? ` (${contact.relationship})` : ""}`, ...reach].join("\n");
}

const contactList = (people: ServiceUserContact[], withAddress = false) =>
  people.map((contact) => contactText(contact, withAddress)).join("\n") || null;

export function clientProfileHtml(
  serviceUser: ServiceUser,
  contacts: ServiceUserContact[],
  organisationName: string | null,
  photo: string | null,
  fit = 1,
  onePage = true,
): string {
  const name = fullName(serviceUser);
  const age = ageFrom(serviceUser.date_of_birth);
  const dnar = dnarState(serviceUser);
  const emergency = emergencyContacts(contacts);
  const nextOfKin = emergency.filter((c) => c.type === "next_of_kin");
  const otherEmergency = emergency.filter((c) => c.type !== "next_of_kin");
  const risks = serviceUser.immediate_risks ?? [];

  const facts = [
    serviceUser.preferred_name ? `Please call me <b>${escapeHtml(serviceUser.preferred_name)}</b>` : "",
    serviceUser.date_of_birth
      ? `Born ${escapeHtml(formatDate(serviceUser.date_of_birth))}${age !== null ? ` (age ${age})` : ""}`
      : "Date of birth not recorded",
    serviceUser.nhs_number ? `NHS ${escapeHtml(serviceUser.nhs_number)}` : "NHS number not recorded",
  ].filter(Boolean);

  const banner = `
    <header class="banner">
      <div class="face">${photo ? `<img src="${photo}" alt="">` : escapeHtml(initials(serviceUser))}</div>
      <div class="who">
        <p class="eyebrow">My essential information</p>
        <h1>${escapeHtml(name)}</h1>
        <p class="facts">${facts.map((fact) => `<span>${fact}</span>`).join("")}</p>
      </div>
      ${organisationName ? `<div class="org">${escapeHtml(organisationName)}</div>` : ""}
    </header>`;

  const alerts = `
    <div class="alerts">
      <div class="dnar${dnar === "in_place" ? " in-place" : ""}"><h2>DNAR</h2><p>${text(
        dnar === "in_place" ? "In place" : dnar === "not_in_place" ? "Not in place" : dnar === "not_confirmed" ? "Not yet confirmed" : null,
      )}</p></div>
      <div><h2>Allergies</h2><p>${text(allergySummary(serviceUser))}</p></div>
      <div class="conditions"><h2>Medical conditions</h2><p>${text(conditionsOf(serviceUser).join(", "))}</p></div>
    </div>`;

  const aboutMe = `<dl class="rows">${[
    item("Pronouns", serviceUser.pronouns),
    item("Ethnicity", serviceUser.ethnicity),
    item("Religion", serviceUser.religious_background),
    item("Language", serviceUser.language),
    item("Interpreter", serviceUser.interpreter_needs),
    item("Living", serviceUser.living_arrangements),
    item("Address", serviceUser.address, true),
    item("Phone", serviceUser.phone, true),
    item("Email", serviceUser.email, true),
  ].join("")}</dl>`;

  const medication = `<dl class="stack">${[
    item("Where it's kept", serviceUser.medication_storage),
    // One or the other is often left blank because the first says it all.
    item("How I take it", serviceUser.medication_how_taken, Boolean(serviceUser.medication_support)),
    item("Help I need from carers", serviceUser.medication_support, Boolean(serviceUser.medication_how_taken)),
    item("How often", serviceUser.medication_frequency),
  ].join("")}</dl>`;

  const people = `<dl class="stack">${[
    item("GP", contactList(contactsOfType(contacts, "gp"), true)),
    item("Next of kin", contactList(nextOfKin)),
    item("Other emergency contacts", contactList(otherEmergency), true),
    item("Pharmacy", contactList(contactsOfType(contacts, "pharmacy")), true),
  ].join("")}</dl>`;

  const visits = `<dl class="stack">${[
    // First, because it can be a rule about who may come at all.
    item("Carer preferences", serviceUser.carer_preferences),
    item("When I'm visited", serviceUser.visit_pattern),
    item("Carers at each visit", carersPerVisitText(serviceUser)),
  ].join("")}</dl>`;

  const watchFor =
    risks.length > 0
      ? `<div class="chips">${risks.map((risk) => `<span>${escapeHtml(risk)}</span>`).join("")}</div>`
      : `<p>${NOT_RECORDED}</p>`;

  const support = [
    ["Moving around", serviceUser.mobility_notes],
    ["Toilet and personal hygiene", serviceUser.personal_care_needs],
    ["Food and drink", serviceUser.dietary_needs],
    ["Communicating", serviceUser.communication_needs],
    ["Senses, memory and thinking", serviceUser.sensory_cognition_needs],
  ]
    .map(([title, value]) => `<div class="need"><h3>${escapeHtml(title)}</h3><p>${text(value)}</p></div>`)
    .join("");

  const body = `
    <div class="page">
      ${banner}
      ${alerts}
      ${card("Immediate risks", watchFor)}
      <div class="columns">
        <div class="column about">
          ${card("About me", aboutMe)}
          ${card("My medication", medication)}
          ${card("People to contact", people, true)}
        </div>
        <div class="column care">
          ${card("My visits", visits)}
          ${card("How to support me", support, true)}
        </div>
      </div>
      <div class="footer">
        <span>Confidential: contains personal and health information</span>
        <span>Printed from CareNexa360, ${escapeHtml(formatDate(new Date()))}</span>
      </div>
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
