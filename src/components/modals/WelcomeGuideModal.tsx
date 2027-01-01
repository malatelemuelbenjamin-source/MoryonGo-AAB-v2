import React, { useMemo, useState } from "react";
import { MUNI_CENTERS } from "../../constants/marinduque";
import { useAuth } from "../../context/AuthContext";
import { useMoryon } from "../../context/MoryonContext";
import type { MunicipalityName } from "../../types/weather";
import {
  formatHomeOriginName,
  isValidHomeCoords,
  markWelcomeGuideSeen,
  normalizeHomeCoords,
  readStoredHomeOrigin,
  writeStoredHomeOrigin
} from "../../utils/homeOrigin";
import { ModalHeader, ModalSheet } from "../ModalSheet";

const PROMO_POSTERS: readonly { src: string; alt: string; caption: string }[] = [
  {
    src: "/assets/aistudio/Moryon_Go__Marinduque_Travel_Guide_fafb8416.png",
    alt: "MoryonGo Commuter App — Your Travel Guide in Marinduque",
    caption: "MoryonGo — Your Travel Guide in Marinduque!"
  },
  {
    src: "/assets/aistudio/MoryonGo_Marinduque_Commuter_Guide_5ca72ff8.png",
    alt: "MoryonGo Marinduque Commuter Guide — Routes, Weather, Fare Guide & Navigation",
    caption: "Mga ruta, real-time weather, fare guide at trip tracking sa iisang app."
  },
  {
    src: "/assets/aistudio/MoryonGo_Marinduque_Travel_App_Poster_34fd3558.png",
    alt: "MoryonGo Now Available in Marinduque — Covering All 6 Municipalities",
    caption: "Sumasaklaw sa lahat ng 6 na bayan: Boac, Mogpog, Gasan, Buenavista, Santa Cruz at Torrijos."
  }
];

const TOTAL_STEPS = 5;

export const WelcomeGuideModal: React.FC = () => {
  const { allBarangays, setOriginPoint, setCamera, setActiveModal, closeModal, showToast } =
    useMoryon();
  const { user, profile, updateProfileSettings } = useAuth();

  const existingOrigin = useMemo(
    () => readStoredHomeOrigin(user?.uid ?? null),
    [user?.uid]
  );

  // Step 0 always opens with the user's 3 MoryonGo launch posters first
  const [step, setStep] = useState(0);
  const [posterIdx, setPosterIdx] = useState(0);
  const [selectedMuni, setSelectedMuni] = useState<MunicipalityName>(
    profile?.homeMunicipality ?? existingOrigin?.municipality ?? "Boac"
  );
  const [selectedBarangay, setSelectedBarangay] = useState<string>(
    profile?.homeBarangay ?? existingOrigin?.barangay ?? ""
  );
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isSavingOrigin, setIsSavingOrigin] = useState(false);

  const muniBarangays = useMemo(
    () =>
      allBarangays
        .filter((b) => b.municipality === selectedMuni)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [allBarangays, selectedMuni]
  );

  const resolveSelectedCoords = (): {
    lat: number;
    lng: number;
    name: string;
    barangay: string | null;
    source: "barangay" | "municipality" | "gps";
  } => {
    if (gpsCoords && isValidHomeCoords(gpsCoords.lat, gpsCoords.lng)) {
      const label = selectedBarangay
        ? `Lokasyon ko (${selectedBarangay}, ${selectedMuni})`
        : `Lokasyon ko (${selectedMuni})`;
      return {
        lat: gpsCoords.lat,
        lng: gpsCoords.lng,
        name: label,
        barangay: selectedBarangay || null,
        source: "gps"
      };
    }

    const brgyMatch = selectedBarangay
      ? muniBarangays.find((b) => b.name === selectedBarangay)
      : undefined;
    const brgyCoords = brgyMatch ? normalizeHomeCoords(brgyMatch.lat, brgyMatch.lng) : null;
    if (brgyMatch && brgyCoords) {
      return {
        lat: brgyCoords.lat,
        lng: brgyCoords.lng,
        name: formatHomeOriginName(selectedMuni, brgyMatch.name),
        barangay: brgyMatch.name,
        source: "barangay"
      };
    }

    const center = MUNI_CENTERS.find(([mName]) => mName === selectedMuni) ?? MUNI_CENTERS[0];
    return {
      lat: center[1],
      lng: center[2],
      name: formatHomeOriginName(selectedMuni, brgyMatch?.name ?? null),
      barangay: brgyMatch?.name ?? null,
      source: "municipality"
    };
  };

  const handleUseGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("Hindi available ang GPS sa device na ito. Pumili na lang ng bayan at barangay.");
      return;
    }
    setIsLocating(true);
    setGpsStatus("Kinukuha ang iyong pribadong lokasyon…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const { latitude, longitude } = pos.coords;
        if (!isValidHomeCoords(latitude, longitude)) {
          setGpsStatus("Hindi valid ang nakuhang GPS coordinates. Pumili ng barangay sa listahan.");
          return;
        }
        setGpsCoords({ lat: latitude, lng: longitude });
        setGpsStatus("✓ Nakuha ang iyong sariling lokasyon! Pribado ito at hindi makikita ng ibang users.");
      },
      () => {
        setIsLocating(false);
        setGpsStatus(
          "Hindi nabigyan ng permission ang GPS. Puwede kang pumili ng sarili mong bayan at barangay sa itaas."
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleSaveStartingPoint = async () => {
    const resolved = resolveSelectedCoords();
    setIsSavingOrigin(true);
    try {
      const uidScope = user?.uid ?? null;
      writeStoredHomeOrigin(uidScope, {
        name: resolved.name,
        municipality: selectedMuni,
        barangay: resolved.barangay,
        lat: resolved.lat,
        lng: resolved.lng,
        source: resolved.source,
        updatedAtMs: Date.now()
      });
      setOriginPoint({ name: resolved.name, lat: resolved.lat, lng: resolved.lng });
      setCamera((c) => ({ ...c, lat: resolved.lat, lng: resolved.lng, zoom: Math.max(c.zoom, 13.5) }));
      if (user) {
        await updateProfileSettings({
          homeMunicipality: selectedMuni,
          homeBarangay: resolved.barangay,
          homeLat: resolved.lat,
          homeLng: resolved.lng
        });
      }
      showToast(`Naitakda ang iyong starting point: ${resolved.name}`);
      setStep(3);
    } finally {
      setIsSavingOrigin(false);
    }
  };

  const handleClose = () => {
    markWelcomeGuideSeen();
    closeModal();
  };

  const handleOpenProfile = () => {
    markWelcomeGuideSeen();
    setActiveModal({ type: "auth" });
  };

  const stepTitles = [
    "MoryonGo v2.9 (8) — Marinduque!",
    "Maligayang Pagdating sa MoryonGo!",
    "Itakda ang Iyong Starting Point",
    "Sariling Profile at Larawan",
    "Ligtas at Pribado ang Coordinates"
  ];

  const stepSubtitles = [
    `Larawan ${posterIdx + 1} ng ${PROMO_POSTERS.length} · Pindutin ang ✕ kung gusto nang magpatuloy`,
    "Gabay para sa mga commuter ng Marinduque",
    "Kung saan ka nakatira, doon magsisimula ang biyahe mo",
    "Mag-sign in at mag-upload ng sariling profile photo",
    "Protektado at hindi makikita ng ibang users"
  ];

  const currentPoster = PROMO_POSTERS[posterIdx];

  return (
    <ModalSheet onClose={handleClose} maxWidth={500}>
      <ModalHeader
        title={stepTitles[step]}
        subtitle={stepSubtitles[step]}
        onClose={handleClose}
      />

      <div className="modal-body stack-12" data-testid="welcome_guide_modal">
        {/* Progress indicator */}
        <div
          className="row"
          style={{ justifyContent: "center", gap: 6, marginBottom: 2 }}
          aria-label={`Hakbang ${step + 1} ng ${TOTAL_STEPS}`}
        >
          {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setStep(idx)}
              aria-label={`Pumunta sa hakbang ${idx + 1}`}
              style={{
                width: idx === step ? 24 : 8,
                height: 8,
                borderRadius: 999,
                border: "none",
                background: idx === step ? "var(--primary)" : "var(--line)",
                cursor: "pointer",
                transition: "width 0.18s ease"
              }}
            />
          ))}
        </div>

        {/* Step 0: User's 3 Launch Posters Showcase */}
        {step === 0 && (
          <div className="stack-10" data-testid="welcome_poster_showcase">
            <div
              className="moryon-card"
              style={{
                position: "relative",
                overflow: "hidden",
                background: "#0b1220",
                padding: 6,
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              <img
                src={currentPoster.src}
                alt={currentPoster.alt}
                data-testid="welcome_poster_img"
                style={{
                  width: "100%",
                  maxHeight: "48dvh",
                  objectFit: "contain",
                  borderRadius: 10,
                  display: "block"
                }}
              />
              <button
                type="button"
                aria-label="Nakaraang poster"
                onClick={() =>
                  setPosterIdx((i) => (i - 1 + PROMO_POSTERS.length) % PROMO_POSTERS.length)
                }
                style={{
                  position: "absolute",
                  left: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  border: "1.5px solid rgba(255,255,255,0.65)",
                  background: "rgba(15,23,42,0.78)",
                  color: "#ffffff",
                  fontWeight: 800,
                  fontSize: "1.1rem",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center"
                }}
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Susunod na poster"
                onClick={() => setPosterIdx((i) => (i + 1) % PROMO_POSTERS.length)}
                style={{
                  position: "absolute",
                  right: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  border: "1.5px solid rgba(255,255,255,0.65)",
                  background: "rgba(15,23,42,0.78)",
                  color: "#ffffff",
                  fontWeight: 800,
                  fontSize: "1.1rem",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center"
                }}
              >
                ›
              </button>
            </div>

            <div className="row" style={{ justifyContent: "center", gap: 8 }}>
              {PROMO_POSTERS.map((poster, i) => (
                <button
                  key={poster.src}
                  type="button"
                  onClick={() => setPosterIdx(i)}
                  aria-label={`Tingnan ang poster ${i + 1}`}
                  style={{
                    width: 48,
                    height: 36,
                    padding: 2,
                    borderRadius: 8,
                    border: i === posterIdx ? "2px solid var(--primary)" : "1px solid var(--line)",
                    background: "#0b1220",
                    cursor: "pointer",
                    overflow: "hidden"
                  }}
                >
                  <img
                    src={poster.src}
                    alt=""
                    style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 4 }}
                  />
                </button>
              ))}
            </div>

            <div className="body-sm" style={{ textAlign: "center", fontWeight: 600 }}>
              {currentPoster.caption}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="stack-10">
            <div className="moryon-card pad-12 stack-8" style={{ background: "var(--surface-2)" }}>
              <div style={{ fontSize: "1.35rem" }} aria-hidden="true">
                👋🗺️
              </div>
              <p className="body-sm" style={{ lineHeight: 1.55 }}>
                <strong>Kumusta, Marinduqueño!</strong> Ang <strong>MoryonGo</strong> ay gabay sa
                biyahe, pamasahe, ruta ng jeepney, tricycle, at ferry, panahon, at 218 barangay ng
                Marinduque.
              </p>
            </div>

            <div className="moryon-card pad-12 stack-8">
              <div className="label-xs">MABILIS NA GABAY</div>
              <div className="body-sm" style={{ lineHeight: 1.55 }}>
                <strong>• Iba-iba ang starting point ng bawat user:</strong> Hindi pare-pareho ang
                lokasyon ng lahat. Puwede mong itakda ang sarili mong bayan, barangay, o GPS.
              </div>
              <div className="body-sm" style={{ lineHeight: 1.55 }}>
                <strong>• Sariling profile at photo:</strong> Kapag nag-sign in ka, may sarili kang
                account at puwede kang mag-upload ng sariling larawan mula sa iyong browser o phone.
              </div>
              <div className="body-sm" style={{ lineHeight: 1.55 }}>
                <strong>• Ligtas ang privacy:</strong> Nakatago ang coordinates mo at hindi ito
                kailanman makikita ng ibang users.
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="stack-10">
            <p className="body-sm" style={{ lineHeight: 1.5 }}>
              Piliin kung <strong>saan ka mismong nakatira</strong> para doon magsimula ang mapa at
              trip planner mo. Halimbawa, kung taga-Boac, Mogpog, Gasan, Buenavista, Torrijos, o
              Santa Cruz ka — sarili mo itong starting point.
            </p>

            <div className="moryon-card pad-12 stack-10">
              <label className="stack-4">
                <span className="label-xs">BAYAN / MUNISIPYO</span>
                <select
                  className="field-input"
                  data-testid="welcome_guide_muni_select"
                  value={selectedMuni}
                  onChange={(e) => {
                    setSelectedMuni(e.target.value as MunicipalityName);
                    setSelectedBarangay("");
                    setGpsCoords(null);
                    setGpsStatus(null);
                  }}
                >
                  {MUNI_CENTERS.map(([mName]) => (
                    <option key={mName} value={mName}>
                      {mName}, Marinduque
                    </option>
                  ))}
                </select>
              </label>

              <label className="stack-4">
                <span className="label-xs">BARANGAY (SARILING STARTING POINT)</span>
                <select
                  className="field-input"
                  data-testid="welcome_guide_brgy_select"
                  value={selectedBarangay}
                  onChange={(e) => {
                    setSelectedBarangay(e.target.value);
                    setGpsCoords(null);
                    setGpsStatus(null);
                  }}
                >
                  <option value="">Sentro ng {selectedMuni}</option>
                  {muniBarangays.map((b) => (
                    <option key={b.id} value={b.name}>
                      Brgy. {b.name}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                className="outline-btn"
                data-testid="welcome_guide_gps_btn"
                disabled={isLocating}
                onClick={handleUseGps}
              >
                {isLocating
                  ? "Kinukuha ang iyong GPS…"
                  : "📍 Gamitin ang Aking Kasalukuyang GPS"}
              </button>

              {gpsStatus && (
                <div
                  className="body-sm"
                  style={{
                    fontSize: "0.75rem",
                    color: gpsCoords ? "#059669" : "var(--ink-soft)",
                    lineHeight: 1.45
                  }}
                >
                  {gpsStatus}
                </div>
              )}
            </div>

            <div className="body-sm" style={{ fontSize: "0.72rem", color: "var(--ink-soft)" }}>
              🔒 Pribado: Sa device mo at sa sarili mong account lang sine-save ang starting point
              mo.
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="stack-10">
            <div className="moryon-card pad-12 stack-8" style={{ background: "var(--surface-2)" }}>
              <div style={{ fontSize: "1.3rem" }} aria-hidden="true">
                👤📸
              </div>
              <p className="body-sm" style={{ lineHeight: 1.55 }}>
                Kapag nag-sign in ka gamit ang Google account, magkakaroon ka ng{" "}
                <strong>sariling commuter profile</strong>:
              </p>
              <div className="body-sm" style={{ lineHeight: 1.55 }}>
                • Mag-upload ng sarili mong <strong>profile photo</strong> direkta mula sa iyong
                browser o gallery ng phone (JPG, PNG, o WebP).
              </div>
              <div className="body-sm" style={{ lineHeight: 1.55 }}>
                • I-save ang iyong pangalan, discount type (Regular / Student / Senior / PWD), at
                sariling barangay starting point.
              </div>
              <div className="body-sm" style={{ lineHeight: 1.55 }}>
                • Naka-sync din nang pribado ang iyong saved places at ride logs sa cloud.
              </div>
            </div>

            <button
              type="button"
              className="outline-btn"
              data-testid="welcome_guide_open_profile_btn"
              onClick={handleOpenProfile}
            >
              {user
                ? "Buksan ang Aking Profile at Photo Upload"
                : "Mag-sign in / Gumawa ng Profile"}
            </button>
          </div>
        )}

        {step === 4 && (
          <div className="stack-10">
            <div className="moryon-card pad-12 stack-8" style={{ background: "var(--surface-2)" }}>
              <div style={{ fontSize: "1.35rem" }} aria-hidden="true">
                🔒🛡️
              </div>
              <div className="title-sm">Protektado ang Iyong Coordinates</div>
              <p className="body-sm" style={{ lineHeight: 1.55 }}>
                Iniingatan ng MoryonGo ang kaligtasan at privacy ng bawat user:
              </p>
              <div className="body-sm" style={{ lineHeight: 1.55 }}>
                • <strong>Hindi makikita ng ibang users</strong> kung nasaan ka o ano ang iyong live
                GPS coordinates.
              </div>
              <div className="body-sm" style={{ lineHeight: 1.55 }}>
                • <strong>Ikaw lang ang may access</strong> sa iyong home starting point, saved
                places, at ride history.
              </div>
              <div className="body-sm" style={{ lineHeight: 1.55 }}>
                • Puwede mong buksan muli ang mga poster at gabay na ito anumang oras sa{" "}
                <strong>More → Mga Poster at Gabay (Tagalog)</strong>.
              </div>
            </div>
          </div>
        )}

        {/* Navigation footer */}
        <div className="row" style={{ gap: 8, marginTop: 4, flexWrap: "wrap" }}>
          {step > 0 ? (
            <button
              type="button"
              className="outline-btn grow"
              style={{ flex: "1 1 140px" }}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              ← Bumalik
            </button>
          ) : (
            <button
              type="button"
              className="outline-btn grow"
              style={{ flex: "1 1 140px" }}
              onClick={handleClose}
            >
              Isara / Buksan ang App
            </button>
          )}

          {step === 2 ? (
            <button
              type="button"
              className="crimson-btn grow"
              style={{ flex: "1 1 140px" }}
              data-testid="welcome_guide_save_origin_btn"
              disabled={isSavingOrigin}
              onClick={() => void handleSaveStartingPoint()}
            >
              {isSavingOrigin ? "Sine-save…" : "I-save at Magpatuloy →"}
            </button>
          ) : step < TOTAL_STEPS - 1 ? (
            <button
              type="button"
              className="crimson-btn grow"
              style={{ flex: "1 1 140px" }}
              data-testid="welcome_guide_next_btn"
              onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
            >
              {step === 0 ? "Gabay at Starting Point →" : "Susunod →"}
            </button>
          ) : (
            <button
              type="button"
              className="crimson-btn grow"
              style={{ flex: "1 1 140px" }}
              data-testid="welcome_guide_done_btn"
              onClick={handleClose}
            >
              ✓ Simulan na ang MoryonGo!
            </button>
          )}
        </div>
      </div>
    </ModalSheet>
  );
};
