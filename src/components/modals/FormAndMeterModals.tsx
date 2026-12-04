import React, { useState } from "react";
import { MUNI_CENTERS, VERIFICATION_STATUSES, isAllowedMode } from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import type { AllowedAudience, CommunityPost, TransportMode, VerificationStatus } from "../../types/moryon";
import { ModalHeader, ModalSheet } from "../ModalSheet";

export const LiveMeterSetupModal: React.FC = () => {
  const {
    liveMeter,
    trackingPrefs,
    destinationPoint,
    activePlan,
    prefs,
    startLiveMeter,
    closeModal
  } = useMoryon();

  const savedAudience = trackingPrefs?.allowedAudience || "private_only";
  const defaultShare = liveMeter.shareBeacon || savedAudience !== "private_only";

  const [mode, setMode] = useState<TransportMode>(liveMeter.mode || "jeepney");
  const [baseFare, setBaseFare] = useState(String(liveMeter.baseFare ?? 13));
  const [baseKm, setBaseKm] = useState(String(liveMeter.baseKm ?? 4));
  const [perKmRate, setPerKmRate] = useState(String(liveMeter.perKmRate ?? 1.8));
  const [originLabel, setOriginLabel] = useState(liveMeter.originLabel || "Current GPS");
  const [destinationLabel, setDestinationLabel] = useState(
    liveMeter.destinationLabel || destinationPoint?.name || activePlan?.toName || ""
  );
  const [fareType, setFareType] = useState<"regular" | "discounted">(prefs.fareType);
  const [audience, setAudience] = useState<AllowedAudience>(defaultShare ? savedAudience : "private_only");
  const [recordPath, setRecordPath] = useState(trackingPrefs.recordJourneyPath !== false);
  const [consent, setConsent] = useState(false);

  const handleModeChange = (nextMode: TransportMode) => {
    setMode(nextMode);
    if (nextMode === "tricycle") {
      setBaseFare("15");
      setBaseKm("2");
      setPerKmRate("5");
    } else if (nextMode === "ferry") {
      setBaseFare("0");
      setBaseKm("0");
      setPerKmRate("0");
    } else {
      setBaseFare("13");
      setBaseKm("4");
      setPerKmRate("1.8");
    }
  };

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title="Start Live GPS Tracking & Fare Meter" onClose={closeModal} />
      <div className="moryon-card pad-12 stack-8" style={{ background: "var(--surface-2)" }}>
        <div className="label-xs" style={{ color: "var(--primary)" }}>
          🔒 LOCATION PRIVACY &amp; CONSENT DISCLOSURE
        </div>
        <p className="body-sm">
          MoryonGo collects your real device GPS coordinates, timestamps, and optional accuracy/speed/heading only while an active session is running. Never simulated. You can pause, stop sharing, or end tracking at any time. Journey history expires after 30 days and can be deleted anytime.
        </p>
        <p className="body-sm" style={{ fontSize: "0.74rem" }}>
          <strong>Browser Notice:</strong> Web browsers track GPS while this tab stays open in the foreground.
        </p>
      </div>

      <form
        className="stack-10"
        onSubmit={(e) => {
          e.preventDefault();
          if (!consent) return;
          closeModal();
          startLiveMeter({
            mode,
            baseFare: Number(baseFare) || 0,
            baseKm: Number(baseKm) || 0,
            perKmRate: Number(perKmRate) || 0,
            originLabel,
            destinationLabel,
            fareType,
            shareBeacon: audience !== "private_only",
            allowedAudience: audience,
            recordJourneyPath: recordPath
          });
        }}
      >
        <div>
          <div className="label-xs" style={{ marginBottom: 4 }}>
            TRANSPORT MODE (MARINDUQUE)
          </div>
          <select
            className="field-select"
            value={mode}
            onChange={(e) => handleModeChange(e.target.value as TransportMode)}
          >
            <option value="jeepney">Jeepney (Default ₱13 base / 4 km + ₱1.80/km)</option>
            <option value="tricycle">Tricycle (Default ₱15 base / 2 km + ₱5.00/km)</option>
            <option value="ferry">Ferry (Custom port rate)</option>
          </select>
        </div>

        <div className="row" style={{ gap: 8 }}>
          <input
            className="field-input"
            type="number"
            step="0.5"
            min="0"
            value={baseFare}
            onChange={(e) => setBaseFare(e.target.value)}
            placeholder="Base fare ₱"
          />
          <input
            className="field-input"
            type="number"
            step="0.5"
            min="0"
            value={baseKm}
            onChange={(e) => setBaseKm(e.target.value)}
            placeholder="Base km"
          />
          <input
            className="field-input"
            type="number"
            step="0.1"
            min="0"
            value={perKmRate}
            onChange={(e) => setPerKmRate(e.target.value)}
            placeholder="Per km ₱"
          />
        </div>

        <div className="row" style={{ gap: 8 }}>
          <input
            className="field-input"
            value={originLabel}
            onChange={(e) => setOriginLabel(e.target.value)}
            placeholder="Origin label"
          />
          <input
            className="field-input"
            value={destinationLabel}
            onChange={(e) => setDestinationLabel(e.target.value)}
            placeholder="Destination (optional)"
          />
        </div>

        <select
          className="field-select"
          value={fareType}
          onChange={(e) => setFareType(e.target.value as "regular" | "discounted")}
        >
          <option value="regular">Regular Fare</option>
          <option value="discounted">Student / Senior / PWD (20% Off)</option>
        </select>

        <div>
          <div className="label-xs" style={{ marginBottom: 4 }}>
            WHO CAN SEE MY LIVE LOCATION?
          </div>
          <select
            className="field-select"
            value={audience}
            onChange={(e) => setAudience(e.target.value as AllowedAudience)}
          >
            <option value="private_only">Private Only (Not shared — personal fare meter &amp; map)</option>
            <option value="authorized_monitors">Authorized Monitors (MoryonGo Dashboard monitors only)</option>
            <option value="community_live">Community Live (Opt-in Live GPS Locations layer)</option>
          </select>
        </div>

        <label className="row" style={{ gap: 8, cursor: "pointer" }}>
          <input type="checkbox" checked={recordPath} onChange={(e) => setRecordPath(e.target.checked)} />
          <span className="body-sm">Save sampled GPS trail to private 30-day Journey History</span>
        </label>

        <label
          className="row"
          style={{ gap: 8, cursor: "pointer", padding: 8, border: "1px solid var(--line)", borderRadius: 12 }}
        >
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
          <span className="body-sm">
            <strong>Explicit Consent:</strong> I consent to real-time foreground GPS tracking and my selected sharing visibility during this active journey.
          </span>
        </label>

        <div className="row" style={{ gap: 8 }}>
          <button className="outline-btn" type="button" style={{ width: "38%" }} onClick={closeModal}>
            Cancel
          </button>
          <button className="crimson-btn grow" type="submit" disabled={!consent}>
            Start Live Tracking
          </button>
        </div>
      </form>
    </ModalSheet>
  );
};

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
        <button className="crimson-btn" type="submit">
          Post update
        </button>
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
        <button className="crimson-btn" type="submit">
          Save place
        </button>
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
        <button className="crimson-btn" type="submit">
          Publish official fare
        </button>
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
        <button className="crimson-btn" type="submit">
          Save Route
        </button>
      </form>
    </ModalSheet>
  );
};

export const AdminAddTerminalModal: React.FC = () => {
  const { addAdminTerminal, closeModal } = useMoryon();
  const [mode, setMode] = useState<TransportMode>("jeepney");
  const [name, setName] = useState("");
  const [muni, setMuni] = useState(MUNI_CENTERS[0][0]);
  const [barangay, setBarangay] = useState("");
  const [hours, setHours] = useState("");
  const [status, setStatus] = useState<VerificationStatus>("pending_verification");

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title="Add Terminal / Port" onClose={closeModal} />
      <form
        className="stack-10"
        onSubmit={(e) => {
          e.preventDefault();
          if (!isAllowedMode(mode)) return;
          const center = MUNI_CENTERS.find(([m]) => m === muni) || MUNI_CENTERS[0];
          addAdminTerminal({
            name: name.trim(),
            municipality: muni,
            barangay: barangay.trim(),
            mode,
            terminalType:
              mode === "ferry" ? "ferry_port" : mode === "tricycle" ? "tricycle_toda" : "jeepney_terminal",
            lat: center[1],
            lng: center[2],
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
        <button className="crimson-btn" type="submit">
          Save Terminal
        </button>
      </form>
    </ModalSheet>
  );
};
