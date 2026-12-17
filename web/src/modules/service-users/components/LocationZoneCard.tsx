// The "F" versions clean up after themselves under React 18; the older
// Circle/Marker leave a stale copy on the map when props change.
import { CircleF, GoogleMap, MarkerF, useJsApiLoader } from "@react-google-maps/api";
import { Info, MapPin } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, CardBody, CardHeader, Checkbox, Input, Modal } from "../../../design-system";
import { apiErrorMessage } from "../../../lib/api-error";
import { useAuth } from "../../../lib/auth-context";
import { tenantSettings } from "../../../lib/preferences";
import type { ServiceUser } from "../../../lib/types";
import { findPostcode } from "../../addresses/address";
import { searchPlaces } from "../../addresses/api";
import { useUpdateServiceUser } from "../api";

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

/** The slider's range; the number box beside it accepts the API's full range. */
const SLIDER_MIN = 25;
const SLIDER_MAX = 500;
const RADIUS_MIN = 10;
const RADIUS_MAX = 2000;

const ZONE_STYLE: google.maps.CircleOptions = {
  strokeColor: "#743bb6",
  strokeOpacity: 0.9,
  strokeWeight: 2,
  fillColor: "#743bb6",
  fillOpacity: 0.15,
  clickable: false,
};

type LatLng = { lat: number; lng: number };

function fallbackCenter(country: string | undefined): LatLng {
  return country?.toLowerCase().includes("zimbabwe") ? { lat: -17.8252, lng: 31.0335 } : { lat: 52.5, lng: -1.5 };
}

/** A zoom that fits the zone comfortably: tighter for small zones. */
function zoomFor(radius: number): number {
  if (radius <= 60) return 18;
  if (radius <= 150) return 17;
  if (radius <= 350) return 16;
  if (radius <= 800) return 15;
  return 14;
}

function useMapsLoader() {
  // Same id and options as the Live Map, so the script loads once.
  return useJsApiLoader({ id: "google-map-script", googleMapsApiKey: GOOGLE_MAPS_API_KEY ?? "" });
}

/**
 * Where the client lives and the zone a carer must be inside to check in
 * or out. Replaces typing in latitude and longitude: drag the pin, and set
 * the zone with the slider.
 */
export function LocationZoneCard({ serviceUser }: { serviceUser: ServiceUser }) {
  const { isLoaded, loadError } = useMapsLoader();
  const [isEditing, setIsEditing] = useState(false);
  const organisationRadius = tenantSettings().geofence_radius_meters;
  const radius = serviceUser.geofence_radius_meters ?? organisationRadius;
  const hasPin = serviceUser.latitude !== null && serviceUser.longitude !== null;
  const pin = hasPin ? { lat: serviceUser.latitude as number, lng: serviceUser.longitude as number } : null;
  const mapsUnavailable = !GOOGLE_MAPS_API_KEY || Boolean(loadError);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div>
            <span>Location &amp; Check-in Zone</span>
            <p className="mt-0.5 text-xs font-normal text-inksoft">Carers can only check in and out inside the zone. Not on the printable profile.</p>
          </div>
          <Button variant="secondary" className="px-3 py-1.5" onClick={() => setIsEditing(true)} disabled={mapsUnavailable}>
            {hasPin ? "Edit location" : "Set location"}
          </Button>
        </div>
      </CardHeader>
      <CardBody>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_12rem] lg:grid-cols-1 2xl:grid-cols-[1fr_12rem]">
          <div className="h-64 overflow-hidden rounded-lg border border-line bg-paper">
            {mapsUnavailable ? (
              <div className="flex h-full items-center justify-center p-4 text-center text-sm text-inksoft">
                {GOOGLE_MAPS_API_KEY ? "The map couldn't load." : "Google Maps isn't configured (VITE_GOOGLE_MAPS_API_KEY is missing)."}
              </div>
            ) : !isLoaded ? (
              <div className="flex h-full items-center justify-center text-sm text-inksoft">Loading map…</div>
            ) : pin ? (
              <GoogleMap
                mapContainerStyle={{ height: "100%", width: "100%" }}
                center={pin}
                zoom={zoomFor(radius)}
                options={{ disableDefaultUI: true, gestureHandling: "cooperative", clickableIcons: false }}
              >
                <MarkerF position={pin} />
                <CircleF center={pin} radius={radius} options={ZONE_STYLE} />
              </GoogleMap>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-sm text-inksoft">
                <MapPin className="size-6" aria-hidden />
                No location set, so check-ins for this client can't be verified.
              </div>
            )}
          </div>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-inksoft">Address</dt>
              <dd className="font-medium whitespace-pre-line text-ink">{serviceUser.address || "—"}</dd>
            </div>
            <div>
              <dt className="text-inksoft">Check-in zone</dt>
              <dd className="font-medium text-ink">
                {radius} metres
                {serviceUser.geofence_radius_meters === null && <span className="font-normal text-inksoft"> (organisation default)</span>}
              </dd>
            </div>
            {pin && (
              <div>
                <dt className="text-inksoft">Pin</dt>
                <dd className="font-mono text-xs text-ink">
                  {pin.lat.toFixed(6)}, {pin.lng.toFixed(6)}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </CardBody>

      {isEditing && isLoaded && (
        <LocationEditor serviceUser={serviceUser} organisationRadius={organisationRadius} onClose={() => setIsEditing(false)} />
      )}
    </Card>
  );
}

function LocationEditor({
  serviceUser,
  organisationRadius,
  onClose,
}: {
  serviceUser: ServiceUser;
  organisationRadius: number;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const update = useUpdateServiceUser(serviceUser.id);
  const initialPin =
    serviceUser.latitude !== null && serviceUser.longitude !== null ? { lat: serviceUser.latitude, lng: serviceUser.longitude } : null;

  const [pin, setPin] = useState<LatLng | null>(initialPin);
  const [center, setCenter] = useState<LatLng>(initialPin ?? fallbackCenter(user?.tenant?.country));
  const [zoom, setZoom] = useState(initialPin ? zoomFor(serviceUser.geofence_radius_meters ?? organisationRadius) : 6);
  const [useDefault, setUseDefault] = useState(serviceUser.geofence_radius_meters === null);
  const [radius, setRadius] = useState(serviceUser.geofence_radius_meters ?? organisationRadius);
  const [radiusText, setRadiusText] = useState(String(serviceUser.geofence_radius_meters ?? organisationRadius));
  const [address, setAddress] = useState(serviceUser.address ?? "");
  const [isSearching, setIsSearching] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const effectiveRadius = useDefault ? organisationRadius : radius;

  const findAddress = useCallback(
    (query: string, quiet = false) => {
      if (!query.trim()) return;
      setIsSearching(true);
      setNotice(null);
      new google.maps.Geocoder().geocode({ address: query }, (results, status) => {
        setIsSearching(false);
        const location = status === "OK" ? results?.[0]?.geometry.location : undefined;
        if (!location) {
          // Google's address search needs billing on its account. Without
          // it, the postcode still gets the map to the right street. The
          // pin isn't placed: a postcode isn't a front door.
          const postcode = findPostcode(query);
          if (postcode && status !== "ZERO_RESULTS") {
            setIsSearching(true);
            searchPlaces(postcode)
              .then(([place]) => {
                if (!place) throw new Error("Not found");
                setCenter({ lat: place.latitude, lng: place.longitude });
                setZoom(18);
                setNotice(`The map is at ${postcode}. Click the client's home to place the pin.`);
              })
              .catch(() => setNotice("Address search isn't available at the moment. Drag the pin, or click the map where the home is."))
              .finally(() => setIsSearching(false));
            return;
          }
          if (!quiet) {
            const problem = status === "ZERO_RESULTS" ? "Couldn't find that address." : "Address search isn't available at the moment.";
            setNotice(`${problem} Drag the pin, or click the map where the home is.`);
          }
          return;
        }
        const found = { lat: location.lat(), lng: location.lng() };
        setPin(found);
        setCenter(found);
        setZoom(zoomFor(effectiveRadius));
      });
    },
    [effectiveRadius],
  );

  // A client with an address but no pin yet: start from the address.
  useEffect(() => {
    if (!initialPin && serviceUser.address) findAddress(serviceUser.address, true);
    // Once, when the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function setRadiusFromText(text: string) {
    setRadiusText(text);
    const value = Number(text);
    if (Number.isFinite(value) && value >= RADIUS_MIN && value <= RADIUS_MAX) setRadius(Math.round(value));
  }

  async function handleSave() {
    setError(null);
    if (!pin) {
      setError("Place the pin on the client's home first.");
      return;
    }
    if (!useDefault && (radius < RADIUS_MIN || radius > RADIUS_MAX)) {
      setError(`The zone must be between ${RADIUS_MIN} and ${RADIUS_MAX} metres.`);
      return;
    }
    try {
      await update.mutateAsync({
        latitude: Number(pin.lat.toFixed(7)),
        longitude: Number(pin.lng.toFixed(7)),
        geofence_radius_meters: useDefault ? null : radius,
      });
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save the location. Please try again."));
    }
  }

  return (
    <Modal
      isOpen
      size="wide"
      onClose={onClose}
      title="Location & check-in zone"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} isLoading={update.isPending}>
            Save
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <Input
          aria-label="Address to find"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              findAddress(address);
            }
          }}
          placeholder="Search for an address or postcode"
        />
        <Button variant="secondary" className="shrink-0" onClick={() => findAddress(address)} isLoading={isSearching}>
          Search for address
        </Button>
      </div>
      {notice && (
        <div className="mb-3">
          <Alert tone="warning">{notice}</Alert>
        </div>
      )}
      <div className="h-[22rem] overflow-hidden rounded-lg border border-line">
        <GoogleMap
          mapContainerStyle={{ height: "100%", width: "100%" }}
          center={center}
          zoom={zoom}
          onClick={(e) => e.latLng && setPin({ lat: e.latLng.lat(), lng: e.latLng.lng() })}
          options={{ streetViewControl: false, mapTypeControl: false, clickableIcons: false }}
        >
          {pin && (
            <>
              <MarkerF
                position={pin}
                draggable
                onDragEnd={(e) => e.latLng && setPin({ lat: e.latLng.lat(), lng: e.latLng.lng() })}
              />
              <CircleF center={pin} radius={effectiveRadius} options={ZONE_STYLE} />
            </>
          )}
        </GoogleMap>
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-sm text-inksoft">
        <Info className="size-4 shrink-0" aria-hidden />
        If this isn't the right place, drag the pin to the home's front door, or click the map to move it there.
      </p>

      <div className="mt-4 rounded-lg border border-line p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-ink">Secure check-in zone</span>
          <Checkbox
            id="zone-default"
            label={`Use the organisation default (${organisationRadius} m)`}
            checked={useDefault}
            onChange={(e) => setUseDefault(e.target.checked)}
          />
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-inksoft">{SLIDER_MIN}</span>
          <input
            type="range"
            aria-label="Check-in zone in metres"
            min={SLIDER_MIN}
            max={SLIDER_MAX}
            step={5}
            value={Math.min(Math.max(effectiveRadius, SLIDER_MIN), SLIDER_MAX)}
            disabled={useDefault}
            onChange={(e) => {
              setRadius(Number(e.target.value));
              setRadiusText(e.target.value);
            }}
            className="flex-1 disabled:opacity-50"
          />
          <span className="text-xs text-inksoft">{SLIDER_MAX}</span>
          <div className="w-24 shrink-0">
            <Input
              aria-label="Check-in zone, metres"
              type="number"
              min={RADIUS_MIN}
              max={RADIUS_MAX}
              disabled={useDefault}
              value={useDefault ? String(organisationRadius) : radiusText}
              onChange={(e) => setRadiusFromText(e.target.value)}
            />
          </div>
          <span className="text-sm text-inksoft">metres</span>
        </div>
        <p className="mt-2 text-xs text-inksoft">
          Carers must be inside this circle to check in or out. If they're at the home but can't (no signal, or the GPS puts them down
          the road), the office can give them an override code from the visit.
        </p>
      </div>
    </Modal>
  );
}
