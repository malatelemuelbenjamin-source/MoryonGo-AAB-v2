import React, { useMemo, useState } from "react";
import {
  MUNI_CENTERS,
  PLACE_CATEGORIES,
  getPlaceCategoryDef,
  placeStatusLabel
} from "../../constants/marinduque";
import { useMoryon } from "../../context/MoryonContext";
import type { MarinduquePlace } from "../../types/moryon";
import { isWithinMarinduqueBounds } from "../../utils/geoMath";
import { ModalHeader, ModalSheet } from "../ModalSheet";

export const PlacesDirectoryModal: React.FC = () => {
  const {
    prefs,
    mergedPlaces,
    isLoadingPlaces,
    loadOsmPlaces,
    camera,
    setCamera,
    setFollowUserLocation,
    setSelectedPlace,
    setSelectedStop,
    setSelectedBuilding,
    setHighlightedRouteId,
    closeModal
  } = useMoryon();

  const fil = prefs.language === "fil";
  const [town, setTown] = useState("All");
  const [cat, setCat] = useState("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return mergedPlaces.filter((p) => {
      if (town !== "All" && (p.municipality || "").toLowerCase() !== town.toLowerCase()) return false;
      if (cat !== "all" && p.category !== cat) return false;
      if (
        q &&
        !`${p.name} ${p.barangay || ""} ${p.municipality || ""} ${p.subCategory || ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [mergedPlaces, town, cat, query]);

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader
        title={fil ? "Direktoryo ng mga Lugar sa Marinduque" : "Marinduque Places Directory"}
        subtitle={`${filtered.length} ${fil ? "lugar · 6 bayan · 10 kategorya" : "places · 6 municipalities · 10 categories"}`}
        onClose={closeModal}
      />

      <div className="layer-modal-scroll stack-10">
        <div className="row" style={{ gap: 8 }}>
          <input
            className="field-input grow"
            type="search"
            placeholder={fil ? "Maghanap ng establisyimento..." : "Search establishments, schools, hospitals..."}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            className="outline-btn"
            type="button"
            style={{ width: "auto", minHeight: 40, padding: "0 12px" }}
            onClick={() => loadOsmPlaces(camera.lat, camera.lng, true)}
          >
            {isLoadingPlaces ? "Loading…" : "Load OSM"}
          </button>
        </div>

        <div className="chip-scroll">
          {["All", ...MUNI_CENTERS.map(([m]) => m)].map((m) => (
            <button
              key={m}
              type="button"
              className={`filter-chip${town === m ? " active" : ""}`}
              onClick={() => setTown(m)}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="chip-scroll">
          <button
            type="button"
            className={`filter-chip secondary${cat === "all" ? " active" : ""}`}
            onClick={() => setCat("all")}
          >
            All Categories
          </button>
          {PLACE_CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              className={`filter-chip secondary${cat === c.key ? " active" : ""}`}
              onClick={() => setCat(c.key)}
            >
              {c.icon} {fil ? c.titleFil : c.titleEn}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="moryon-card pad-10 stack-6" style={{ background: "var(--surface-2)" }}>
            <div className="title-sm">
              {fil ? "Walang nahanap na naka-verify o OSM na lugar" : "No mapped places match this filter yet"}
            </div>
            <div className="body-sm">
              {fil
                ? "Hindi nag-iimbento ang MoryonGo ng mga tindahan. Pindutin ang Load OSM upang kumuha ng totoong OpenStreetMap data sa Marinduque."
                : "MoryonGo never fabricates establishments. Tap Load OSM to fetch live OpenStreetMap places for Marinduque."}
            </div>
          </div>
        ) : (
          filtered.slice(0, 60).map((p) => {
            const c = getPlaceCategoryDef(p.category);
            return (
              <button
                key={p.id}
                type="button"
                className="search-hit"
                style={{ borderRadius: 12, border: "1px solid var(--line)", background: "var(--surface)" }}
                onClick={() => {
                  setFollowUserLocation(false);
                  setSelectedPlace(p);
                  setSelectedStop(null);
                  setSelectedBuilding(null);
                  setHighlightedRouteId(null);
                  setCamera((cam) => ({ lat: p.lat, lng: p.lng, zoom: Math.max(cam.zoom, 15.2) }));
                  closeModal();
                }}
              >
                <span style={{ fontSize: "1.15rem" }}>{c.icon}</span>
                <div className="grow">
                  <div className="title-sm">{p.name}</div>
                  <div className="body-sm">
                    {c.titleEn} · {p.municipality || "Marinduque"} · {placeStatusLabel(p.verificationStatus)}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button
          type="button"
          className="outline-btn"
          style={{ width: "auto", minHeight: 38, padding: "0 16px" }}
          onClick={closeModal}
        >
          {fil ? "Isara" : "Close"}
        </button>
      </div>
    </ModalSheet>
  );
};

export const PlaceCorrectionModal: React.FC<{ place: MarinduquePlace }> = ({ place }) => {
  const { prefs, submitPlaceCorrection, closeModal } = useMoryon();
  const fil = prefs.language === "fil";
  const [issueType, setIssueType] = useState("Wrong location / pin");
  const [notes, setNotes] = useState("");

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader
        title={fil ? "I-report ang Maling Impormasyon" : "Report Incorrect Place Info"}
        subtitle={`${place.name} · ${place.municipality || "Marinduque"}`}
        onClose={closeModal}
      />
      <form
        className="stack-10"
        onSubmit={(e) => {
          e.preventDefault();
          if (!notes.trim()) return;
          submitPlaceCorrection(place, issueType, notes.trim());
          closeModal();
        }}
      >
        <label className="stack-4">
          <span className="label-xs">ISSUE TYPE</span>
          <select className="field-select" value={issueType} onChange={(e) => setIssueType(e.target.value)}>
            <option value="Wrong location / pin">Wrong location / pin</option>
            <option value="Wrong name or category">Wrong name or category</option>
            <option value="Permanently closed / inactive">Permanently closed / inactive</option>
            <option value="Outdated hours or contact">Outdated hours or contact</option>
            <option value="Duplicate record">Duplicate record</option>
          </select>
        </label>
        <label className="stack-4">
          <span className="label-xs">DETAILS / SUGGESTED CORRECTION</span>
          <textarea
            className="field-textarea"
            rows={3}
            placeholder="Share verified details for MoryonGo admin review..."
            required
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 40, padding: "0 14px" }}
            onClick={closeModal}
          >
            {fil ? "Kanselahin" : "Cancel"}
          </button>
          <button className="crimson-btn grow" type="submit" style={{ minHeight: 40 }}>
            Submit for Admin Review
          </button>
        </div>
      </form>
    </ModalSheet>
  );
};

export const AdminAddPlaceModal: React.FC = () => {
  const { camera, addAdminPlace, closeModal } = useMoryon();
  const [name, setName] = useState("");
  const [category, setCategory] = useState(PLACE_CATEGORIES[0].key);
  const [municipality, setMunicipality] = useState(MUNI_CENTERS[0][0]);
  const [barangay, setBarangay] = useState("");
  const [lat, setLat] = useState(camera.lat.toFixed(5));
  const [lng, setLng] = useState(camera.lng.toFixed(5));
  const [openingHours, setOpeningHours] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [coordError, setCoordError] = useState<string | null>(null);

  return (
    <ModalSheet onClose={closeModal}>
      <ModalHeader title="Add Verified Public Place" onClose={closeModal} />
      <form
        className="stack-10"
        onSubmit={(e) => {
          e.preventDefault();
          const cleanName = name.trim();
          if (!cleanName) return;
          const parsedLat = Number(lat);
          const parsedLng = Number(lng);
          if (
            !lat.trim() ||
            !lng.trim() ||
            !Number.isFinite(parsedLat) ||
            !Number.isFinite(parsedLng) ||
            !isWithinMarinduqueBounds(parsedLat, parsedLng)
          ) {
            setCoordError(
              "Enter valid coordinates within Marinduque (13.10°–13.62° N, 121.75°–122.22° E)."
            );
            return;
          }
          const catDef = getPlaceCategoryDef(category);
          addAdminPlace({
            name: cleanName,
            category,
            subCategory: catDef.titleEn,
            municipality,
            barangay: barangay.trim(),
            address: [barangay.trim() ? `Brgy. ${barangay.trim()}` : "", municipality, "Marinduque"]
              .filter(Boolean)
              .join(", "),
            lat: parsedLat,
            lng: parsedLng,
            openingHours: openingHours.trim(),
            contactPhone: contactPhone.trim(),
            verificationStatus: "verified"
          });
          closeModal();
        }}
      >
        <input
          className="field-input"
          placeholder="Official public / business name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <select className="field-select" value={category} onChange={(e) => setCategory(e.target.value)}>
          {PLACE_CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {c.icon} {c.titleEn}
            </option>
          ))}
        </select>
        <select className="field-select" value={municipality} onChange={(e) => setMunicipality(e.target.value)}>
          {MUNI_CENTERS.map(([m]) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <input
          className="field-input"
          placeholder="Barangay (optional)"
          value={barangay}
          onChange={(e) => setBarangay(e.target.value)}
        />
        <div className="stack-6">
          <div className="row" style={{ gap: 8 }}>
            <input
              className="field-input"
              type="number"
              step="0.00001"
              required
              value={lat}
              onChange={(e) => {
                setLat(e.target.value);
                setCoordError(null);
              }}
            />
            <input
              className="field-input"
              type="number"
              step="0.00001"
              required
              value={lng}
              onChange={(e) => {
                setLng(e.target.value);
                setCoordError(null);
              }}
            />
          </div>
          {coordError && <div className="gps-warning-box danger">{coordError}</div>}
        </div>
        <input
          className="field-input"
          placeholder="Verified opening hours (optional — leave blank if unknown)"
          value={openingHours}
          onChange={(e) => setOpeningHours(e.target.value)}
        />
        <input
          className="field-input"
          placeholder="Verified public contact (optional)"
          value={contactPhone}
          onChange={(e) => setContactPhone(e.target.value)}
        />
        <div className="body-sm">
          Strict privacy: only add public places, government offices, or commercial establishments — never private residences.
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className="outline-btn"
            style={{ width: "auto", minHeight: 40, padding: "0 14px" }}
            onClick={closeModal}
          >
            Cancel
          </button>
          <button className="crimson-btn grow" type="submit" style={{ minHeight: 40 }}>
            Save Verified Place
          </button>
        </div>
      </form>
    </ModalSheet>
  );
};
