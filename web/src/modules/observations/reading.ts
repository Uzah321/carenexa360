import type { Observation, ObservationType } from "../../lib/types";
import { WOUND_STAGE_LABELS } from "./wound";

export function observationLabel(type: ObservationType): string {
  return type === "news2" ? "NEWS2 full set" : type.replaceAll("_", " ");
}

/** A reading as one line of text: "130/80 mmHg", "72 bpm", "Left heel · 2×1 cm · Category 2". */
export function readingText(observation: Pick<Observation, "type" | "value" | "unit">): string {
  const v = observation.value;
  if (observation.type === "blood_pressure") return `${v.systolic}/${v.diastolic} mmHg`;
  if (observation.type === "news2") {
    return `RR ${v.respiration_rate} · SpO₂ ${v.spo2}%${v.on_oxygen ? " (O₂)" : ""} · BP ${v.systolic} · P ${v.pulse} · T ${v.temperature}°C`;
  }
  if (observation.type === "wound") {
    const size = v.length_cm && v.width_cm ? ` · ${v.length_cm}×${v.width_cm}${v.depth_cm ? `×${v.depth_cm}` : ""} cm` : "";
    const stage = v.stage ? ` · ${WOUND_STAGE_LABELS[String(v.stage)] ?? v.stage}` : "";
    return `${v.site}${size}${stage}`;
  }
  const oxygen = observation.type === "oxygen_saturation" && v.on_oxygen === true ? " on O₂" : "";
  return `${v.value}${observation.unit ? ` ${observation.unit}` : ""}${oxygen}`;
}
