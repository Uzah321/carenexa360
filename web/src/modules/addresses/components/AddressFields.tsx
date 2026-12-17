import { MapPin, Search } from "lucide-react";
import { useState } from "react";
import { Alert, Button, FormField, Input, Select } from "../../../design-system";
import { apiErrorMessage } from "../../../lib/api-error";
import { lookUpPostcode, type PostcodeResult } from "../api";
import { addressText, findPostcode, type AddressValue } from "../address";
import { LocationPickerModal, type PickedLocation } from "./LocationPickerModal";

/**
 * A client's address, three ways in: look up a postcode and choose from the
 * list, find it on the map, or type it. They all fill in the same boxes,
 * which can be corrected by hand afterwards.
 *
 * Looking up a postcode never moves the map pin, since that position is
 * only the middle of the postcode and carers have to check in within a set
 * distance of the pin. Only the map does, where someone has seen the home.
 */
export function AddressFields({
  idPrefix,
  value,
  onChange,
  errors = {},
}: {
  idPrefix: string;
  value: AddressValue;
  onChange: (value: AddressValue) => void;
  errors?: Record<string, string>;
}) {
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<PostcodeResult | null>(null);
  const [isLooking, setIsLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isMapOpen, setIsMapOpen] = useState(false);
  // The address has changed since the pin was last set, so it may be for somewhere else.
  const [pinIsStale, setPinIsStale] = useState(false);

  const hasPin = value.latitude !== null && value.longitude !== null;

  function setPart(part: keyof AddressValue, text: string) {
    onChange({ ...value, [part]: text });
    setPinIsStale(hasPin);
  }

  async function find() {
    setError(null);
    setResult(null);
    if (!search.trim()) {
      setError("Enter a postcode to look up, such as BL2 5EE.");
      return;
    }
    setIsLooking(true);
    try {
      const found = await lookUpPostcode(search);
      setResult(found);
      setSearch(found.postcode);
      setPinIsStale(hasPin);
      if (!found.has_address_list) {
        onChange({ ...value, town: found.town ?? value.town, county: found.county ?? value.county, postcode: found.postcode });
      }
    } catch (err) {
      setError(apiErrorMessage(err, "Couldn't look up that postcode. You can still type the address in."));
    } finally {
      setIsLooking(false);
    }
  }

  function chooseAddress(index: string) {
    const chosen = index === "" ? null : result?.addresses[Number(index)];
    if (!chosen) return;
    onChange({
      ...value,
      address_line_1: chosen.address_line_1,
      address_line_2: chosen.address_line_2 ?? "",
      town: chosen.town ?? "",
      county: chosen.county ?? "",
      postcode: chosen.postcode,
    });
    setPinIsStale(hasPin);
  }

  function usePicked({ latitude, longitude, address }: PickedLocation) {
    setIsMapOpen(false);
    setPinIsStale(false);
    onChange({
      ...value,
      latitude,
      longitude,
      ...(address
        ? {
            // The map knows the street only when one was picked from the list.
            address_line_1: address.address_line_1 ?? value.address_line_1,
            address_line_2: address.address_line_1 ? (address.address_line_2 ?? "") : value.address_line_2,
            town: address.town ?? value.town,
            county: address.county ?? value.county,
            postcode: address.postcode ?? value.postcode,
          }
        : {}),
    });
  }

  const near = result?.latitude != null && result.longitude != null ? { lat: result.latitude, lng: result.longitude } : null;

  return (
    <div>
      <div className="mb-4 rounded-lg border border-line bg-paper/60 p-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor={`${idPrefix}-postcode-search`} className="mb-1 block text-sm font-medium text-ink">
              Find by postcode
            </label>
            <div className="flex gap-2">
              <Input
                id={`${idPrefix}-postcode-search`}
                placeholder="e.g. BL2 5EE"
                autoComplete="off"
                className="bg-white uppercase placeholder:normal-case"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  // Enter looks up the postcode rather than saving the whole form.
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void find();
                  }
                }}
              />
              <Button type="button" variant="secondary" onClick={() => void find()} isLoading={isLooking}>
                <Search className="size-4" aria-hidden /> Find address
              </Button>
            </div>
          </div>
          <span className="hidden pb-2 text-xs text-inksoft sm:block">or</span>
          <Button type="button" variant="secondary" onClick={() => setIsMapOpen(true)}>
            <MapPin className="size-4" aria-hidden /> Find location on map
          </Button>
        </div>

        <div aria-live="polite">
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
          {result?.has_address_list && (
            <div className="mt-3">
              <label htmlFor={`${idPrefix}-address-choice`} className="mb-1 block text-sm font-medium text-ink">
                {result.addresses.length} address{result.addresses.length === 1 ? "" : "es"} at {result.postcode}
              </label>
              <Select id={`${idPrefix}-address-choice`} key={result.postcode} defaultValue="" className="bg-white" onChange={(e) => chooseAddress(e.target.value)}>
                <option value="" disabled>
                  Choose the address
                </option>
                {result.addresses.map((address, index) => (
                  <option key={address.label} value={index}>
                    {address.label}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {result && !result.has_address_list && (
            <p className="mt-2 text-sm text-inksoft">
              Found {[result.postcode, result.town].filter(Boolean).join(", ")}. Add the house and street below, and check the town is right.
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        <FormField label="Address line 1" htmlFor={`${idPrefix}-line-1`} error={errors.address_line_1}>
          <Input
            id={`${idPrefix}-line-1`}
            placeholder="House name or number, and street"
            maxLength={255}
            value={value.address_line_1}
            onChange={(e) => setPart("address_line_1", e.target.value)}
          />
        </FormField>
        <FormField label="Address line 2" htmlFor={`${idPrefix}-line-2`} error={errors.address_line_2}>
          <Input id={`${idPrefix}-line-2`} maxLength={255} value={value.address_line_2} onChange={(e) => setPart("address_line_2", e.target.value)} />
        </FormField>
        <FormField label="Town or city" htmlFor={`${idPrefix}-town`} error={errors.town}>
          <Input id={`${idPrefix}-town`} maxLength={100} value={value.town} onChange={(e) => setPart("town", e.target.value)} />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="County" htmlFor={`${idPrefix}-county`} error={errors.county}>
            <Input id={`${idPrefix}-county`} maxLength={100} value={value.county} onChange={(e) => setPart("county", e.target.value)} />
          </FormField>
          <FormField label="Postcode" htmlFor={`${idPrefix}-postcode`} error={errors.postcode}>
            <Input
              id={`${idPrefix}-postcode`}
              maxLength={12}
              value={value.postcode}
              onChange={(e) => setPart("postcode", e.target.value)}
              onBlur={() => {
                const tidy = findPostcode(value.postcode);
                if (tidy && tidy !== value.postcode) onChange({ ...value, postcode: tidy });
              }}
            />
          </FormField>
        </div>
      </div>

      {pinIsStale ? (
        <div className="mb-4">
          <Alert tone="warning">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>The map pin is still where it was before. If they've moved, set it again so carers can check in.</span>
              <button type="button" className="font-medium underline" onClick={() => setIsMapOpen(true)}>
                Check the pin
              </button>
            </div>
          </Alert>
        </div>
      ) : (
        <p className="mb-4 flex items-center gap-1.5 text-xs text-inksoft">
          <MapPin className={`size-3.5 ${hasPin ? "text-lime" : ""}`} aria-hidden />
          {hasPin ? "Map pin set. Carers check in from there." : "No map pin yet. Set it with Find location on map, so carers' check-ins can be verified."}
        </p>
      )}

      {isMapOpen && (
        <LocationPickerModal
          initial={pinIsStale && near ? null : hasPin ? { lat: value.latitude as number, lng: value.longitude as number } : null}
          near={near}
          query={value.postcode || findPostcode(addressText(value)) || value.town}
          onPick={usePicked}
          onClose={() => setIsMapOpen(false)}
        />
      )}
    </div>
  );
}
