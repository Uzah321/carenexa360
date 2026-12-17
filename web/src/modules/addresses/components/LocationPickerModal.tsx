import { DivIcon, type Marker as LeafletMarker } from "leaflet";
import { Info } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { Alert, Button, Input, Modal } from "../../../design-system";
import { apiErrorMessage } from "../../../lib/api-error";
import { getTenantPreferences } from "../../../lib/preferences";
import { lookUpNearest, searchPlaces, type FoundAddress, type FoundPlace, type PostcodeResult } from "../api";

interface Point {
  lat: number;
  lng: number;
}

/** What was chosen: the pin, and as much of the address as the map could tell. */
export interface PickedLocation {
  latitude: number;
  longitude: number;
  address: Partial<Pick<FoundAddress, "address_line_1" | "address_line_2" | "town" | "county" | "postcode">> | null;
}

const PIN = new DivIcon({
  className: "",
  iconSize: [30, 40],
  iconAnchor: [15, 39],
  html: `<svg width="30" height="40" viewBox="0 0 30 40" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.4))"><path d="M15 39C15 39 29 23.5 29 14.5A14 14 0 1 0 1 14.5C1 23.5 15 39 15 39Z" fill="#743bb6" stroke="#fff" stroke-width="2"/><circle cx="15" cy="14.5" r="5" fill="#fff"/></svg>`,
});

/** Roughly the middle of the country, for an organisation with nothing to go on yet. */
function countryView(): { center: Point; zoom: number } {
  return getTenantPreferences().country.toLowerCase().includes("zimbabwe")
    ? { center: { lat: -19, lng: 29.8 }, zoom: 6 }
    : { center: { lat: 53.2, lng: -2.2 }, zoom: 6 };
}

function ClickToPlace({ onPlace }: { onPlace: (point: Point) => void }) {
  useMapEvents({ click: (event) => onPlace({ lat: event.latlng.lat, lng: event.latlng.lng }) });
  return null;
}

/** Moves the map when the search picks somewhere, and fits it to the dialog once open. */
function MoveTo({ view }: { view: { center: Point; zoom: number } }) {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize();
    map.setView(view.center, view.zoom);
  }, [map, view]);
  return null;
}

/**
 * "Find location on map": search for a place or postcode, or click the map,
 * then confirm. Nothing is filled in until it's confirmed, because the pin
 * decides where carers can check in.
 */
export function LocationPickerModal({
  initial,
  near,
  query: startQuery = "",
  onPick,
  onClose,
}: {
  /** The pin already set, if there is one. */
  initial: Point | null;
  /** Where to start looking when there's no pin: the middle of a postcode just looked up. */
  near: Point | null;
  query?: string;
  onPick: (location: PickedLocation) => void;
  onClose: () => void;
}) {
  const [pin, setPin] = useState<Point | null>(initial);
  const [view, setView] = useState(() => (initial ? { center: initial, zoom: 18 } : near ? { center: near, zoom: 17 } : countryView()));
  const [query, setQuery] = useState(startQuery);
  const [places, setPlaces] = useState<FoundPlace[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What's at the pin. Null while nothing has been clicked or it's still loading.
  const [found, setFound] = useState<PostcodeResult | null>(null);
  const [address, setAddress] = useState<FoundAddress | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locateNote, setLocateNote] = useState<string | null>(null);
  const markerRef = useRef<LeafletMarker>(null);
  // Only the latest click's answer counts.
  const latestClick = useRef(0);

  async function place(point: Point) {
    const click = ++latestClick.current;
    setPin(point);
    setFound(null);
    setAddress(null);
    setLocateNote(null);
    setIsLocating(true);
    try {
      const result = await lookUpNearest(point.lat, point.lng);
      if (click !== latestClick.current) return;
      setFound(result);
      if (!result) setLocateNote("No UK postcode is near this point. You can still use it as the pin.");
    } catch (err) {
      if (click !== latestClick.current) return;
      setLocateNote(apiErrorMessage(err, "Couldn't look up the address here. You can still use it as the pin."));
    } finally {
      if (click === latestClick.current) setIsLocating(false);
    }
  }

  async function search() {
    if (query.trim().length < 2) return;
    setError(null);
    setPlaces([]);
    setIsSearching(true);
    try {
      const results = await searchPlaces(query.trim());
      if (results.length === 0) setError(`Nothing found for "${query.trim()}". Try a postcode or the nearest town, or move the map yourself.`);
      else if (results.length === 1) goTo(results[0]);
      else setPlaces(results);
    } catch (err) {
      setError(apiErrorMessage(err, "The search isn't available right now. Move the map and click the home instead."));
    } finally {
      setIsSearching(false);
    }
  }

  function goTo(place: FoundPlace) {
    setPlaces([]);
    setView({ center: { lat: place.latitude, lng: place.longitude }, zoom: place.postcode ? 18 : 14 });
  }

  const dragHandlers = useMemo(
    () => ({
      dragend: () => {
        const position = markerRef.current?.getLatLng();
        if (position) void place({ lat: position.lat, lng: position.lng });
      },
    }),
    [],
  );

  function confirm() {
    if (!pin) return;
    onPick({
      latitude: Number(pin.lat.toFixed(7)),
      longitude: Number(pin.lng.toFixed(7)),
      address: address ?? (found ? { town: found.town, county: found.county, postcode: found.postcode } : null),
    });
  }

  return createPortal(
    <Modal
      isOpen
      size="wide"
      onClose={onClose}
      title="Find location on map"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" onClick={confirm} disabled={!pin || isLocating}>
            Use this location
          </Button>
        </>
      }
    >
      <div className="relative z-10 mb-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            aria-label="Postcode, town or village"
            placeholder="Search for a postcode, town or village"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void search();
              }
            }}
          />
          <Button type="button" variant="secondary" className="shrink-0" onClick={() => void search()} isLoading={isSearching}>
            Search
          </Button>
        </div>
        {places.length > 0 && (
          <ul className="absolute inset-x-0 top-full mt-1 max-h-60 overflow-y-auto rounded-lg border border-line bg-white py-1 shadow-lg">
            {places.map((place) => (
              <li key={`${place.label}-${place.latitude}-${place.longitude}`}>
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left text-sm text-ink hover:bg-paper focus-visible:bg-paper focus-visible:outline-none"
                  onClick={() => goTo(place)}
                >
                  {place.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && (
        <div className="mb-3">
          <Alert tone="warning">{error}</Alert>
        </div>
      )}

      {/* isolate: the map's own layers stay below the search results. */}
      <div className="isolate h-[22rem] overflow-hidden rounded-lg border border-line">
        <MapContainer center={view.center} zoom={view.zoom} style={{ height: "100%", width: "100%" }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={19}
          />
          <MoveTo view={view} />
          <ClickToPlace onPlace={(point) => void place(point)} />
          {pin && <Marker ref={markerRef} position={pin} icon={PIN} draggable eventHandlers={dragHandlers} alt="The client's home" />}
        </MapContainer>
      </div>
      <p className="mt-2 flex items-start gap-1.5 text-sm text-inksoft">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        Click the client's front door, or drag the pin to it. Carers check in from here, so it needs to be the right building.
      </p>

      {(isLocating || found || locateNote) && (
        <div className="mt-3 rounded-lg border border-line bg-paper px-3 py-2.5 text-sm" aria-live="polite">
          {isLocating && <span className="text-inksoft">Looking up the address here…</span>}
          {locateNote && <span className="text-inksoft">{locateNote}</span>}
          {found && (
            <>
              <p className="text-ink">
                Nearest postcode: <span className="font-semibold">{found.postcode}</span>
                {found.town && `, ${found.town}`}
              </p>
              {found.addresses.length > 0 ? (
                <label className="mt-2 block text-inksoft">
                  Which address is it?
                  <select
                    className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink focus:border-teal focus:outline-none focus:ring-1 focus:ring-teal"
                    value={address?.label ?? ""}
                    onChange={(e) => setAddress(found.addresses.find((a) => a.label === e.target.value) ?? null)}
                  >
                    <option value="">Just use the town and postcode</option>
                    {found.addresses.map((a) => (
                      <option key={a.label} value={a.label}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="mt-0.5 text-xs text-inksoft">The town and postcode will be filled in. Add the house and street after.</p>
              )}
            </>
          )}
        </div>
      )}
    </Modal>,
    document.body,
  );
}
