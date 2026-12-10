import React, { useState } from "react";
import { MUNI_CENTERS, VERIFICATION_STATUSES, isAllowedMode } from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import type { CommunityPost, TransportMode, VerificationStatus } from "../../types/moryon";
import { isWithinMarinduqueBounds } from "../../utils/geoMath";
import { ModalHeader, ModalSheet } from "../ModalSheet";

export const NewPostModal: React.FC = () => {
  const { addCommunityPost, closeModal } = useMoryon();
  const [kind, setKind] = useState<CommunityPost["kind"]>("route");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [authorName, setAuthorName] = useState("");

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title="New community update" onClose={closeModal} />
      <form
        className="stack-10"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim() || !body.trim()) return;
          addCommunityPost({
            kind,
            title: title.trim(),
            body: body.trim(),
            authorName: authorName.trim() || "Marinduque Commuter"
          });
          closeModal();
        }}
      >
        <select
          className="field-select"
          value={kind}
          onChange={(e) => setKind(e.target.value as CommunityPost["kind"])}
        >
          <option value="route">Route Update</option>
          <option value="terminal">Terminal Info</option>
          <option value="question">Question</option>
        </select>
        <input
          className="field-input"
          required
          placeholder="Headline *"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          className="field-textarea"
          rows={3}
          required
          placeholder="Share real Marinduque jeepney or tricycle info…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <input
          className="field-input"
          placeholder="Your name (optional)"
          value={authorName}
          onChange={(e) => setAuthorName(e.target.value)}
        />
        <div className="row" style={{ gap: 8 }}>
          <button className="outline-btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="crimson-btn grow" type="submit">
            Post update
          </button>
        </div>
      </form>
    </ModalSheet>
  );
};

export const AddPlaceModal: React.FC<{
  initialLabel?: string;
  initialName?: string;
  initialLat?: number;
  initialLng?: number;
}> = ({ initialLabel, initialName, initialLat, initialLng }) => {
  const { camera, addSavedPlace, closeModal } = useMoryon();
  const [label, setLabel] = useState(initialLabel || "Home");
  const [name, setName] = useState(initialName || "");

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title="Save a place" onClose={closeModal} />
      <form
        className="stack-10"
        onSubmit={(e) => {
          e.preventDefault();
          if (!label.trim() || !name.trim()) return;
          addSavedPlace({
            label: label.trim(),
            name: name.trim(),
            lat: initialLat ?? camera.lat,
            lng: initialLng ?? camera.lng
          });
          closeModal();
        }}
      >
        <input
          className="field-input"
          required
          placeholder="Label (e.g. Home, School, Work) *"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <input
          className="field-input"
          required
          placeholder="Place or Barangay name *"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="row" style={{ gap: 8 }}>
          <button className="outline-btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="crimson-btn grow" type="submit">
            Save place
          </button>
        </div>
      </form>
    </ModalSheet>
  );
};

export const RenameRouteModal: React.FC<{ routeId: string; currentAlias: string }> = ({
  routeId,
  currentAlias
}) => {
  const { renameSavedRouteAlias, closeModal } = useMoryon();
  const [alias, setAlias] = useState(currentAlias);

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title="Rename Saved Route" subtitle="Leave empty to restore default route name" onClose={closeModal} />
      <form
        className="stack-10"
        onSubmit={(e) => {
          e.preventDefault();
          renameSavedRouteAlias(routeId, alias);
          closeModal();
        }}
      >
        <input
          className="field-input"
          placeholder="Custom nickname (e.g. Morning Jeepney)"
          value={alias}
          onChange={(e) => setAlias(e.target.value)}
          autoFocus
        />
        <div className="row" style={{ gap: 8 }}>
          <button className="outline-btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="crimson-btn" type="submit">
            Save Name
          </button>
        </div>
      </form>
    </ModalSheet>
  );
};

export const RenameTripModal: React.FC<{ tripId: string; currentTitle: string }> = ({
  tripId,
  currentTitle
}) => {
  const { renameSavedTrip, closeModal } = useMoryon();
  const [title, setTitle] = useState(currentTitle);

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title="Rename Saved Trip" onClose={closeModal} />
      <form
        className="stack-10"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          renameSavedTrip(tripId, title);
          closeModal();
        }}
      >
        <input
          className="field-input"
          required
          placeholder="Trip name"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          autoFocus
        />
        <div className="row" style={{ gap: 8 }}>
          <button className="outline-btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="crimson-btn" type="submit">
            Rename
          </button>
        </div>
      </form>
    </ModalSheet>
  );
};

export const ConfirmClearOfflineModal: React.FC = () => {
  const { clearAllOfflineData, closeModal } = useMoryon();

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader
        title="Clear Offline & Local Data"
        subtitle="Clear all cached offline map tiles, directory snapshots, and recent destinations?"
        onClose={closeModal}
      />
      <div className="row" style={{ gap: 8 }}>
        <button className="outline-btn" type="button" onClick={closeModal}>
          Cancel
        </button>
        <button
          className="crimson-btn"
          type="button"
          onClick={async () => {
            await clearAllOfflineData();
            closeModal();
          }}
        >
          Clear All Data
        </button>
      </div>
    </ModalSheet>
  );
};

export const FarePublishModal: React.FC<{ kind: "route" | "barangay" }> = ({ kind }) => {
  const { driverProfile, municipalities, allBarangays, mergedRoutes, publishFareReport, closeModal } = useMoryon();
  const [vehicleType, setVehicleType] = useState<TransportMode>(
    kind === "route"
      ? driverProfile?.vehicleType === "ferry"
        ? "ferry"
        : "jeepney"
      : driverProfile?.vehicleType || "jeepney"
  );
  const [selMuni, setSelMuni] = useState(driverProfile?.municipality || municipalities[0]?.name || "Boac");
  const muniObj = municipalities.find((m) => m.name === selMuni) || municipalities[0];
  const [targetId, setTargetId] = useState(
    kind === "barangay" ? muniObj?.barangays[0]?.id || "" : mergedRoutes[0]?.id || ""
  );
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  if (!driverProfile) return null;

  const handleMuniChange = (nextMuni: string) => {
    setSelMuni(nextMuni);
    const found = municipalities.find((m) => m.name === nextMuni);
    if (found?.barangays[0]?.id) setTargetId(found.barangays[0].id);
  };

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader
        title={kind === "barangay" ? "Publish Official Barangay Fare" : "Publish Official Jeepney Route Fare"}
        onClose={closeModal}
      />
      <form
        className="stack-10"
        onSubmit={(e) => {
          e.preventDefault();
          const fareRegular = parseFloat(amount);
          if (!isFinite(fareRegular) || fareRegular <= 0 || fareRegular > 5000) return;

          let routeCode = "";
          let routeName = "";
          let finalTargetId = targetId;
          if (kind === "barangay") {
            const b = allBarangays.find((x) => x.id === targetId) || muniObj?.barangays[0];
            if (!b) return;
            finalTargetId = b.id;
            routeCode = b.municipalityCode;
            routeName = `${b.name}, ${b.municipality}`;
          } else {
            const r = mergedRoutes.find((x) => x.id === targetId) || mergedRoutes[0];
            if (!r) return;
            finalTargetId = r.id;
            routeCode = r.code;
            routeName = r.name;
          }

          publishFareReport({
            routeId: finalTargetId,
            routeCode,
            routeName,
            vehicleType,
            driverBodyNumber: driverProfile.bodyNumber,
            fareRegular,
            note: note.trim(),
            authorName: driverProfile.driverName
          });
          closeModal();
        }}
      >
        <div>
          <div className="label-xs" style={{ marginBottom: 4 }}>
            TRANSPORT MODE (JEEPNEY, TRICYCLE OR FERRY)
          </div>
          <select
            className="field-select"
            value={vehicleType}
            onChange={(e) => setVehicleType(e.target.value as TransportMode)}
          >
            <option value="jeepney">Jeepney</option>
            <option value="tricycle">Tricycle</option>
            <option value="ferry">Ferry</option>
          </select>
        </div>

        {kind === "barangay" ? (
          <>
            <div>
              <div className="label-xs" style={{ marginBottom: 4 }}>
                MUNICIPALITY
              </div>
              <select
                className="field-select"
                value={selMuni}
                onChange={(e) => handleMuniChange(e.target.value)}
              >
                {municipalities.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name} ({m.barangays.length})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="label-xs" style={{ marginBottom: 4 }}>
                BARANGAY
              </div>
              <select className="field-select" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                {(muniObj?.barangays || []).map((b) => (
                  <option key={b.id} value={b.id}>
                    Brgy. {b.name}, {b.municipality}
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : (
          <div>
            <div className="label-xs" style={{ marginBottom: 4 }}>
              TRANSIT ROUTE
            </div>
            <select className="field-select" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              {mergedRoutes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code || "MRQ"} — {r.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <input
          className="field-input"
          type="number"
          step="0.5"
          min="1"
          max="5000"
          required
          placeholder="Official regular fare (PHP) *"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <input
          className="field-input"
          maxLength={200}
          placeholder="Terminal / origin note (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="row" style={{ gap: 8 }}>
          <button className="outline-btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="crimson-btn grow" type="submit">
            Publish official fare
          </button>
        </div>
      </form>
    </ModalSheet>
  );
};

export const AdminAddRouteModal: React.FC = () => {
  const { addAdminRoute, closeModal } = useMoryon();
  const [mode, setMode] = useState<TransportMode>("jeepney");
  const [code, setCode] = useState("");
  const [muni, setMuni] = useState(MUNI_CENTERS[0][0]);
  const [name, setName] = useState("");
  const [origin, setOrigin] = useState("");
  const [dest, setDest] = useState("");
  const [dist, setDist] = useState("");
  const [sched, setSched] = useState("");
  const [status, setStatus] = useState<VerificationStatus>("pending_verification");

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title="Add Transport Route" onClose={closeModal} />
      <form
        className="stack-10"
        onSubmit={(e) => {
          e.preventDefault();
          if (!isAllowedMode(mode)) return;
          const color = mode === "ferry" ? "#0369A1" : mode === "tricycle" ? "#2F6F4E" : "#B3122C";
          addAdminRoute({
            code: code.trim().toUpperCase(),
            name: name.trim(),
            origin: origin.trim(),
            destination: dest.trim(),
            municipality: muni,
            mode,
            color,
            distanceKm: parseFloat(dist) || 0,
            stopIds: [],
            coords: [],
            scheduleNote: sched.trim(),
            verificationStatus: status
          });
          closeModal();
        }}
      >
        <select
          className="field-select"
          value={mode}
          onChange={(e) => setMode(e.target.value as TransportMode)}
        >
          <option value="jeepney">Jeepney</option>
          <option value="tricycle">Tricycle</option>
          <option value="ferry">Ferry</option>
        </select>
        <div className="row" style={{ gap: 8 }}>
          <input
            className="field-input"
            required
            placeholder="Code (e.g. FR-01) *"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <select className="field-select" value={muni} onChange={(e) => setMuni(e.target.value)}>
            {MUNI_CENTERS.map(([m]) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <input
          className="field-input"
          required
          placeholder="Route Name *"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="row" style={{ gap: 8 }}>
          <input
            className="field-input"
            required
            placeholder="Origin *"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
          />
          <input
            className="field-input"
            required
            placeholder="Destination *"
            value={dest}
            onChange={(e) => setDest(e.target.value)}
          />
        </div>
        <input
          className="field-input"
          type="number"
          step="0.1"
          min="0"
          placeholder="Distance (km)"
          value={dist}
          onChange={(e) => setDist(e.target.value)}
        />
        <input
          className="field-input"
          placeholder="Verified Schedule (leave blank if unverified)"
          value={sched}
          onChange={(e) => setSched(e.target.value)}
        />
        <select
          className="field-select"
          value={status}
          onChange={(e) => setStatus(e.target.value as VerificationStatus)}
        >
          {VERIFICATION_STATUSES.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <div className="row" style={{ gap: 8 }}>
          <button className="outline-btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="crimson-btn grow" type="submit">
            Save Route
          </button>
        </div>
      </form>
    </ModalSheet>
  );
};

export const AdminAddTerminalModal: React.FC = () => {
  const { addAdminTerminal, camera, userLiveTelemetry, showToast, closeModal } = useMoryon();
  const [mode, setMode] = useState<TransportMode>("jeepney");
  const [name, setName] = useState("");
  const [muni, setMuni] = useState(MUNI_CENTERS[0][0]);
  const [barangay, setBarangay] = useState("");
  const [latInput, setLatInput] = useState("");
  const [lngInput, setLngInput] = useState("");
  const [hours, setHours] = useState("");
  const [status, setStatus] = useState<VerificationStatus>("pending_verification");
  const [coordError, setCoordError] = useState<string | null>(null);

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title="Add Terminal / Port" onClose={closeModal} />
      <form
        className="stack-10"
        onSubmit={(e) => {
          e.preventDefault();
          if (!isAllowedMode(mode)) return;
          const parsedLat = Number(latInput);
          const parsedLng = Number(lngInput);
          if (
            !latInput.trim() ||
            !lngInput.trim() ||
            !Number.isFinite(parsedLat) ||
            !Number.isFinite(parsedLng) ||
            !isWithinMarinduqueBounds(parsedLat, parsedLng)
          ) {
            setCoordError(
              "Enter exact verified WGS84 coordinates within Marinduque (13.10°–13.62° N, 121.75°–122.22° E)."
            );
            return;
          }
          addAdminTerminal({
            name: name.trim(),
            municipality: muni,
            barangay: barangay.trim(),
            mode,
            terminalType:
              mode === "ferry" ? "ferry_port" : mode === "tricycle" ? "tricycle_toda" : "jeepney_terminal",
            lat: parsedLat,
            lng: parsedLng,
            operatingHours: hours.trim(),
            verificationStatus: status
          });
          closeModal();
        }}
      >
        <select
          className="field-select"
          value={mode}
          onChange={(e) => setMode(e.target.value as TransportMode)}
        >
          <option value="jeepney">Jeepney Terminal</option>
          <option value="tricycle">Tricycle TODA Stand</option>
          <option value="ferry">Ferry Port / Pier</option>
        </select>
        <input
          className="field-input"
          required
          placeholder="Terminal or Port Name *"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <select className="field-select" value={muni} onChange={(e) => setMuni(e.target.value)}>
          {MUNI_CENTERS.map(([m]) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <input
          className="field-input"
          placeholder="Barangay / Landmark"
          value={barangay}
          onChange={(e) => setBarangay(e.target.value)}
        />
        <div className="stack-6">
          <div className="row" style={{ gap: 8 }}>
            <input
              className="field-input grow"
              type="number"
              step="any"
              required
              placeholder="Latitude (e.g. 13.4483)"
              value={latInput}
              onChange={(e) => {
                setLatInput(e.target.value);
                setCoordError(null);
              }}
            />
            <input
              className="field-input grow"
              type="number"
              step="any"
              required
              placeholder="Longitude (e.g. 121.8418)"
              value={lngInput}
              onChange={(e) => {
                setLngInput(e.target.value);
                setCoordError(null);
              }}
            />
          </div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
              onClick={() => {
                setLatInput(camera.lat.toFixed(6));
                setLngInput(camera.lng.toFixed(6));
                setCoordError(null);
              }}
            >
              🗺️ Use Map Center
            </button>
            {userLiveTelemetry.hasRealFix && userLiveTelemetry.displayLocation && (
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
                onClick={() => {
                  const fix = userLiveTelemetry.displayLocation;
                  if (!fix) {
                    showToast("No live GPS fix available yet");
                    return;
                  }
                  setLatInput(fix.lat.toFixed(6));
                  setLngInput(fix.lng.toFixed(6));
                  setCoordError(null);
                }}
              >
                📡 Use Live GPS
              </button>
            )}
          </div>
          {coordError && <div className="gps-warning-box danger">{coordError}</div>}
        </div>
        <input
          className="field-input"
          placeholder="Verified Hours (leave blank if unverified)"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
        />
        <select
          className="field-select"
          value={status}
          onChange={(e) => setStatus(e.target.value as VerificationStatus)}
        >
          {VERIFICATION_STATUSES.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <div className="row" style={{ gap: 8 }}>
          <button className="outline-btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="crimson-btn grow" type="submit">
            Save Terminal
          </button>
        </div>
      </form>
    </ModalSheet>
  );
};
