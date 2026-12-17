import type { ServiceUser } from "../../lib/types";
import type { ServiceUserInput } from "../service-users/api";

/** A UK postcode anywhere in some text. */
const POSTCODE = /\b([a-z]{1,2}\d[a-z\d]?)\s*(\d[a-z]{2})\b/i;

export interface AddressValue {
  address_line_1: string;
  address_line_2: string;
  town: string;
  county: string;
  postcode: string;
  latitude: number | null;
  longitude: number | null;
}

export const ADDRESS_PARTS = ["address_line_1", "address_line_2", "town", "county", "postcode"] as const;

export const EMPTY_ADDRESS: AddressValue = {
  address_line_1: "",
  address_line_2: "",
  town: "",
  county: "",
  postcode: "",
  latitude: null,
  longitude: null,
};

export function findPostcode(text: string): string | null {
  const match = text.match(POSTCODE);
  return match ? `${match[1]} ${match[2]}`.toUpperCase() : null;
}

/**
 * The client's address for the form. One saved before it had separate parts
 * is shared out between the boxes in the order it was written, for someone
 * to check; it isn't saved that way unless they change it.
 */
export function addressFrom(serviceUser: ServiceUser): AddressValue {
  const pin = { latitude: serviceUser.latitude, longitude: serviceUser.longitude };
  if (ADDRESS_PARTS.some((part) => serviceUser[part]) || !serviceUser.address) {
    return {
      address_line_1: serviceUser.address_line_1 ?? "",
      address_line_2: serviceUser.address_line_2 ?? "",
      town: serviceUser.town ?? "",
      county: serviceUser.county ?? "",
      postcode: serviceUser.postcode ?? "",
      ...pin,
    };
  }

  const postcode = findPostcode(serviceUser.address) ?? "";
  const lines = serviceUser.address
    .replace(POSTCODE, "")
    .split(/[\n,]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const [first = "", ...rest] = lines;
  const town = rest.pop() ?? "";
  return { address_line_1: first, address_line_2: rest.join(", "), town, county: "", postcode, ...pin };
}

/** Only what changed, so an address nobody touched is never rewritten. */
export function addressInput(value: AddressValue, saved: AddressValue): Partial<ServiceUserInput> {
  const partsChanged = ADDRESS_PARTS.some((part) => value[part].trim() !== saved[part]);
  const pinMoved = value.latitude !== saved.latitude || value.longitude !== saved.longitude;
  return {
    ...(partsChanged ? Object.fromEntries(ADDRESS_PARTS.map((part) => [part, value[part].trim() || null])) : {}),
    ...(pinMoved ? { latitude: value.latitude, longitude: value.longitude } : {}),
  };
}

export function addressText(value: AddressValue): string {
  return ADDRESS_PARTS.map((part) => value[part].trim())
    .filter(Boolean)
    .join(", ");
}
