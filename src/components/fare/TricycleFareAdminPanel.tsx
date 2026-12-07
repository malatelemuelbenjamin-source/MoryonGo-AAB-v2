import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import {
  ILAYA_I_ZONE_ID,
  ILAYA_II_DISCOUNT_COLUMN_LABEL,
  ILAYA_II_ZONE_ID,
  LOCATION_PENDING_LABEL,
  POBLACION_ZONE_ID,
  RIVERSIDE_ZONE_ID,
  SEASIDE_ZONE_ID,
  SPECIAL_ZONE_I_ID,
  SPECIAL_ZONE_II_ID,
  doesRecordMatchQuery,
  filterFareRecordsByStatus,
  filterFareRecordsByZoneAndQuery,
  formatAliasesInput,
  formatMatrixPeso,
  formatRecordCoordLabel,
  getPendingVerificationRecords,
  getPlottableFareRecords,
  hasRecordCoordinates,
  isRecordLocationPending,
  isRecordPlottableOnMap,
  parseAliasesInput,
  validateFareCoordinates
} from "../../services/tricycleFareMatrixService";
import type { FareRecordLocationStatusFilter } from "../../services/tricycleFareMatrixService";
import { searchMarinduqueOnline } from "../../services/osmService";
import type { IslandSettlement, MarinduquePlace, OsmBuilding, SearchHit } from "../../types/moryon";
import type { TricycleFareRecord } from "../../types/tricycleFareMatrix";
import { TricycleZoneFareMap } from "./TricycleZoneFareMap";
import type { PreviewDraftMarker } from "./TricycleZoneFareMap";

interface RealMapMatchItem {
  id: string;
  icon: string;
  title: string;
  subtitle: string;
  sourceBadge: string;
  sourceValue: string;
  lat: number;
  lng: number;
  score: number;
}

function buildSuggestedLookupQuery(destination: string): string {
  const cleaned = destination
    .replace(/\([^)]*\)/g, " ")
    .replace(/[/,]+/g, " ")
    .replace(/\b(res\.?|gov\.?|center|brgy\.?|highway|labas|loob|hulo|ilaya)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || destination.trim();
}

function extractLookupKeywords(destination: string): string[] {
  const words = destination
    .toUpperCase()
    .replace(/[().,/–-]+/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !["ETC", "AND", "THE", "BRGY", "RES"].includes(w));
  return Array.from(new Set(words)).slice(0, 6);
}

function roundRealCoord(v: number): number {
  return Math.round(v * 1_000_000) / 1_000_000;
}

function searchLocalRealMapEntities(
  query: string,
  places: MarinduquePlace[],
  buildings: OsmBuilding[],
  settlements: IslandSettlement[]
): RealMapMatchItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length === 0) return [];

  const matches: RealMapMatchItem[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (item: RealMapMatchItem) => {
    const key = `${item.title.toLowerCase()}:${item.lat.toFixed(4)}:${item.lng.toFixed(4)}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    matches.push(item);
  };

  for (const p of places) {
    const hay = `${p.name} ${p.barangay} ${p.municipality} ${p.subCategory} ${p.address}`.toLowerCase();
    const matchedCount = tokens.filter((t) => hay.includes(t)).length;
    if (matchedCount === 0) continue;
    const exactName = p.name.toLowerCase().includes(q) ? 25 : 0;
    const boacBoost = (p.municipality || "").toLowerCase() === "boac" ? 12 : 0;
    pushUnique({
      id: `place:${p.id}`,
      icon: "🏛️",
      title: p.name,
      subtitle: `${p.subCategory || "Verified Place"} · ${p.barangay ? `Brgy. ${p.barangay}, ` : ""}${p.municipality}`,
      sourceBadge: p.verificationStatus === "verified" ? "Verified Place" : "OSM Place",
      sourceValue: `${p.source || "OpenStreetMap"} · ${p.name}`,
      lat: roundRealCoord(p.lat),
      lng: roundRealCoord(p.lng),
      score: matchedCount * 18 + exactName + boacBoost
    });
  }

  // Strictly non-residential named OSM buildings (preserve house privacy)
  for (const b of buildings) {
    if (b.category === "house" || !b.hasOfficialName) continue;
    const hay = `${b.name} ${b.subType} ${b.address}`.toLowerCase();
    const matchedCount = tokens.filter((t) => hay.includes(t)).length;
    if (matchedCount === 0) continue;
    const exactName = b.name.toLowerCase().includes(q) ? 22 : 0;
    pushUnique({
      id: `bld:${b.id}`,
      icon: "🏢",
      title: b.name,
      subtitle: `${b.subType || "OSM Building"}${b.address ? ` · ${b.address}` : ""}`,
      sourceBadge: "OSM Building",
      sourceValue: `OpenStreetMap Building · ${b.name}`,
      lat: roundRealCoord(b.centerLat),
      lng: roundRealCoord(b.centerLng),
      score: matchedCount * 16 + exactName
    });
  }

  for (const s of settlements) {
    const hay = `${s.name} ${s.kind} ${s.municipality} ${s.barangay || ""}`.toLowerCase();
    const matchedCount = tokens.filter((t) => hay.includes(t)).length;
    if (matchedCount === 0) continue;
    const exactName = s.name.toLowerCase().includes(q) ? 18 : 0;
    const boacBoost = (s.municipality || "").toLowerCase() === "boac" ? 10 : 0;
    pushUnique({
      id: `stl:${s.id}`,
      icon: s.kind === "barangay" ? "🏘️" : "📍",
      title: s.kind === "barangay" && !/^brgy/i.test(s.name) ? `Brgy. ${s.name}` : s.name,
      subtitle: `${s.kind} · ${s.municipality}, Marinduque`,
      sourceBadge: s.source || "PSGC / OSM",
      sourceValue: `${s.source || "PSGC / OSM"} · ${s.name}`,
      lat: roundRealCoord(s.lat),
      lng: roundRealCoord(s.lng),
      score: matchedCount * 14 + exactName + boacBoost
    });
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, 8);
}

function formatAuditTime(ms: number): string {
  try {
    return new Date(ms).toLocaleString("en-PH", {
      timeZone: "Asia/Manila",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function parseOptionalCoord(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : Number.NaN;
}

export const TricycleFareAdminPanel: React.FC = () => {
  const {
    prefs,
    monitorRole,
    setMonitorRole,
    tricycleFareZones,
    tricycleFareRecords,
    tricycleFareAuditLogs,
    addTricycleFareRecord,
    updateTricycleFareRecord,
    deleteTricycleFareRecord,
    updateTricycleFareZone,
    openTricycleZonePortal,
    buildings,
    mergedPlaces,
    settlements
  } = useMoryon();

  const isAuthorized = monitorRole === "authorized_monitor";

  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    () => tricycleFareZones[0]?.id || ILAYA_II_ZONE_ID
  );
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<FareRecordLocationStatusFilter>("all");
  const [crossZonePendingMode, setCrossZonePendingMode] = useState<boolean>(false);

  // Add destination form state
  const [newDestination, setNewDestination] = useState("");
  const [newRegularFare, setNewRegularFare] = useState("");
  const [newDiscountedFare, setNewDiscountedFare] = useState("");
  const [newLatitude, setNewLatitude] = useState("");
  const [newLongitude, setNewLongitude] = useState("");
  const [newLocationVerified, setNewLocationVerified] = useState(false);
  const [newMapVisibility, setNewMapVisibility] = useState(true);
  const [newCoordSource, setNewCoordSource] = useState("");
  const [newAliases, setNewAliases] = useState("");
  const [formFeedback, setFormFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null
  );

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDestination, setEditDestination] = useState("");
  const [editRegularFare, setEditRegularFare] = useState("");
  const [editDiscountedFare, setEditDiscountedFare] = useState("");
  const [editLatitude, setEditLatitude] = useState("");
  const [editLongitude, setEditLongitude] = useState("");
  const [editLocationVerified, setEditLocationVerified] = useState(false);
  const [editMapVisibility, setEditMapVisibility] = useState(true);
  const [editCoordSource, setEditCoordSource] = useState("");
  const [editAliases, setEditAliases] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  // Inline delete confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Live map preview state (authorized admins)
  const [showMapPreview, setShowMapPreview] = useState(false);
  const [previewRecordId, setPreviewRecordId] = useState<string | null>(null);
  const [previewDraft, setPreviewDraft] = useState<PreviewDraftMarker | null>(null);
  const [previewFocusNonce, setPreviewFocusNonce] = useState(0);
  const mapPreviewCardRef = useRef<HTMLDivElement | null>(null);

  // Real-Map OSM Building & Landmark Lookup state (inside Edit / Add verification flow)
  const [osmQuery, setOsmQuery] = useState("");
  const [osmOnlineResults, setOsmOnlineResults] = useState<RealMapMatchItem[]>([]);
  const [osmSearchLoading, setOsmSearchLoading] = useState(false);
  const [osmSearchStatus, setOsmSearchStatus] = useState<string | null>(null);
  const [showAddOsmLookup, setShowAddOsmLookup] = useState(false);
  const osmAbortRef = useRef<AbortController | null>(null);

  const selectedZone = useMemo(
    () =>
      tricycleFareZones.find((z) => z.id === selectedZoneId) || tricycleFareZones[0] || null,
    [tricycleFareZones, selectedZoneId]
  );

  const zoneId = selectedZone?.id || ILAYA_II_ZONE_ID;

  // Zone-level settings editor state (Publish status, Origin point, Night Trip notice, Capacity notice)
  const [zoneSettingsOpen, setZoneSettingsOpen] = useState(false);
  const [pickingOriginCoord, setPickingOriginCoord] = useState(false);
  const [zoneIsActive, setZoneIsActive] = useState(true);
  const [zoneHasOrigin, setZoneHasOrigin] = useState(false);
  const [zoneOriginName, setZoneOriginName] = useState("");
  const [zoneOriginLat, setZoneOriginLat] = useState("");
  const [zoneOriginLng, setZoneOriginLng] = useState("");
  const [zoneOriginSource, setZoneOriginSource] = useState("");
  const [zoneHasNightNotice, setZoneHasNightNotice] = useState(false);
  const [nightTitle, setNightTitle] = useState("SPECIAL NIGHT TRIP FARE");
  const [nightPeriod, setNightPeriod] = useState("9:00 PM – 4:00 AM");
  const [nightBaseKm, setNightBaseKm] = useState("3");
  const [nightBaseLabel, setNightBaseLabel] = useState("First three (3) kilometers");
  const [nightBaseFare, setNightBaseFare] = useState("135.00");
  const [nightAddFare, setNightAddFare] = useState("10.00");
  const [nightAddLabel, setNightAddLabel] = useState("₱10.00 for every kilometer thereafter.");
  const [nightNote, setNightNote] = useState("");
  const [zoneCapacityNotice, setZoneCapacityNotice] = useState("");
  const [zoneSettingsFeedback, setZoneSettingsFeedback] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!selectedZone) return;
    setPickingOriginCoord(false);
    setZoneSettingsFeedback(null);
    setZoneIsActive(selectedZone.isActive);
    setZoneHasOrigin(Boolean(selectedZone.origin));
    setZoneOriginName(selectedZone.origin?.name || "");
    setZoneOriginLat(
      selectedZone.origin ? String(selectedZone.origin.latitude) : ""
    );
    setZoneOriginLng(
      selectedZone.origin ? String(selectedZone.origin.longitude) : ""
    );
    setZoneOriginSource(selectedZone.origin?.coordinateSource || "");
    setZoneHasNightNotice(Boolean(selectedZone.nightTripNotice));
    setNightTitle(selectedZone.nightTripNotice?.title || "SPECIAL NIGHT TRIP FARE");
    setNightPeriod(selectedZone.nightTripNotice?.operatingPeriod || "9:00 PM – 4:00 AM");
    setNightBaseKm(
      selectedZone.nightTripNotice ? String(selectedZone.nightTripNotice.baseDistanceKm) : "3"
    );
    setNightBaseLabel(
      selectedZone.nightTripNotice?.baseDistanceLabel || "First three (3) kilometers"
    );
    setNightBaseFare(
      selectedZone.nightTripNotice
        ? selectedZone.nightTripNotice.baseFare.toFixed(2)
        : "135.00"
    );
    setNightAddFare(
      selectedZone.nightTripNotice
        ? selectedZone.nightTripNotice.additionalPerKmFare.toFixed(2)
        : "10.00"
    );
    setNightAddLabel(
      selectedZone.nightTripNotice?.additionalLabel ||
        "₱10.00 for every kilometer thereafter."
    );
    setNightNote(selectedZone.nightTripNotice?.note || "");
    setZoneCapacityNotice(selectedZone.passengerCapacityNotice || "");
    setZoneSettingsOpen(
      Boolean(
        selectedZone.origin ||
          selectedZone.nightTripNotice ||
          selectedZone.passengerCapacityNotice
      )
    );
  }, [selectedZone]);

  const handleSaveZoneSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedZone || !isAuthorized) return;
    setZoneSettingsFeedback(null);

    const originLatNum = parseOptionalCoord(zoneOriginLat);
    const originLngNum = parseOptionalCoord(zoneOriginLng);
    if (zoneHasOrigin) {
      if (!zoneOriginName.trim()) {
        setZoneSettingsFeedback({ kind: "err", text: "Origin name is required." });
        return;
      }
      if (
        originLatNum === null ||
        originLngNum === null ||
        Number.isNaN(originLatNum) ||
        Number.isNaN(originLngNum)
      ) {
        setZoneSettingsFeedback({
          kind: "err",
          text: "Enter valid numeric latitude and longitude for the origin point."
        });
        return;
      }
    }

    const baseKmNum = Number(nightBaseKm.trim());
    const baseFareNum = Number(nightBaseFare.trim());
    const addFareNum = Number(nightAddFare.trim());

    const res = updateTricycleFareZone(selectedZone.id, {
      isActive: zoneIsActive,
      origin: zoneHasOrigin
        ? {
            name: zoneOriginName.trim(),
            latitude: originLatNum as number,
            longitude: originLngNum as number,
            coordinateSource: zoneOriginSource.trim() || null
          }
        : null,
      nightTripNotice: zoneHasNightNotice
        ? {
            title: nightTitle.trim() || "SPECIAL NIGHT TRIP FARE",
            operatingPeriod: nightPeriod.trim(),
            baseDistanceKm: baseKmNum,
            baseDistanceLabel: nightBaseLabel.trim(),
            baseFare: baseFareNum,
            additionalPerKmFare: addFareNum,
            additionalLabel: nightAddLabel.trim(),
            note: nightNote.trim() || null
          }
        : null,
      passengerCapacityNotice: zoneCapacityNotice.trim() || null
    });

    if (!res.ok) {
      setZoneSettingsFeedback({
        kind: "err",
        text: res.error || "Unable to save zone settings."
      });
      return;
    }
    setPickingOriginCoord(false);
    setZoneSettingsFeedback({
      kind: "ok",
      text: `Saved ${selectedZone.name} settings and recorded audit entry.`
    });
  };

  const zoneById = useMemo(
    () => new Map(tricycleFareZones.map((z) => [z.id, z])),
    [tricycleFareZones]
  );

  const zoneRecords = useMemo(() => {
    if (!selectedZone) return [];
    return filterFareRecordsByZoneAndQuery(tricycleFareRecords, selectedZone.id, "");
  }, [tricycleFareRecords, selectedZone]);

  const allPendingEntries = useMemo(
    () => getPendingVerificationRecords(tricycleFareRecords, tricycleFareZones),
    [tricycleFareRecords, tricycleFareZones]
  );

  const zonePendingCount = useMemo(
    () => zoneRecords.filter((r) => isRecordLocationPending(r)).length,
    [zoneRecords]
  );

  const zoneHiddenCount = useMemo(
    () => filterFareRecordsByStatus(zoneRecords, "hidden").length,
    [zoneRecords]
  );

  const filteredRecords = useMemo(() => {
    if (crossZonePendingMode) {
      return allPendingEntries
        .map((e) => e.record)
        .filter((r) => doesRecordMatchQuery(r, search));
    }
    if (!selectedZone) return [];
    const searched = filterFareRecordsByZoneAndQuery(tricycleFareRecords, selectedZone.id, search);
    return filterFareRecordsByStatus(searched, statusFilter);
  }, [
    crossZonePendingMode,
    allPendingEntries,
    selectedZone,
    tricycleFareRecords,
    search,
    statusFilter
  ]);

  const plottableCount = useMemo(
    () => getPlottableFareRecords(tricycleFareRecords, zoneId).length,
    [tricycleFareRecords, zoneId]
  );

  const zoneAuditLogs = useMemo(() => {
    if (!selectedZone) return tricycleFareAuditLogs;
    return tricycleFareAuditLogs.filter((entry) => entry.zoneId === selectedZone.id);
  }, [tricycleFareAuditLogs, selectedZone]);

  const discountLabel = selectedZone?.discountColumnLabel || ILAYA_II_DISCOUNT_COLUMN_LABEL;

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormFeedback(null);
    if (!selectedZone) return;
    const regNum = Number(newRegularFare.trim());
    const discNum = Number(newDiscountedFare.trim());
    const latVal = parseOptionalCoord(newLatitude);
    const lngVal = parseOptionalCoord(newLongitude);

    const res = addTricycleFareRecord({
      zoneId: selectedZone.id,
      destination: newDestination,
      regularFare: regNum,
      discountedFare: discNum,
      latitude: latVal,
      longitude: lngVal,
      locationVerified: newLocationVerified,
      mapVisibility: newMapVisibility,
      coordinateSource: newCoordSource.trim() || null,
      aliases: parseAliasesInput(newAliases)
    });
    if (!res.ok) {
      setFormFeedback({ kind: "err", text: res.error || "Could not add destination." });
      return;
    }
    setNewDestination("");
    setNewRegularFare("");
    setNewDiscountedFare("");
    setNewLatitude("");
    setNewLongitude("");
    setNewLocationVerified(false);
    setNewMapVisibility(true);
    setNewCoordSource("");
    setNewAliases("");
    setPreviewDraft(null);
    if (res.record) {
      setPreviewRecordId(res.record.id);
    }
    setFormFeedback({
      kind: "ok",
      text: `Added "${res.record?.destination}" to ${selectedZone.name}.`
    });
  };

  const beginEdit = (rec: TricycleFareRecord) => {
    setConfirmDeleteId(null);
    setEditError(null);
    setEditingId(rec.id);
    setEditDestination(rec.destination);
    setEditRegularFare(rec.regularFare.toFixed(2));
    setEditDiscountedFare(rec.discountedFare.toFixed(2));
    setEditLatitude(rec.latitude !== null ? String(rec.latitude) : "");
    setEditLongitude(rec.longitude !== null ? String(rec.longitude) : "");
    setEditLocationVerified(rec.locationVerified);
    setEditMapVisibility(rec.mapVisibility);
    setEditCoordSource(rec.coordinateSource || "");
    setEditAliases(formatAliasesInput(rec.aliases));
    setOsmQuery(buildSuggestedLookupQuery(rec.destination));
    setOsmOnlineResults([]);
    setOsmSearchStatus(null);
  };

  const cancelEdit = () => {
    osmAbortRef.current?.abort();
    setEditingId(null);
    setEditError(null);
    setEditAliases("");
    setPreviewDraft(null);
    setOsmOnlineResults([]);
    setOsmSearchStatus(null);
  };

  const saveEdit = (recordId: string) => {
    setEditError(null);
    const regNum = Number(editRegularFare.trim());
    const discNum = Number(editDiscountedFare.trim());
    const latVal = parseOptionalCoord(editLatitude);
    const lngVal = parseOptionalCoord(editLongitude);

    const res = updateTricycleFareRecord(recordId, {
      destination: editDestination,
      regularFare: regNum,
      discountedFare: discNum,
      latitude: latVal,
      longitude: lngVal,
      locationVerified: editLocationVerified,
      mapVisibility: editMapVisibility,
      coordinateSource: editCoordSource.trim() || null,
      aliases: parseAliasesInput(editAliases)
    });
    if (!res.ok) {
      setEditError(res.error || "Unable to save changes.");
      return;
    }
    setEditingId(null);
    setPreviewDraft(null);
    setPreviewRecordId(recordId);
    setPreviewFocusNonce((n) => n + 1);
  };

  const handleToggleMapVisibility = (rec: TricycleFareRecord) => {
    updateTricycleFareRecord(rec.id, {
      destination: rec.destination,
      regularFare: rec.regularFare,
      discountedFare: rec.discountedFare,
      mapVisibility: !rec.mapVisibility
    });
  };

  const handlePreviewSavedRecord = (rec: TricycleFareRecord) => {
    setPreviewDraft(null);
    setPreviewRecordId(rec.id);
    setShowMapPreview(true);
    setPreviewFocusNonce((n) => n + 1);
  };

  const handleStartVerifyLocation = (rec: TricycleFareRecord) => {
    if (rec.zoneId !== selectedZoneId) {
      setSelectedZoneId(rec.zoneId);
    }
    beginEdit(rec);
    setShowMapPreview(true);
    setPreviewDraft(null);
    setPreviewRecordId(null);
    setPreviewFocusNonce((n) => n + 1);
  };

  const handleMapPickCoordinate = (lat: number, lng: number, suggestedSource?: string) => {
    if (!isAuthorized) return;
    const resolvedSource = suggestedSource?.trim() || "Admin Map Verification · Boac";
    if (pickingOriginCoord) {
      setZoneHasOrigin(true);
      setZoneOriginLat(String(lat));
      setZoneOriginLng(String(lng));
      setZoneOriginSource(suggestedSource?.trim() || zoneOriginSource.trim() || resolvedSource);
      setPickingOriginCoord(false);
      setZoneSettingsFeedback({
        kind: "ok",
        text: `Picked origin coordinates (${lat.toFixed(6)}, ${lng.toFixed(6)}). Click Save Zone Settings to publish.`
      });
      return;
    }
    if (editingId) {
      setEditError(null);
      setEditLatitude(String(lat));
      setEditLongitude(String(lng));
      setEditLocationVerified(true);
      const nextSource = suggestedSource?.trim() || editCoordSource.trim() || resolvedSource;
      setEditCoordSource(nextSource);
      const regNum = Number(editRegularFare.trim());
      const discNum = Number(editDiscountedFare.trim());
      setPreviewDraft({
        destination: editDestination.trim() || "SELECTED DESTINATION",
        regularFare: Number.isFinite(regNum) && regNum > 0 ? regNum : 0,
        discountedFare: Number.isFinite(discNum) && discNum > 0 ? discNum : 0,
        latitude: lat,
        longitude: lng,
        locationVerified: true,
        mapVisibility: editMapVisibility,
        coordinateSource: nextSource
      });
      return;
    }

    setFormFeedback(null);
    setNewLatitude(String(lat));
    setNewLongitude(String(lng));
    setNewLocationVerified(true);
    const nextSource = suggestedSource?.trim() || newCoordSource.trim() || resolvedSource;
    setNewCoordSource(nextSource);
    const regNum = Number(newRegularFare.trim());
    const discNum = Number(newDiscountedFare.trim());
    setPreviewDraft({
      destination: newDestination.trim() || "NEW DESTINATION",
      regularFare: Number.isFinite(regNum) && regNum > 0 ? regNum : 0,
      discountedFare: Number.isFinite(discNum) && discNum > 0 ? discNum : 0,
      latitude: lat,
      longitude: lng,
      locationVerified: true,
      mapVisibility: newMapVisibility,
      coordinateSource: nextSource
    });
  };

  const localRealMapMatches = useMemo(
    () => searchLocalRealMapEntities(osmQuery, mergedPlaces, buildings, settlements),
    [osmQuery, mergedPlaces, buildings, settlements]
  );

  const combinedRealMapMatches = useMemo(() => {
    const out: RealMapMatchItem[] = [];
    const seen = new Set<string>();
    for (const item of [...localRealMapMatches, ...osmOnlineResults]) {
      const key = `${item.title.toLowerCase()}:${item.lat.toFixed(4)}:${item.lng.toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
    return out.slice(0, 10);
  }, [localRealMapMatches, osmOnlineResults]);

  const handleSearchRealMapsOnline = async (queryOverride?: string) => {
    const q = (queryOverride ?? osmQuery).trim();
    if (q.length < 2) {
      setOsmSearchStatus("Enter at least 2 characters (e.g. CAPITOL, MARELCO, LAYLAY CHURCH).");
      return;
    }
    osmAbortRef.current?.abort();
    const ctrl = new AbortController();
    osmAbortRef.current = ctrl;
    setOsmSearchLoading(true);
    setOsmSearchStatus(null);
    try {
      const { hits, ok } = await searchMarinduqueOnline(q, ctrl.signal);
      if (ctrl.signal.aborted) return;
      const mapped: RealMapMatchItem[] = hits.map((h: SearchHit) => ({
        id: `online:${h.id}`,
        icon: h.icon || "📍",
        title: h.title,
        subtitle: h.subtitle,
        sourceBadge: "OSM Live",
        sourceValue: `OpenStreetMap · ${h.title}`,
        lat: roundRealCoord(h.lat ?? 0),
        lng: roundRealCoord(h.lng ?? 0),
        score: h.score
      })).filter((m) => m.lat !== 0 && m.lng !== 0);

      setOsmOnlineResults(mapped);
      if (!ok) {
        setOsmSearchStatus(
          "Live OSM geocoder unreachable right now — showing offline Verified Places, OSM Buildings, & Barangays below."
        );
      } else if (mapped.length === 0) {
        setOsmSearchStatus(
          `No live OSM geocoder hit for "${q}". Try a shorter keyword chip (like LTO, MARELCO, CAPITOL, or barangay name) or tap the building directly on the map.`
        );
      } else {
        setOsmSearchStatus(`Found ${mapped.length} real OpenStreetMap result${mapped.length === 1 ? "" : "s"} in Marinduque.`);
      }
    } finally {
      if (!ctrl.signal.aborted) setOsmSearchLoading(false);
    }
  };

  const applyRealMapMatch = (match: RealMapMatchItem, mode: "edit" | "add", savePreviewOnly = false) => {
    const isEditMode = mode === "edit";
    const regNum = Number((isEditMode ? editRegularFare : newRegularFare).trim());
    const discNum = Number((isEditMode ? editDiscountedFare : newDiscountedFare).trim());
    const destName = (isEditMode ? editDestination : newDestination).trim() || match.title;

    if (!savePreviewOnly) {
      if (isEditMode) {
        setEditError(null);
        setEditLatitude(String(match.lat));
        setEditLongitude(String(match.lng));
        setEditLocationVerified(true);
        setEditCoordSource(match.sourceValue);
      } else {
        setFormFeedback(null);
        setNewLatitude(String(match.lat));
        setNewLongitude(String(match.lng));
        setNewLocationVerified(true);
        setNewCoordSource(match.sourceValue);
      }
    }

    setPreviewDraft({
      destination: destName,
      regularFare: Number.isFinite(regNum) && regNum > 0 ? regNum : 0,
      discountedFare: Number.isFinite(discNum) && discNum > 0 ? discNum : 0,
      latitude: match.lat,
      longitude: match.lng,
      locationVerified: true,
      mapVisibility: isEditMode ? editMapVisibility : newMapVisibility,
      coordinateSource: match.sourceValue
    });
    setShowMapPreview(true);
    setPreviewFocusNonce((n) => n + 1);
  };

  const handlePreviewCoordinates = (params: {
    destination: string;
    regularRaw: string;
    discountedRaw: string;
    latRaw: string;
    lngRaw: string;
    locationVerified: boolean;
    mapVisibility: boolean;
    coordSource: string;
    setError: (msg: string | null) => void;
  }) => {
    params.setError(null);
    const latVal = parseOptionalCoord(params.latRaw);
    const lngVal = parseOptionalCoord(params.lngRaw);
    const check = validateFareCoordinates({
      latitude: latVal,
      longitude: lngVal,
      locationVerified: true
    });
    if (!check.valid || check.latitude === null || check.longitude === null) {
      params.setError(check.error || "Enter valid Marinduque latitude and longitude to preview.");
      return;
    }
    const regNum = Number(params.regularRaw.trim());
    const discNum = Number(params.discountedRaw.trim());
    setPreviewDraft({
      destination: params.destination.trim() || "PREVIEW DESTINATION",
      regularFare: Number.isFinite(regNum) && regNum > 0 ? regNum : 0,
      discountedFare: Number.isFinite(discNum) && discNum > 0 ? discNum : 0,
      latitude: check.latitude,
      longitude: check.longitude,
      locationVerified: params.locationVerified,
      mapVisibility: params.mapVisibility,
      coordinateSource: params.coordSource.trim() || "Admin Coordinate Preview"
    });
    setShowMapPreview(true);
    setPreviewFocusNonce((n) => n + 1);
  };

  return (
    <div className="stack-12" data-testid="tricycle_fare_admin_panel">
      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              <span className="mode-badge tricycle">🛺 Tricycle Fare Matrix Admin</span>
              <span className={`status-pill ${selectedZone?.isActive ? "verified" : "draft"}`}>
                {selectedZone?.isActive ? "ACTIVE ZONE" : "INACTIVE"}
              </span>
            </div>
            <div className="title-md" style={{ marginTop: 4 }}>
              {selectedZone?.name || "ILAYA II ZONE"} Management
            </div>
            <div className="body-sm">
              {isAuthorized
                ? "Authorized Monitor access active — manage destination names, fares, verified GPS coordinates, and map marker visibility."
                : "Read-only commuter view — switch to Authorized Monitor at the top of the dashboard to manage fare matrix records and coordinates."}
            </div>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
              onClick={() => openTricycleZonePortal(zoneId)}
            >
              Open Public Portal
            </button>
            {isAuthorized ? (
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                data-testid="tfm_admin_toggle_preview_btn"
                onClick={() => {
                  setPreviewDraft(null);
                  setShowMapPreview((v) => !v);
                }}
              >
                {showMapPreview ? "Hide Map Preview" : "🗺️ Preview Zone Map"}
              </button>
            ) : null}
            {!isAuthorized ? (
              <button
                type="button"
                className="crimson-btn"
                style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                data-testid="tfm_enable_admin_btn"
                onClick={() => setMonitorRole("authorized_monitor")}
              >
                Enable Monitor Role
              </button>
            ) : null}
          </div>
        </div>

        <div className="dash-kpi-grid">
          <div className="dash-kpi-card">
            <div className="label-xs">ACTIVE ZONES</div>
            <div className="dash-kpi-num" style={{ color: "var(--leaf)" }}>
              {tricycleFareZones.filter((z) => z.isActive).length}
            </div>
          </div>
          <div className="dash-kpi-card">
            <div className="label-xs">VERIFIED PINS</div>
            <div className="dash-kpi-num" style={{ color: "var(--primary)" }}>
              {plottableCount}
            </div>
          </div>
          <div
            className="dash-kpi-card"
            style={{ cursor: "pointer" }}
            data-testid="tfm_admin_pending_kpi"
            onClick={() => {
              setCrossZonePendingMode(false);
              setStatusFilter("pending");
            }}
          >
            <div className="label-xs">PENDING LOCATION</div>
            <div className="dash-kpi-num" style={{ color: "#b45309" }}>
              {zonePendingCount}
            </div>
          </div>
          <div className="dash-kpi-card">
            <div className="label-xs">ALL ZONES PENDING</div>
            <div className="dash-kpi-num" style={{ color: "#b45309" }}>
              {allPendingEntries.length}
            </div>
          </div>
        </div>

        {tricycleFareZones.length > 1 ? (
          <div className="stack-6">
            <div className="label-xs">SELECT ZONE</div>
            <div className="chip-scroll">
              {tricycleFareZones.map((zone) => (
                <button
                  key={zone.id}
                  type="button"
                  data-testid={`tfm_admin_zone_tab_${zone.id}`}
                  className={`filter-chip${!crossZonePendingMode && selectedZone?.id === zone.id ? " active" : ""}`}
                  onClick={() => {
                    setCrossZonePendingMode(false);
                    setSelectedZoneId(zone.id);
                    cancelEdit();
                    setConfirmDeleteId(null);
                    setPreviewRecordId(null);
                    setPreviewDraft(null);
                    setFormFeedback(null);
                  }}
                >
                  {zone.name} {zone.isActive ? "" : "(Inactive)"}
                </button>
              ))}
            </div>
            {selectedZone?.municipality ? (
              <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                {[selectedZone.municipality, selectedZone.province, selectedZone.country]
                  .filter(Boolean)
                  .join(", ")}{" "}
                · Independent Zone Database · {zoneAuditLogs.length} modification
                {zoneAuditLogs.length === 1 ? "" : "s"}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {isAuthorized && showMapPreview ? (
        <div
          ref={mapPreviewCardRef}
          className="moryon-card pad-14 stack-10"
          data-testid="tfm_admin_map_preview_card"
        >
          <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
            <div>
              <div className="title-md">
                Admin Map Preview ({selectedZone?.name || "ILAYA II ZONE"})
              </div>
              <div className="body-sm">
                {pickingOriginCoord
                  ? `Picking ORIGIN point for ${selectedZone?.name || "zone"} — tap directly on the map to set origin coordinates.`
                  : editingId
                    ? `Editing "${editDestination || "destination"}" — tap directly on the map or enter GPS coordinates below, then click Save Changes.`
                    : "Inspect saved markers or tap anywhere on the map to populate GPS coordinates for the Add Destination form."}
              </div>
            </div>
            {previewDraft ? (
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 32, padding: "0 10px", fontSize: "0.75rem" }}
                onClick={() => setPreviewDraft(null)}
              >
                Clear Draft Pin
              </button>
            ) : null}
          </div>
          <TricycleZoneFareMap
            zoneId={zoneId}
            zoneName={selectedZone?.name || "ILAYA II ZONE"}
            zoneOrigin={selectedZone?.origin ?? null}
            zoneCapacityNotice={selectedZone?.passengerCapacityNotice ?? null}
            records={zoneRecords}
            selectedRecordId={previewRecordId}
            onSelectRecord={(id) => {
              setPreviewDraft(null);
              setPreviewRecordId(id);
            }}
            defaultStyle={prefs.mapStyle}
            previewDraft={previewDraft}
            focusNonce={previewFocusNonce}
            compactHeight={320}
            isAdminMode={true}
            onPickCoordinate={handleMapPickCoordinate}
          />
        </div>
      ) : null}

      {isAuthorized && selectedZone ? (
        <div className="moryon-card pad-14 stack-10" data-testid="tfm_admin_zone_settings_card">
          <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
            <div>
              <div className="title-md">
                Zone Status, Origin &amp; Official Notices ({selectedZone.name})
              </div>
              <div className="body-sm">
                Publish/unpublish this zone or update its origin coordinates, Special Night Trip Fare notice, and Passenger Capacity notice without affecting other zones.
              </div>
            </div>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 32, padding: "0 12px", fontSize: "0.75rem" }}
              data-testid="tfm_admin_zone_settings_toggle"
              onClick={() => setZoneSettingsOpen((v) => !v)}
            >
              {zoneSettingsOpen ? "Hide Settings" : "Configure Zone"}
            </button>
          </div>

          {zoneSettingsOpen ? (
            <form className="stack-10" onSubmit={handleSaveZoneSettings}>
              <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
                <label className="row" style={{ gap: 6, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={zoneIsActive}
                    onChange={(e) => setZoneIsActive(e.target.checked)}
                    data-testid="tfm_zone_active_checkbox"
                  />
                  <span className="body-sm">
                    <strong>Published (Active)</strong> on public commuter portal &amp; map
                  </span>
                </label>
                <label className="row" style={{ gap: 6, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={zoneHasOrigin}
                    onChange={(e) => setZoneHasOrigin(e.target.checked)}
                    data-testid="tfm_zone_origin_checkbox"
                  />
                  <span className="body-sm">Origin-based zone structure</span>
                </label>
                <label className="row" style={{ gap: 6, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={zoneHasNightNotice}
                    onChange={(e) => setZoneHasNightNotice(e.target.checked)}
                    data-testid="tfm_zone_night_checkbox"
                  />
                  <span className="body-sm">Special Night Trip Fare notice</span>
                </label>
              </div>

              {zoneHasOrigin ? (
                <div
                  className="stack-8"
                  style={{
                    borderRadius: 10,
                    padding: "10px 12px",
                    background: "var(--surface-2)",
                    border: "1px solid var(--line)"
                  }}
                >
                  <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                    <span className="label-xs" style={{ color: "#1d4ed8", fontWeight: 800 }}>
                      ★ ORIGIN POINT INFORMATION
                    </span>
                    <button
                      type="button"
                      className="outline-btn"
                      style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
                      data-testid="tfm_pick_origin_map_btn"
                      onClick={() => {
                        setShowMapPreview(true);
                        setPickingOriginCoord((v) => !v);
                        mapPreviewCardRef.current?.scrollIntoView({
                          behavior: "smooth",
                          block: "start"
                        });
                      }}
                    >
                      {pickingOriginCoord ? "Cancel Origin Pick" : "📍 Pick Origin on Map"}
                    </button>
                  </div>
                  <div className="nv-admin-form-grid">
                    <label className="stack-6">
                      <span className="label-xs">ORIGIN NAME *</span>
                      <input
                        className="field-input"
                        type="text"
                        placeholder="e.g., CAWIT CROSSING"
                        value={zoneOriginName}
                        onChange={(e) => setZoneOriginName(e.target.value)}
                        data-testid="tfm_zone_origin_name_input"
                      />
                    </label>
                    <label className="stack-6">
                      <span className="label-xs">ORIGIN LATITUDE *</span>
                      <input
                        className="field-input"
                        type="number"
                        step="0.000001"
                        value={zoneOriginLat}
                        onChange={(e) => setZoneOriginLat(e.target.value)}
                        data-testid="tfm_zone_origin_lat_input"
                      />
                    </label>
                    <label className="stack-6">
                      <span className="label-xs">ORIGIN LONGITUDE *</span>
                      <input
                        className="field-input"
                        type="number"
                        step="0.000001"
                        value={zoneOriginLng}
                        onChange={(e) => setZoneOriginLng(e.target.value)}
                        data-testid="tfm_zone_origin_lng_input"
                      />
                    </label>
                    <label className="stack-6">
                      <span className="label-xs">ORIGIN SOURCE</span>
                      <input
                        className="field-input"
                        type="text"
                        placeholder="e.g., OpenStreetMap · node/7168626204"
                        value={zoneOriginSource}
                        onChange={(e) => setZoneOriginSource(e.target.value)}
                      />
                    </label>
                  </div>
                </div>
              ) : null}

              {zoneHasNightNotice ? (
                <div
                  className="stack-8"
                  style={{
                    borderRadius: 10,
                    padding: "10px 12px",
                    background: "var(--surface-2)",
                    border: "1px solid var(--line)"
                  }}
                >
                  <span className="label-xs" style={{ color: "#1e40af", fontWeight: 800 }}>
                    🌙 SPECIAL NIGHT TRIP FARE NOTICE (SEPARATE FROM REGULAR MATRIX)
                  </span>
                  <div className="nv-admin-form-grid">
                    <label className="stack-6">
                      <span className="label-xs">NOTICE TITLE</span>
                      <input
                        className="field-input"
                        type="text"
                        value={nightTitle}
                        onChange={(e) => setNightTitle(e.target.value)}
                      />
                    </label>
                    <label className="stack-6">
                      <span className="label-xs">OPERATING PERIOD *</span>
                      <input
                        className="field-input"
                        type="text"
                        placeholder="e.g., 9:00 PM – 4:00 AM"
                        value={nightPeriod}
                        onChange={(e) => setNightPeriod(e.target.value)}
                        data-testid="tfm_zone_night_period_input"
                      />
                    </label>
                    <label className="stack-6">
                      <span className="label-xs">BASE DISTANCE (KM) *</span>
                      <input
                        className="field-input"
                        type="number"
                        step="0.5"
                        min="0.5"
                        value={nightBaseKm}
                        onChange={(e) => setNightBaseKm(e.target.value)}
                      />
                    </label>
                    <label className="stack-6">
                      <span className="label-xs">BASE DISTANCE LABEL</span>
                      <input
                        className="field-input"
                        type="text"
                        value={nightBaseLabel}
                        onChange={(e) => setNightBaseLabel(e.target.value)}
                      />
                    </label>
                    <label className="stack-6">
                      <span className="label-xs">BASE FARE (₱) *</span>
                      <input
                        className="field-input"
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={nightBaseFare}
                        onChange={(e) => setNightBaseFare(e.target.value)}
                        data-testid="tfm_zone_night_base_fare_input"
                      />
                    </label>
                    <label className="stack-6">
                      <span className="label-xs">ADDITIONAL PER KM (₱) *</span>
                      <input
                        className="field-input"
                        type="number"
                        step="0.01"
                        min="0"
                        value={nightAddFare}
                        onChange={(e) => setNightAddFare(e.target.value)}
                        data-testid="tfm_zone_night_add_fare_input"
                      />
                    </label>
                    <label className="stack-6">
                      <span className="label-xs">ADDITIONAL DISTANCE LABEL</span>
                      <input
                        className="field-input"
                        type="text"
                        value={nightAddLabel}
                        onChange={(e) => setNightAddLabel(e.target.value)}
                      />
                    </label>
                    <label className="stack-6">
                      <span className="label-xs">EXPLANATORY NOTE</span>
                      <input
                        className="field-input"
                        type="text"
                        value={nightNote}
                        onChange={(e) => setNightNote(e.target.value)}
                      />
                    </label>
                  </div>
                </div>
              ) : null}

              <label className="stack-6">
                <span className="label-xs">PASSENGER CAPACITY NOTICE (OPTIONAL)</span>
                <input
                  className="field-input"
                  type="text"
                  placeholder="e.g., MAXIMUM CAPACITY OF FIVE (5) PASSENGERS."
                  value={zoneCapacityNotice}
                  onChange={(e) => setZoneCapacityNotice(e.target.value)}
                  data-testid="tfm_zone_capacity_input"
                />
              </label>

              {zoneSettingsFeedback ? (
                <div
                  className="body-sm"
                  style={{
                    color: zoneSettingsFeedback.kind === "err" ? "#b91c1c" : "var(--leaf)",
                    fontWeight: 600
                  }}
                >
                  {zoneSettingsFeedback.text}
                </div>
              ) : null}

              <div className="row" style={{ gap: 8 }}>
                <button
                  type="submit"
                  className="crimson-btn"
                  style={{ width: "auto", minHeight: 38, padding: "0 16px" }}
                  data-testid="tfm_save_zone_settings_btn"
                >
                  Save {selectedZone.name} Settings
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}

      {isAuthorized ? (
        <form
          className="moryon-card pad-14 stack-10"
          onSubmit={handleAddSubmit}
          data-testid="tfm_admin_add_form"
        >
          <div>
            <div className="title-md">Add Destination ({selectedZone?.name || "ILAYA II ZONE"})</div>
            <div className="body-sm">
              Enter the official destination name, Regular Fare, {discountLabel}, and optional verified GPS coordinates.
            </div>
          </div>

          <div className="nv-admin-form-grid">
            <label className="stack-6">
              <span className="label-xs">DESTINATION *</span>
              <input
                className="field-input"
                type="text"
                required
                placeholder={
                  zoneId === SEASIDE_ZONE_ID
                    ? "e.g., CAPITOL"
                    : zoneId === ILAYA_I_ZONE_ID
                      ? "e.g., PAWA"
                      : zoneId === RIVERSIDE_ZONE_ID
                        ? "e.g., LUPAC (BRIDGE)"
                        : zoneId === POBLACION_ZONE_ID
                          ? "e.g., Maygayo"
                          : zoneId === SPECIAL_ZONE_I_ID
                            ? "e.g., Cawit Crossing to Sitio Kansurok"
                            : zoneId === SPECIAL_ZONE_II_ID
                              ? "e.g., BAYAN - MANSIWAT"
                              : "e.g., CROSSING"
                }
                value={newDestination}
                onChange={(e) => setNewDestination(e.target.value)}
                data-testid="tfm_add_destination_input"
              />
            </label>

            <label className="stack-6">
              <span className="label-xs">REGULAR FARE (₱) *</span>
              <input
                className="field-input"
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder={
                  zoneId === SEASIDE_ZONE_ID
                    ? "e.g., 25.00"
                    : zoneId === ILAYA_I_ZONE_ID
                      ? "e.g., 37.00"
                      : zoneId === RIVERSIDE_ZONE_ID
                        ? "e.g., 25.00"
                        : zoneId === POBLACION_ZONE_ID
                          ? "e.g., 23.00"
                          : zoneId === SPECIAL_ZONE_I_ID
                            ? "e.g., 49.00"
                            : zoneId === SPECIAL_ZONE_II_ID
                              ? "e.g., 33.00"
                              : "e.g., 78.00"
                }
                value={newRegularFare}
                onChange={(e) => setNewRegularFare(e.target.value)}
                data-testid="tfm_add_regular_input"
              />
            </label>

            <label className="stack-6">
              <span className="label-xs">{discountLabel.toUpperCase()} (₱) *</span>
              <input
                className="field-input"
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder={
                  zoneId === SEASIDE_ZONE_ID
                    ? "e.g., 20.00"
                    : zoneId === ILAYA_I_ZONE_ID
                      ? "e.g., 29.60"
                      : zoneId === RIVERSIDE_ZONE_ID
                        ? "e.g., 20.00"
                        : zoneId === POBLACION_ZONE_ID
                          ? "e.g., 18.40"
                          : zoneId === SPECIAL_ZONE_I_ID
                            ? "e.g., 39.20"
                            : zoneId === SPECIAL_ZONE_II_ID
                              ? "e.g., 26.40"
                              : "e.g., 62.40"
                }
                value={newDiscountedFare}
                onChange={(e) => setNewDiscountedFare(e.target.value)}
                data-testid="tfm_add_discounted_input"
              />
            </label>

            <label className="stack-6">
              <span className="label-xs">VERIFIED LATITUDE (OPTIONAL)</span>
              <input
                className="field-input"
                type="number"
                step="0.000001"
                placeholder={
                  zoneId === SEASIDE_ZONE_ID
                    ? "e.g., 13.4459"
                    : zoneId === ILAYA_I_ZONE_ID
                      ? "e.g., 13.4519"
                      : zoneId === RIVERSIDE_ZONE_ID
                        ? "e.g., 13.4573"
                        : zoneId === POBLACION_ZONE_ID
                          ? "e.g., 13.4470"
                          : zoneId === SPECIAL_ZONE_I_ID
                            ? "e.g., 13.3817"
                            : zoneId === SPECIAL_ZONE_II_ID
                              ? "e.g., 13.4296"
                              : "e.g., 13.4192"
                }
                value={newLatitude}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewLatitude(val);
                  if (val.trim() && newLongitude.trim()) setNewLocationVerified(true);
                }}
                data-testid="tfm_add_lat_input"
              />
            </label>

            <label className="stack-6">
              <span className="label-xs">VERIFIED LONGITUDE (OPTIONAL)</span>
              <input
                className="field-input"
                type="number"
                step="0.000001"
                placeholder={
                  zoneId === SEASIDE_ZONE_ID
                    ? "e.g., 121.8300"
                    : zoneId === ILAYA_I_ZONE_ID
                      ? "e.g., 121.8786"
                      : zoneId === RIVERSIDE_ZONE_ID
                        ? "e.g., 121.8261"
                        : zoneId === POBLACION_ZONE_ID
                          ? "e.g., 121.8373"
                          : zoneId === SPECIAL_ZONE_I_ID
                            ? "e.g., 121.8601"
                            : zoneId === SPECIAL_ZONE_II_ID
                              ? "e.g., 121.8466"
                              : "e.g., 121.8545"
                }
                value={newLongitude}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewLongitude(val);
                  if (newLatitude.trim() && val.trim()) setNewLocationVerified(true);
                }}
                data-testid="tfm_add_lng_input"
              />
            </label>

            <label className="stack-6">
              <span className="label-xs">COORDINATE SOURCE (OPTIONAL)</span>
              <input
                className="field-input"
                type="text"
                placeholder="e.g., Field GPS Survey · Boac"
                value={newCoordSource}
                onChange={(e) => setNewCoordSource(e.target.value)}
                data-testid="tfm_add_source_input"
              />
            </label>

            <label className="stack-6" style={{ gridColumn: "1 / -1" }}>
              <span className="label-xs">SEARCH ALIASES (OPTIONAL, COMMA-SEPARATED)</span>
              <input
                className="field-input"
                type="text"
                placeholder="e.g., Mercado, Murallon, Isok I, Isok II, Tampus"
                value={newAliases}
                onChange={(e) => setNewAliases(e.target.value)}
                data-testid="tfm_add_aliases_input"
              />
            </label>
          </div>

          <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
            <label className="row" style={{ gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={newLocationVerified}
                onChange={(e) => setNewLocationVerified(e.target.checked)}
                data-testid="tfm_add_verified_checkbox"
              />
              <span className="body-sm">Location Verified</span>
            </label>
            <label className="row" style={{ gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={newMapVisibility}
                onChange={(e) => setNewMapVisibility(e.target.checked)}
                data-testid="tfm_add_visibility_checkbox"
              />
              <span className="body-sm">Show Marker on Interactive Map</span>
            </label>
          </div>

          {formFeedback ? (
            <div
              className="body-sm"
              style={{
                padding: "8px 10px",
                borderRadius: 10,
                background:
                  formFeedback.kind === "ok"
                    ? "rgba(22, 163, 74, 0.12)"
                    : "rgba(220, 38, 38, 0.12)",
                border: `1px solid ${
                  formFeedback.kind === "ok"
                    ? "rgba(22, 163, 74, 0.35)"
                    : "rgba(220, 38, 38, 0.35)"
                }`
              }}
            >
              {formFeedback.text}
            </div>
          ) : null}

          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button
              type="submit"
              className="crimson-btn"
              style={{ width: "auto", minHeight: 40, padding: "0 18px" }}
              data-testid="tfm_add_submit_btn"
            >
              + Add Destination Fare
            </button>
            <button
              type="button"
              className="outline-btn"
              style={{ width: "auto", minHeight: 40, padding: "0 14px" }}
              data-testid="tfm_add_toggle_osm_lookup_btn"
              onClick={() => {
                setShowAddOsmLookup((v) => !v);
                if (!osmQuery.trim() && newDestination.trim()) {
                  setOsmQuery(buildSuggestedLookupQuery(newDestination));
                }
              }}
            >
              {showAddOsmLookup ? "Hide Building Lookup" : "🔍 Find Building / Landmark"}
            </button>
            {(newLatitude.trim() || newLongitude.trim()) ? (
              <button
                type="button"
                className="outline-btn"
                style={{ width: "auto", minHeight: 40, padding: "0 14px" }}
                data-testid="tfm_add_preview_btn"
                onClick={() =>
                  handlePreviewCoordinates({
                    destination: newDestination,
                    regularRaw: newRegularFare,
                    discountedRaw: newDiscountedFare,
                    latRaw: newLatitude,
                    lngRaw: newLongitude,
                    locationVerified: newLocationVerified,
                    mapVisibility: newMapVisibility,
                    coordSource: newCoordSource,
                    setError: (msg) =>
                      setFormFeedback(msg ? { kind: "err", text: msg } : null)
                  })
                }
              >
                🗺️ Preview Coordinates
              </button>
            ) : null}
          </div>

          {showAddOsmLookup ? (
            <div
              className="tfm-osm-lookup-box stack-8"
              data-testid="tfm_add_osm_lookup_box"
            >
              <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                <span className="label-xs" style={{ color: "var(--primary)" }}>
                  REAL MAPS / OSM BUILDING & LANDMARK FINDER
                </span>
                <button
                  type="button"
                  className="outline-btn"
                  style={{ width: "auto", minHeight: 28, padding: "0 10px", fontSize: "0.72rem" }}
                  onClick={() => setShowMapPreview(true)}
                >
                  Open Map to Tap Building
                </button>
              </div>
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <input
                  className="field-input grow"
                  type="text"
                  placeholder="Search Capitol, LTO, MARELCO, church, barangay…"
                  value={osmQuery}
                  onChange={(e) => setOsmQuery(e.target.value)}
                />
                <button
                  type="button"
                  className="outline-btn"
                  style={{ width: "auto", minHeight: 38, padding: "0 12px" }}
                  disabled={osmSearchLoading}
                  onClick={() => handleSearchRealMapsOnline()}
                >
                  {osmSearchLoading ? "Searching…" : "🌐 Search Live OSM"}
                </button>
              </div>
              {osmSearchStatus ? <div className="label-xs">{osmSearchStatus}</div> : null}
              {combinedRealMapMatches.length > 0 ? (
                <div className="stack-6">
                  {combinedRealMapMatches.map((m) => (
                    <div key={m.id} className="tfm-osm-match-row">
                      <div className="grow stack-2">
                        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                          <span>{m.icon}</span>
                          <strong style={{ fontSize: "0.82rem" }}>{m.title}</strong>
                          <span className="tfm-coord-pill is-verified">{m.sourceBadge}</span>
                        </div>
                        <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                          {m.subtitle} · {m.lat.toFixed(6)}, {m.lng.toFixed(6)}
                        </div>
                      </div>
                      <div className="row" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="outline-btn"
                          style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
                          onClick={() => applyRealMapMatch(m, "add", true)}
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          className="crimson-btn"
                          style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
                          onClick={() => applyRealMapMatch(m, "add", false)}
                        >
                          Use Location
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </form>
      ) : null}

      <div className="moryon-card pad-14 stack-10">
        <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
          <div>
            <div className="title-md">
              {crossZonePendingMode
                ? `All Zones · Pending Location Verification (${filteredRecords.length})`
                : `Fare & Coordinate Records (${filteredRecords.length})`}
            </div>
            <div className="body-sm">
              {crossZonePendingMode
                ? "All destinations across active zones awaiting verified GPS coordinates."
                : `${selectedZone?.name || "ILAYA II ZONE"} · Regular, ${discountLabel}, & Map Coordinates`}
            </div>
          </div>
        </div>

        <input
          className="field-input"
          type="search"
          placeholder={
            crossZonePendingMode ? "Filter all pending destinations…" : "Filter destinations…"
          }
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          data-testid="tfm_admin_search_input"
        />

        <div className="chip-scroll" data-testid="tfm_admin_status_filter_bar">
          <button
            type="button"
            data-testid="tfm_admin_filter_all"
            className={`filter-chip${!crossZonePendingMode && statusFilter === "all" ? " active" : ""}`}
            onClick={() => {
              setCrossZonePendingMode(false);
              setStatusFilter("all");
            }}
          >
            All in Zone ({zoneRecords.length})
          </button>
          <button
            type="button"
            data-testid="tfm_admin_filter_pending"
            className={`filter-chip${!crossZonePendingMode && statusFilter === "pending" ? " active" : ""}`}
            onClick={() => {
              setCrossZonePendingMode(false);
              setStatusFilter("pending");
            }}
          >
            ⏳ Pending in Zone ({zonePendingCount})
          </button>
          <button
            type="button"
            data-testid="tfm_admin_filter_verified"
            className={`filter-chip${!crossZonePendingMode && statusFilter === "verified" ? " active" : ""}`}
            onClick={() => {
              setCrossZonePendingMode(false);
              setStatusFilter("verified");
            }}
          >
            📍 Map Active ({plottableCount})
          </button>
          {zoneHiddenCount > 0 ? (
            <button
              type="button"
              data-testid="tfm_admin_filter_hidden"
              className={`filter-chip${!crossZonePendingMode && statusFilter === "hidden" ? " active" : ""}`}
              onClick={() => {
                setCrossZonePendingMode(false);
                setStatusFilter("hidden");
              }}
            >
              Marker Hidden ({zoneHiddenCount})
            </button>
          ) : null}
          <button
            type="button"
            data-testid="tfm_admin_all_pending_btn"
            className={`filter-chip secondary${crossZonePendingMode ? " active" : ""}`}
            onClick={() => setCrossZonePendingMode((v) => !v)}
          >
            🌐 All Zones Pending ({allPendingEntries.length})
          </button>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="body-sm" style={{ padding: "8px 0" }}>
            {crossZonePendingMode
              ? "All destinations across active zones are verified."
              : "No fare records match the current filter or search."}
          </div>
        ) : (
          <div className="stack-8">
            {filteredRecords.map((rec) => {
              const isEditing = editingId === rec.id;
              const isConfirmDelete = confirmDeleteId === rec.id;
              const plottable = isRecordPlottableOnMap(rec);
              const hasCoords = hasRecordCoordinates(rec);
              const isPending = isRecordLocationPending(rec);
              const recZone = zoneById.get(rec.zoneId);

              return (
                <div
                  key={rec.id}
                  className="moryon-card pad-14 stack-8"
                  style={{ background: "var(--surface-2)" }}
                  data-testid={`tfm_admin_row_${rec.id}`}
                >
                  {isEditing && isAuthorized ? (
                    <div className="stack-8">
                      <div className="nv-admin-form-grid">
                        <label className="stack-6">
                          <span className="label-xs">DESTINATION *</span>
                          <input
                            className="field-input"
                            type="text"
                            value={editDestination}
                            onChange={(e) => setEditDestination(e.target.value)}
                            data-testid="tfm_edit_destination_input"
                          />
                        </label>
                        <label className="stack-6">
                          <span className="label-xs">REGULAR FARE (₱) *</span>
                          <input
                            className="field-input"
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={editRegularFare}
                            onChange={(e) => setEditRegularFare(e.target.value)}
                            data-testid="tfm_edit_regular_input"
                          />
                        </label>
                        <label className="stack-6">
                          <span className="label-xs">{discountLabel.toUpperCase()} (₱) *</span>
                          <input
                            className="field-input"
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={editDiscountedFare}
                            onChange={(e) => setEditDiscountedFare(e.target.value)}
                            data-testid="tfm_edit_discounted_input"
                          />
                        </label>
                        <label className="stack-6">
                          <span className="label-xs">LATITUDE</span>
                          <input
                            className="field-input"
                            type="number"
                            step="0.000001"
                            placeholder="e.g., 13.4192"
                            value={editLatitude}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditLatitude(val);
                              if (!val.trim() || !editLongitude.trim()) {
                                if (!val.trim() && !editLongitude.trim()) {
                                  setEditLocationVerified(false);
                                }
                              } else {
                                setEditLocationVerified(true);
                              }
                            }}
                            data-testid="tfm_edit_lat_input"
                          />
                        </label>
                        <label className="stack-6">
                          <span className="label-xs">LONGITUDE</span>
                          <input
                            className="field-input"
                            type="number"
                            step="0.000001"
                            placeholder="e.g., 121.8545"
                            value={editLongitude}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditLongitude(val);
                              if (!editLatitude.trim() || !val.trim()) {
                                if (!editLatitude.trim() && !val.trim()) {
                                  setEditLocationVerified(false);
                                }
                              } else {
                                setEditLocationVerified(true);
                              }
                            }}
                            data-testid="tfm_edit_lng_input"
                          />
                        </label>
                        <label className="stack-6">
                          <span className="label-xs">COORDINATE SOURCE</span>
                          <input
                            className="field-input"
                            type="text"
                            placeholder="e.g., Verified GPS · Boac"
                            value={editCoordSource}
                            onChange={(e) => setEditCoordSource(e.target.value)}
                            data-testid="tfm_edit_source_input"
                          />
                        </label>
                        <label className="stack-6" style={{ gridColumn: "1 / -1" }}>
                          <span className="label-xs">SEARCH ALIASES (COMMA-SEPARATED)</span>
                          <input
                            className="field-input"
                            type="text"
                            placeholder="e.g., Mercado, Murallon, Isok I, Isok II, Tampus"
                            value={editAliases}
                            onChange={(e) => setEditAliases(e.target.value)}
                            data-testid="tfm_edit_aliases_input"
                          />
                        </label>
                      </div>

                      <div className="tfm-osm-lookup-box stack-8" data-testid="tfm_edit_osm_lookup_box">
                        <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                          <div>
                            <div className="label-xs" style={{ color: "var(--primary)" }}>
                              🔍 FIND REAL-MAP BUILDING / LANDMARK (OPENSTREETMAP)
                            </div>
                            <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                              Search Boac/Marinduque buildings, civic offices, churches & barangays, or tap any building on the map preview.
                            </div>
                          </div>
                          <button
                            type="button"
                            className="outline-btn"
                            style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
                            onClick={() => {
                              setShowMapPreview(true);
                              setPreviewFocusNonce((n) => n + 1);
                              mapPreviewCardRef.current?.scrollIntoView({
                                behavior: "smooth",
                                block: "nearest"
                              });
                            }}
                          >
                            🗺️ Open Map & Tap Building
                          </button>
                        </div>

                        {extractLookupKeywords(editDestination).length > 0 ? (
                          <div className="chip-scroll">
                            {extractLookupKeywords(editDestination).map((kw) => (
                              <button
                                key={kw}
                                type="button"
                                className={`filter-chip${osmQuery.toUpperCase() === kw ? " active" : ""}`}
                                onClick={() => {
                                  setOsmQuery(kw);
                                  handleSearchRealMapsOnline(kw);
                                }}
                              >
                                🔍 {kw}
                              </button>
                            ))}
                          </div>
                        ) : null}

                        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                          <input
                            className="field-input grow"
                            type="text"
                            placeholder="Search building or place (e.g. CAPITOL, LTO, MARELCO, LAYLAY CHURCH)…"
                            value={osmQuery}
                            onChange={(e) => setOsmQuery(e.target.value)}
                            data-testid="tfm_edit_osm_query_input"
                          />
                          <button
                            type="button"
                            className="outline-btn"
                            style={{ width: "auto", minHeight: 38, padding: "0 12px" }}
                            disabled={osmSearchLoading}
                            data-testid="tfm_edit_osm_search_btn"
                            onClick={() => handleSearchRealMapsOnline()}
                          >
                            {osmSearchLoading ? "Searching OSM…" : "🌐 Search Real Maps"}
                          </button>
                        </div>

                        {osmSearchStatus ? (
                          <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                            {osmSearchStatus}
                          </div>
                        ) : null}

                        {combinedRealMapMatches.length > 0 ? (
                          <div className="stack-6" data-testid="tfm_edit_osm_results">
                            {combinedRealMapMatches.map((m) => (
                              <div key={m.id} className="tfm-osm-match-row">
                                <div className="grow stack-2">
                                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                                    <span>{m.icon}</span>
                                    <strong style={{ fontSize: "0.82rem" }}>{m.title}</strong>
                                    <span className="tfm-coord-pill is-verified">{m.sourceBadge}</span>
                                  </div>
                                  <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                                    {m.subtitle} · {m.lat.toFixed(6)}, {m.lng.toFixed(6)}
                                  </div>
                                </div>
                                <div className="row" style={{ gap: 6 }}>
                                  <button
                                    type="button"
                                    className="outline-btn"
                                    style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
                                    onClick={() => {
                                      applyRealMapMatch(m, "edit", true);
                                      mapPreviewCardRef.current?.scrollIntoView({
                                        behavior: "smooth",
                                        block: "nearest"
                                      });
                                    }}
                                  >
                                    Preview
                                  </button>
                                  <button
                                    type="button"
                                    className="crimson-btn"
                                    style={{ width: "auto", minHeight: 30, padding: "0 10px", fontSize: "0.72rem" }}
                                    onClick={() => applyRealMapMatch(m, "edit", false)}
                                  >
                                    Use Coordinates
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                            Tap any keyword chip above or click "Search Real Maps" to locate verified OSM buildings & places.
                          </div>
                        )}
                      </div>

                      <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
                        <label className="row" style={{ gap: 6, cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={editLocationVerified}
                            onChange={(e) => setEditLocationVerified(e.target.checked)}
                            data-testid="tfm_edit_verified_checkbox"
                          />
                          <span className="body-sm">Location Verified</span>
                        </label>
                        <label className="row" style={{ gap: 6, cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={editMapVisibility}
                            onChange={(e) => setEditMapVisibility(e.target.checked)}
                            data-testid="tfm_edit_visibility_checkbox"
                          />
                          <span className="body-sm">Show Marker on Interactive Map</span>
                        </label>
                        {(editLatitude.trim() || editLongitude.trim()) ? (
                          <button
                            type="button"
                            className="outline-btn"
                            style={{ width: "auto", minHeight: 28, padding: "0 10px", fontSize: "0.72rem" }}
                            onClick={() => {
                              setEditLatitude("");
                              setEditLongitude("");
                              setEditLocationVerified(false);
                              setEditCoordSource("");
                            }}
                          >
                            Clear Coordinates (Pending Verification)
                          </button>
                        ) : null}
                      </div>

                      {editError ? (
                        <div className="body-sm" style={{ color: "var(--danger)" }}>
                          {editError}
                        </div>
                      ) : null}
                      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="crimson-btn"
                          style={{ width: "auto", minHeight: 36, padding: "0 14px" }}
                          data-testid="tfm_edit_save_btn"
                          onClick={() => saveEdit(rec.id)}
                        >
                          Save Changes
                        </button>
                        {(editLatitude.trim() && editLongitude.trim()) ? (
                          <button
                            type="button"
                            className="outline-btn"
                            style={{ width: "auto", minHeight: 36, padding: "0 12px" }}
                            data-testid="tfm_edit_preview_btn"
                            onClick={() =>
                              handlePreviewCoordinates({
                                destination: editDestination,
                                regularRaw: editRegularFare,
                                discountedRaw: editDiscountedFare,
                                latRaw: editLatitude,
                                lngRaw: editLongitude,
                                locationVerified: editLocationVerified,
                                mapVisibility: editMapVisibility,
                                coordSource: editCoordSource,
                                setError: setEditError
                              })
                            }
                          >
                            🗺️ Preview on Map
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="outline-btn"
                          style={{ width: "auto", minHeight: 36, padding: "0 14px" }}
                          onClick={cancelEdit}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="row-between" style={{ gap: 10, flexWrap: "wrap" }}>
                      <div className="grow stack-4">
                        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                          <span className="title-sm">{rec.destination}</span>
                          {crossZonePendingMode && recZone ? (
                            <span className="status-pill verified">{recZone.name}</span>
                          ) : null}
                          <span
                            className={`tfm-coord-pill ${
                              plottable
                                ? "is-verified"
                                : rec.locationVerified
                                  ? "is-hidden"
                                  : "is-pending"
                            }`}
                          >
                            {plottable
                              ? "📍 Map Active"
                              : rec.locationVerified
                                ? "Marker Disabled"
                                : `⏳ ${LOCATION_PENDING_LABEL}`}
                          </span>
                        </div>
                        <div className="body-sm">
                          Regular: <strong style={{ color: "var(--primary)" }}>{formatMatrixPeso(rec.regularFare)}</strong>
                          {" · "}
                          Discounted: <strong style={{ color: "var(--leaf)" }}>{formatMatrixPeso(rec.discountedFare)}</strong>
                        </div>
                        <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                          {formatRecordCoordLabel(rec)}
                          {rec.coordinateSource ? ` · ${rec.coordinateSource}` : ""}
                        </div>
                        {rec.sublocations?.length ? (
                          <div className="label-xs" style={{ color: "var(--leaf)" }}>
                            📍 Grouped Map Markers ({rec.sublocations.length}):{" "}
                            {rec.sublocations.map((s) => s.name).join(", ")}
                          </div>
                        ) : null}
                        {rec.aliases?.length ? (
                          <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                            Aliases: {rec.aliases.join(", ")}
                          </div>
                        ) : null}
                      </div>
                      {isAuthorized ? (
                        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                          {isPending ? (
                            <button
                              type="button"
                              className="crimson-btn"
                              style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.75rem" }}
                              data-testid={`tfm_verify_btn_${rec.id}`}
                              onClick={() => handleStartVerifyLocation(rec)}
                            >
                              📍 Verify Location
                            </button>
                          ) : null}
                          {hasCoords && rec.locationVerified ? (
                            <button
                              type="button"
                              className="outline-btn"
                              style={{ width: "auto", minHeight: 34, padding: "0 10px", fontSize: "0.75rem" }}
                              data-testid={`tfm_preview_btn_${rec.id}`}
                              onClick={() => handlePreviewSavedRecord(rec)}
                            >
                              Preview Map
                            </button>
                          ) : null}
                          {hasCoords && rec.locationVerified ? (
                            <button
                              type="button"
                              className="outline-btn"
                              style={{ width: "auto", minHeight: 34, padding: "0 10px", fontSize: "0.75rem" }}
                              data-testid={`tfm_toggle_vis_btn_${rec.id}`}
                              onClick={() => handleToggleMapVisibility(rec)}
                            >
                              {rec.mapVisibility ? "Disable Marker" : "Enable Marker"}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="outline-btn"
                            style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
                            data-testid={`tfm_edit_btn_${rec.id}`}
                            onClick={() => beginEdit(rec)}
                          >
                            Edit
                          </button>
                          {isConfirmDelete ? (
                            <>
                              <button
                                type="button"
                                className="outline-btn danger"
                                style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
                                data-testid={`tfm_confirm_delete_btn_${rec.id}`}
                                onClick={() => {
                                  deleteTricycleFareRecord(rec.id);
                                  setConfirmDeleteId(null);
                                }}
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                className="outline-btn"
                                style={{ width: "auto", minHeight: 34, padding: "0 10px", fontSize: "0.78rem" }}
                                onClick={() => setConfirmDeleteId(null)}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="outline-btn danger"
                              style={{ width: "auto", minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
                              data-testid={`tfm_delete_btn_${rec.id}`}
                              onClick={() => setConfirmDeleteId(rec.id)}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="moryon-card pad-14 stack-8" data-testid="tfm_admin_history_card">
        <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
          <div>
            <div className="title-md">Modification History ({zoneAuditLogs.length})</div>
            <div className="body-sm">
              All fare, coordinate, verification, and marker visibility changes are also recorded in the dashboard Audit Log.
            </div>
          </div>
        </div>
        {zoneAuditLogs.length === 0 ? (
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            No modifications recorded yet for {selectedZone?.name || "ILAYA II ZONE"}.
          </div>
        ) : (
          <div className="stack-6">
            {zoneAuditLogs.slice(0, 30).map((entry) => (
              <div
                key={entry.id}
                style={{
                  borderBottom: "1px solid var(--line)",
                  paddingBottom: 8
                }}
              >
                <div className="row-between" style={{ gap: 8 }}>
                  <span className="label-xs" style={{ color: "var(--primary)" }}>
                    {entry.action} · {entry.zoneName}
                  </span>
                  <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                    {formatAuditTime(entry.createdAtMs)}
                  </span>
                </div>
                <div className="body-sm" style={{ color: "var(--ink)" }}>
                  {entry.summary}
                </div>
                <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                  By {entry.actor}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
