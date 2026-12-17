import { apiClient } from "../../lib/api-client";

/** One address at a postcode, from Royal Mail's list. */
export interface FoundAddress {
  label: string;
  address_line_1: string;
  address_line_2: string | null;
  town: string | null;
  county: string | null;
  postcode: string;
  latitude: number | null;
  longitude: number | null;
}

export interface PostcodeResult {
  postcode: string;
  town: string | null;
  county: string | null;
  /** The middle of the postcode, not the front door. */
  latitude: number | null;
  longitude: number | null;
  addresses: FoundAddress[];
  /** False when the server has no address list to offer: the street is typed in. */
  has_address_list: boolean;
}

export interface FoundPlace {
  label: string;
  postcode: string | null;
  latitude: number;
  longitude: number;
}

export async function lookUpPostcode(postcode: string): Promise<PostcodeResult> {
  const { data } = await apiClient.get<{ data: PostcodeResult }>("/address-lookup/postcode", { params: { postcode } });
  return data.data;
}

/** A postcode, or the name of a town or village. */
export async function searchPlaces(q: string): Promise<FoundPlace[]> {
  const { data } = await apiClient.get<{ data: FoundPlace[] }>("/address-lookup/search", { params: { q } });
  return data.data;
}

/** What's at a point on the map, or null when no postcode is near it. */
export async function lookUpNearest(latitude: number, longitude: number): Promise<PostcodeResult | null> {
  const { data } = await apiClient.get<{ data: PostcodeResult | null }>("/address-lookup/nearest", { params: { latitude, longitude } });
  return data.data;
}
