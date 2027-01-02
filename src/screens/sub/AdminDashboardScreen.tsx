import React, { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useMoryon } from "../../context/MoryonContext";
import { useWeather } from "../../context/WeatherContext";
import type { AuditLogEntry } from "../../types/moryon";
import { validateAuthPassword, validatePasswordConfirmation } from "../../utils/emailAuthValidation";
import {
  deleteAdminContentItem,
  loadAdminData,
  saveAdminAuditEntry,
  saveAdminContentItem
} from "../../services/adminContentService";
import type {
  AdminAuditRecord,
  AdminContentItem,
  AdminContentVersion
} from "../../utils/adminContentStore";

function newId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function adminDataErrorMessage(err: unknown, fil: boolean): string {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code ?? "").toLowerCase()
      : "";
  const text = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  const offline =
    code.includes("unavailable") ||
    code.includes("deadline-exceeded") ||
    code.includes("admin/timeout") ||
    text.includes("offline") ||
    text.includes("timeout") ||
    (typeof navigator !== "undefined" && navigator.onLine === false);
  if (offline) {
    return fil
      ? "Walang koneksyon. Kailangan ng internet para mag-load at mag-save ng admin data."
      : "No connection. Admin data needs the internet to load and save.";
  }
  if (code.includes("permission-denied") || text.includes("permission") || text.includes("insufficient")) {
    return fil
      ? "Hindi awtorisado. Siguraduhing naka-deploy ang Firestore rules at admin ang account na ito."
      : "Not authorized. Make sure the Firestore rules are deployed and this account is an admin.";
  }
  return fil
    ? "Hindi ma-load o ma-save ang admin data. Subukan muli."
    : "Admin data could not be loaded or saved. Please try again.";
}

type Tab =
  | "overview"
  | "content"
  | "commuter"
  | "places"
  | "submissions"
  | "announcements"
  | "community"
  | "reports"
  | "settings"
  | "activity";

export const AdminDashboardScreen: React.FC = () => {
  const {
    isAdmin,
    user,
    hasPasswordProvider,
    setAccountPassword,
    isSigningIn,
    authError,
    clearAuthError
  } = useAuth();
  const moryon = useMoryon();
  const weather = useWeather();
  const fil = moryon.prefs.language === "fil";

  const [tab, setTab] = useState<Tab>("overview");
  const [content, setContent] = useState<AdminContentItem[]>([]);
  const [audit, setAudit] = useState<AdminAuditRecord[]>([]);
  const [dataState, setDataState] = useState<"loading" | "ready" | "error">("loading");
  const [dataError, setDataError] = useState<string | null>(null);
  const [reloadSeq, setReloadSeq] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [confirmAction, setConfirmAction] = useState<{
    label: string;
    onConfirm: () => void;
  } | null>(null);
  const [adminPassword, setAdminPassword] = useState("");
  const [adminPasswordConfirm, setAdminPasswordConfirm] = useState("");
  const [adminPasswordError, setAdminPasswordError] = useState<string | null>(null);
  const [adminPasswordSaved, setAdminPasswordSaved] = useState(false);

  const selected = useMemo(
    () => content.find((c) => c.id === selectedId) || null,
    [content, selectedId]
  );

  useEffect(() => {
    if (selected) {
      setDraftTitle(selected.title);
      setDraftBody(selected.body);
    } else {
      setDraftTitle("");
      setDraftBody("");
    }
  }, [selected]);

  // Drafts and audit history live in Firestore (adminContent / adminAuditLog)
  // so every admin device sees the same data. Legacy local copies migrate once.
  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    setDataState("loading");
    setDataError(null);
    void loadAdminData()
      .then(({ content: items, audit: entries }) => {
        if (!active) return;
        setContent(items);
        setAudit(entries);
        setDataState("ready");
      })
      .catch((err) => {
        if (!active) return;
        setDataError(adminDataErrorMessage(err, fil));
        setDataState("error");
      });
    return () => {
      active = false;
    };
  }, [isAdmin, reloadSeq, fil]);

  const appendAudit = (action: string, entityType: string, entityId: string, summary: string) => {
    const entry: AdminAuditRecord = {
      id: newId("audit"),
      action,
      entityType,
      entityId,
      summary,
      actor: user?.email || "admin",
      createdAtMs: Date.now()
    };
    setAudit((prev) => [entry, ...prev].slice(0, 200));
    void saveAdminAuditEntry(entry).catch(() => {
      moryon.showToast(
        fil ? "Hindi na-save ang activity log." : "Activity log was not saved."
      );
    });
  };

  const handleCreateDraft = async () => {
    if (dataState !== "ready") return;
    const now = Date.now();
    const item: AdminContentItem = {
      id: newId("content"),
      title: fil ? "Bagong draft" : "New draft",
      body: "",
      status: "draft",
      versions: [],
      createdAt: now,
      updatedAt: now
    };
    setSaveState("saving");
    try {
      await saveAdminContentItem(item);
      setContent((prev) => [item, ...prev]);
      appendAudit("create", "content", item.id, "Created new draft content item.");
      setSelectedId(item.id);
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  };

  const handleSaveDraft = async () => {
    if (!selected) return;
    setSaveState("saving");
    try {
      const version: AdminContentVersion = {
        title: draftTitle.trim() || selected.title,
        body: draftBody,
        savedAt: Date.now()
      };
      const updated: AdminContentItem = {
        ...selected,
        title: version.title,
        body: version.body,
        versions: [version, ...selected.versions].slice(0, 20),
        updatedAt: Date.now()
      };
      await saveAdminContentItem(updated);
      setContent((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      appendAudit("update", "content", updated.id, "Saved draft version.");
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  };

  const changeStatus = async (
    id: string,
    status: AdminContentItem["status"],
    action: string
  ) => {
    setConfirmAction(null);
    const target = content.find((c) => c.id === id);
    if (!target) return;
    const updated: AdminContentItem = { ...target, status, updatedAt: Date.now() };
    setSaveState("saving");
    try {
      await saveAdminContentItem(updated);
      setContent((prev) => prev.map((c) => (c.id === id ? updated : c)));
      appendAudit(action, "content", id, `${action} content item.`);
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  };

  const handlePublish = (id: string) => {
    void changeStatus(id, "published", "publish");
  };

  const handleUnpublish = (id: string) => {
    setConfirmAction({
      label: fil ? "I-unpublish ang content na ito?" : "Unpublish this content?",
      onConfirm: () => void changeStatus(id, "draft", "unpublish")
    });
  };

  const handleArchive = (id: string) => {
    setConfirmAction({
      label: fil ? "I-archive ang content na ito?" : "Archive this content?",
      onConfirm: () => void changeStatus(id, "archived", "archive")
    });
  };

  const handleRevert = (version: AdminContentVersion) => {
    if (!selected) return;
    setDraftTitle(version.title);
    setDraftBody(version.body);
  };

  const handleDeleteContent = (id: string) => {
    setConfirmAction({
      label: fil ? "Tanggalin ang content na ito?" : "Delete this content item?",
      onConfirm: () => {
        setConfirmAction(null);
        setSaveState("saving");
        void deleteAdminContentItem(id)
          .then(() => {
            setContent((prev) => prev.filter((c) => c.id !== id));
            if (selectedId === id) setSelectedId(null);
            appendAudit("delete", "content", id, "Deleted content item.");
            setSaveState("saved");
          })
          .catch(() => setSaveState("error"));
      }
    });
  };

  const handleSetAdminPassword = async () => {
    if (isSigningIn) return;
    setAdminPasswordSaved(false);
    setAdminPasswordError(null);
    clearAuthError();
    const passwordErr = validateAuthPassword(adminPassword);
    if (passwordErr) {
      setAdminPasswordError(
        passwordErr === "password_required"
          ? fil
            ? "Ilagay ang bagong password."
            : "Enter a new password."
          : passwordErr === "password_short"
            ? fil
              ? "Kailangan ng hindi bababa sa 8 character."
              : "Use at least 8 characters."
            : passwordErr === "password_long"
              ? fil
                ? "Masyadong mahaba ang password (max 128)."
                : "Password is too long (max 128 characters)."
              : fil
                ? "Gumamit ng kahit isang letra at isang numero."
                : "Include at least one letter and one number."
      );
      return;
    }
    const confirmErr = validatePasswordConfirmation(adminPassword, adminPasswordConfirm);
    if (confirmErr) {
      setAdminPasswordError(
        confirmErr === "confirm_required"
          ? fil
            ? "Ulitin ang password."
            : "Re-enter the password."
          : fil
            ? "Hindi tugma ang mga password."
            : "Passwords do not match."
      );
      return;
    }
    const ok = await setAccountPassword(adminPassword);
    if (ok) {
      setAdminPassword("");
      setAdminPasswordConfirm("");
      setAdminPasswordSaved(true);
      appendAudit(
        "security",
        "admin_account",
        user?.uid || "admin",
        "Updated admin email sign-in password."
      );
    }
  };

  const counts = useMemo(() => {
    const published = content.filter((c) => c.status === "published").length;
    const drafts = content.filter((c) => c.status === "draft").length;
    const pendingCorrections = moryon.placeCorrections.filter(
      (c) => c.status === "pending"
    ).length;
    const byMuni: Record<string, number> = {};
    for (const p of moryon.mergedPlaces) {
      const m = p.municipality || "Unknown";
      byMuni[m] = (byMuni[m] || 0) + 1;
    }
    return {
      contentTotal: content.length,
      published,
      drafts,
      routes: moryon.mergedRoutes.length,
      terminals: moryon.terminalsAndPorts.length,
      places: moryon.mergedPlaces.length,
      adminPlaces: moryon.adminPlaces.length,
      corrections: moryon.placeCorrections.length,
      pendingCorrections,
      announcements: weather.adminAnnouncements.length,
      byMuni
    };
  }, [content, moryon, weather]);

  if (!isAdmin) {
    return (
      <div className="moryon-card pad-14 stack-12">
        <div className="title-md">{fil ? "Walang access" : "Access denied"}</div>
        <div className="body-sm">
          {fil
            ? "Ang pahinang ito ay para sa administrator lamang."
            : "This page is for administrators only."}
        </div>
        <button
          type="button"
          className="outline-btn"
          onClick={() => moryon.openSubScreen(null)}
        >
          {fil ? "Bumalik" : "Go back"}
        </button>
      </div>
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: fil ? "Overview" : "Overview" },
    { id: "content", label: fil ? "Content" : "Content" },
    { id: "commuter", label: fil ? "Commuter" : "Commuter" },
    { id: "places", label: fil ? "Places" : "Places" },
    { id: "submissions", label: fil ? "Submissions" : "Submissions" },
    { id: "announcements", label: fil ? "Announcements" : "Announcements" },
    { id: "community", label: fil ? "Community" : "Community" },
    { id: "reports", label: fil ? "Reports" : "Reports" },
    { id: "settings", label: fil ? "Settings" : "Settings" },
    { id: "activity", label: fil ? "Activity" : "Activity" }
  ];

  return (
    <div className="stack-12" data-testid="admin_dashboard">
      <header className="tab-header stack-8">
        <h1>{fil ? "Admin Dashboard" : "Admin Dashboard"}</h1>
        <div className="body-sm">
          {fil
            ? "Pribadong panel para sa administrator."
            : "Private panel for the administrator."}
        </div>
      </header>

      <div className="chip-wrap" style={{ gap: 6 }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`filter-chip${tab === t.id ? " active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {saveState !== "idle" && (
        <div className="body-sm" style={{ color: saveState === "error" ? "var(--primary)" : "var(--leaf)" }}>
          {saveState === "saving"
            ? fil
              ? "Sine-save…"
              : "Saving…"
            : saveState === "saved"
              ? fil
                ? "Na-save."
                : "Saved."
              : fil
                ? "Hindi na-save."
                : "Save failed."}
        </div>
      )}

      {dataState === "loading" && (
        <div className="body-sm" data-testid="admin_data_loading" role="status">
          {fil ? "Nilo-load ang admin data mula sa Firestore…" : "Loading admin data from Firestore…"}
        </div>
      )}
      {dataState === "error" && (
        <div className="moryon-card pad-14 stack-8" data-testid="admin_data_error" role="alert">
          <div className="body-sm">{dataError}</div>
          <button
            type="button"
            className="outline-btn"
            data-testid="admin_data_retry"
            onClick={() => setReloadSeq((n) => n + 1)}
          >
            {fil ? "Subukan muli" : "Try again"}
          </button>
        </div>
      )}

      {confirmAction && (
        <div className="moryon-card pad-14 stack-8">
          <div className="body-sm">{confirmAction.label}</div>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="crimson-btn"
              onClick={confirmAction.onConfirm}
            >
              {fil ? "Oo" : "Confirm"}
            </button>
            <button
              type="button"
              className="outline-btn"
              onClick={() => setConfirmAction(null)}
            >
              {fil ? "Hindi" : "Cancel"}
            </button>
          </div>
        </div>
      )}

      {tab === "overview" && (
        <div className="moryon-card pad-14 stack-10">
          <div className="title-md">{fil ? "Overview" : "Overview"}</div>
          <div className="stack-6">
            <div className="row-between">
              <span>{fil ? "Gumagamit (users)" : "Users"}</span>
              <strong>{fil ? "Hindi available offline" : "Requires Firebase"}</strong>
            </div>
            <div className="row-between">
              <span>{fil ? "Published content" : "Published content"}</span>
              <strong>{counts.published}</strong>
            </div>
            <div className="row-between">
              <span>{fil ? "Drafts" : "Drafts"}</span>
              <strong>{counts.drafts}</strong>
            </div>
            <div className="row-between">
              <span>{fil ? "Pending submissions" : "Pending submissions"}</span>
              <strong>{counts.pendingCorrections}</strong>
            </div>
            <div className="row-between">
              <span>{fil ? "Routes" : "Routes"}</span>
              <strong>{counts.routes}</strong>
            </div>
            <div className="row-between">
              <span>{fil ? "Terminals" : "Terminals"}</span>
              <strong>{counts.terminals}</strong>
            </div>
            <div className="row-between">
              <span>{fil ? "Places" : "Places"}</span>
              <strong>{counts.places}</strong>
            </div>
            <div className="row-between">
              <span>{fil ? "Announcements" : "Announcements"}</span>
              <strong>{counts.announcements}</strong>
            </div>
          </div>
        </div>
      )}

      {tab === "content" && (
        <div className="stack-12">
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="crimson-btn"
              disabled={dataState !== "ready"}
              onClick={() => void handleCreateDraft()}
            >
              {fil ? "Bagong draft" : "New draft"}
            </button>
          </div>
          <div className="moryon-card pad-14 stack-8">
            <div className="title-md">{fil ? "Mga content" : "Content items"}</div>
            {dataState === "loading" ? (
              <div className="body-sm">{fil ? "Nilo-load…" : "Loading…"}</div>
            ) : dataState === "error" ? (
              <div className="body-sm">
                {fil ? "Hindi available habang may error." : "Unavailable until the load error is fixed."}
              </div>
            ) : content.length === 0 ? (
              <div className="body-sm">
                {fil ? "Walang content." : "No content items yet."}
              </div>
            ) : (
              <div className="stack-6">
                {content.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`more-row${selectedId === c.id ? " active" : ""}`}
                    onClick={() => setSelectedId(c.id)}
                  >
                    <div className="grow">
                      <div className="row" style={{ gap: 6 }}>
                        <span className="title-sm">{c.title || "(untitled)"}</span>
                        <span className="status-pill draft">{c.status.toUpperCase()}</span>
                      </div>
                      <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                        {new Date(c.updatedAt).toLocaleString()}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {selected && (
            <div className="moryon-card pad-14 stack-10">
              <div className="title-md">{fil ? "I-edit" : "Edit"}</div>
              <input
                className="field-input"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder={fil ? "Pamagat" : "Title"}
              />
              <textarea
                className="field-input"
                rows={6}
                value={draftBody}
                onChange={(e) => setDraftBody(e.target.value)}
                placeholder={fil ? "Nilalaman" : "Body"}
              />
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="crimson-btn" onClick={handleSaveDraft}>
                  {fil ? "I-save ang draft" : "Save draft"}
                </button>
                {selected.status !== "published" && (
                  <button
                    type="button"
                    className="outline-btn"
                    onClick={() => handlePublish(selected.id)}
                  >
                    {fil ? "I-publish" : "Publish"}
                  </button>
                )}
                {selected.status === "published" && (
                  <button
                    type="button"
                    className="outline-btn"
                    onClick={() => handleUnpublish(selected.id)}
                  >
                    {fil ? "I-unpublish" : "Unpublish"}
                  </button>
                )}
                {selected.status !== "archived" && (
                  <button
                    type="button"
                    className="outline-btn danger"
                    onClick={() => handleArchive(selected.id)}
                  >
                    {fil ? "I-archive" : "Archive"}
                  </button>
                )}
                <button
                  type="button"
                  className="outline-btn danger"
                  onClick={() => handleDeleteContent(selected.id)}
                >
                  {fil ? "Tanggalin" : "Delete"}
                </button>
              </div>

              {selected.versions.length > 0 && (
                <div className="stack-6">
                  <div className="label-xs">{fil ? "Mga bersyon" : "Versions"}</div>
                  {selected.versions.map((v, idx) => (
                    <div key={idx} className="row-between" style={{ gap: 8 }}>
                      <div className="body-sm" style={{ flex: 1 }}>
                        {v.title} · {new Date(v.savedAt).toLocaleString()}
                      </div>
                      <button
                        type="button"
                        className="outline-btn"
                        style={{ width: "auto", minHeight: 28, padding: "0 8px", fontSize: "0.72rem" }}
                        onClick={() => handleRevert(v)}
                      >
                        {fil ? "Ibalik" : "Revert"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "commuter" && (
        <div className="moryon-card pad-14 stack-10">
          <div className="title-md">{fil ? "Commuter Information" : "Commuter Information"}</div>
          <div className="row-between">
            <span>{fil ? "Mga ruta" : "Routes"}</span>
            <strong>{counts.routes}</strong>
          </div>
          <div className="row-between">
            <span>{fil ? "Mga terminal" : "Terminals"}</span>
            <strong>{counts.terminals}</strong>
          </div>
          <div className="row-between">
            <span>{fil ? "Mga zone ng pamasahe" : "Fare zones"}</span>
            <strong>{moryon.tricycleFareZones.length}</strong>
          </div>
          <div className="stack-8" style={{ marginTop: 8 }}>
            <button
              type="button"
              className="outline-btn"
              onClick={() => moryon.openSubScreen("tricycle_fare_matrix")}
            >
              {fil ? "Buksan ang fare matrix" : "Open fare matrix"}
            </button>
            <button
              type="button"
              className="outline-btn"
              onClick={() => moryon.openSubScreen("driver_portal")}
            >
              {fil ? "Buksan ang driver portal" : "Open driver portal"}
            </button>
            <button
              type="button"
              className="outline-btn"
              onClick={() => moryon.openSubScreen("weather_dashboard")}
            >
              {fil ? "Buksan ang weather dashboard" : "Open weather dashboard"}
            </button>
          </div>
          <div className="body-sm" style={{ color: "var(--ink-soft)", marginTop: 8 }}>
            {fil
              ? "Ang mga umiiral na admin panels (fare, weather, night map) ay nananatiling available sa kanilang sariling screen."
              : "Existing admin panels (fare, weather, night map) remain available in their own screens."}
          </div>
        </div>
      )}

      {tab === "places" && (
        <div className="moryon-card pad-14 stack-10">
          <div className="title-md">{fil ? "Places & Municipalities" : "Places & Municipalities"}</div>
          <div className="stack-6">
            {["Boac", "Mogpog", "Gasan", "Buenavista", "Torrijos", "Santa Cruz"].map((m) => (
              <div key={m} className="row-between">
                <span>{m}</span>
                <strong>{counts.byMuni[m] || 0}</strong>
              </div>
            ))}
          </div>
          <div className="row-between" style={{ marginTop: 8 }}>
            <span>{fil ? "Admin places" : "Admin places"}</span>
            <strong>{counts.adminPlaces}</strong>
          </div>
          {moryon.adminPlaces.length > 0 && (
            <div className="stack-6" style={{ marginTop: 8 }}>
              {moryon.adminPlaces.map((p) => (
                <div key={p.id} className="moryon-card pad-10 stack-6">
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className="title-sm">{p.name}</span>
                    <span className="status-pill draft">{p.verificationStatus.replace(/_/g, " ").toUpperCase()}</span>
                  </div>
                  <div className="body-sm">
                    {p.category} · {p.municipality} · {p.barangay}
                  </div>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="outline-btn"
                      style={{ width: "auto", minHeight: 28, padding: "0 8px", fontSize: "0.72rem" }}
                      onClick={() => {
                        const nextStatus = p.verificationStatus === "verified" ? "needs_review" : "verified";
                        moryon.verifyOsmPlace(p.id, nextStatus);
                        appendAudit("update", "place", p.id, `Marked ${p.name} as ${nextStatus}.`);
                      }}
                    >
                      {p.verificationStatus === "verified"
                        ? fil
                          ? "I-mark na i-review"
                          : "Mark needs review"
                        : fil
                          ? "I-verify"
                          : "Mark verified"}
                    </button>
                    <button
                      type="button"
                      className="outline-btn danger"
                      style={{ width: "auto", minHeight: 28, padding: "0 8px", fontSize: "0.72rem" }}
                      onClick={() => {
                        moryon.deleteAdminPlace(p.id);
                        appendAudit("delete", "place", p.id, `Deleted admin place ${p.name}.`);
                      }}
                    >
                      {fil ? "Tanggalin" : "Delete"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "submissions" && (
        <div className="moryon-card pad-14 stack-10">
          <div className="title-md">{fil ? "Submissions" : "Submissions"}</div>
          {moryon.placeCorrections.length === 0 ? (
            <div className="body-sm">
              {fil ? "Walang submissions." : "No submissions."}
            </div>
          ) : (
            <div className="stack-8">
              {moryon.placeCorrections.map((c) => (
                <div key={c.id} className="moryon-card pad-10 stack-6">
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className="title-sm">{c.placeName}</span>
                    <span className="status-pill draft">{c.status.toUpperCase()}</span>
                  </div>
                  <div className="body-sm">
                    {c.municipality} · {c.issueType}
                  </div>
                  <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
                    {c.notes}
                  </div>
                  {c.status === "pending" && (
                    <div className="row" style={{ gap: 8 }}>
                      <button
                        type="button"
                        className="outline-btn"
                        onClick={() => {
                          moryon.resolvePlaceCorrection(c.id, "approved");
                          appendAudit("approve", "submission", c.id, `Approved correction for ${c.placeName}.`);
                        }}
                      >
                        {fil ? "Approve" : "Approve"}
                      </button>
                      <button
                        type="button"
                        className="outline-btn danger"
                        onClick={() => {
                          moryon.resolvePlaceCorrection(c.id, "rejected");
                          appendAudit("reject", "submission", c.id, `Rejected correction for ${c.placeName}.`);
                        }}
                      >
                        {fil ? "Decline" : "Decline"}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "announcements" && (
        <div className="moryon-card pad-14 stack-10">
          <div className="title-md">{fil ? "Announcements" : "Announcements"}</div>
          <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
            {fil
              ? "Gamitin ang Weather dashboard para mag-draft at mag-publish ng announcements."
              : "Use the Weather dashboard to draft and publish announcements."}
          </div>
          <button
            type="button"
            className="outline-btn"
            onClick={() => moryon.openSubScreen("weather_dashboard")}
          >
            {fil ? "Buksan ang Weather dashboard" : "Open Weather dashboard"}
          </button>
          {weather.adminAnnouncements.length > 0 && (
            <div className="stack-6" style={{ marginTop: 8 }}>
              {weather.adminAnnouncements.map((a) => (
                <div key={a.id} className="row-between" style={{ gap: 8 }}>
                  <div className="body-sm" style={{ flex: 1 }}>
                    {a.title} · {a.municipality}
                  </div>
                  <button
                    type="button"
                    className="outline-btn danger"
                    style={{ width: "auto", minHeight: 28, padding: "0 8px", fontSize: "0.72rem" }}
                    onClick={() => {
                      weather.deleteAdminAnnouncement(a.id);
                      appendAudit("delete", "announcement", a.id, `Deleted announcement ${a.title}.`);
                    }}
                  >
                    {fil ? "Tanggalin" : "Delete"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "settings" && (
        <div className="stack-12">
          <div className="moryon-card pad-14 stack-10">
            <div className="title-md">{fil ? "App Settings" : "App Settings"}</div>
            <div className="row-between">
              <span>{fil ? "Pangalan ng app" : "App name"}</span>
              <strong>MoryonGo</strong>
            </div>
            <div className="row-between">
              <span>{fil ? "Bersyon" : "Version"}</span>
              <strong>2.9.0</strong>
            </div>
            <div className="body-sm" style={{ color: "var(--ink-soft)", marginTop: 8 }}>
              {fil
                ? "Pangkalahatang impormasyon ng app. Ang mga karagdagang setting ay pinamamahalaan sa Preferences."
                : "General app information. Other settings are managed in Preferences."}
            </div>
          </div>
          <div className="moryon-card pad-14 stack-10" data-testid="admin_password_section">
            <div className="title-md">{fil ? "Admin sign-in password" : "Admin sign-in password"}</div>
            <div className="body-sm">
              {hasPasswordProvider
                ? fil
                  ? "May email sign-in password na ang admin account na ito. Pwede kang mag-sign in gamit ang email at password, bukod sa Google Sign-In."
                  : "This admin account already has an email sign-in password. You can sign in with your email and password, in addition to Google Sign-In."
                : fil
                  ? "Mag-sign in muna gamit ang Google, pagkatapos mag-set ng password dito para makapag-sign in gamit ang email at password. Hindi naka-save sa app ang password."
                  : "Sign in with Google first, then set a password here so you can also sign in with email and password. The password is never stored in the app."}
            </div>
            <input
              className="field-input"
              type="password"
              autoComplete="new-password"
              data-testid="admin_new_password"
              placeholder={fil ? "Bagong password (8+ character, letra at numero)" : "New password (8+ characters, letter and number)"}
              value={adminPassword}
              onChange={(e) => {
                setAdminPassword(e.target.value);
                setAdminPasswordError(null);
                setAdminPasswordSaved(false);
                if (authError) clearAuthError();
              }}
            />
            <input
              className="field-input"
              type="password"
              autoComplete="new-password"
              data-testid="admin_confirm_password"
              placeholder={fil ? "Ulitin ang password" : "Confirm password"}
              value={adminPasswordConfirm}
              onChange={(e) => {
                setAdminPasswordConfirm(e.target.value);
                setAdminPasswordError(null);
                setAdminPasswordSaved(false);
              }}
            />
            {adminPasswordError && (
              <div className="gps-warning-box danger" role="alert" style={{ fontSize: "0.78rem" }}>
                {adminPasswordError}
              </div>
            )}
            {authError && !adminPasswordError && (
              <div className="gps-warning-box danger" role="alert" data-testid="admin_password_error">
                {authError}
              </div>
            )}
            {adminPasswordSaved && !authError && (
              <div className="body-sm" role="status" data-testid="admin_password_saved" style={{ color: "var(--leaf)" }}>
                {fil
                  ? "Naka-set na ang password. Pwede ka nang mag-sign in gamit ang email at password."
                  : "Password set. You can now sign in with your email and password."}
              </div>
            )}
            <button
              type="button"
              className="crimson-btn"
              data-testid="admin_set_password_btn"
              disabled={isSigningIn}
              onClick={() => void handleSetAdminPassword()}
            >
              {isSigningIn
                ? fil
                  ? "Sine-save…"
                  : "Saving…"
                : hasPasswordProvider
                  ? fil
                    ? "Palitan ang password"
                    : "Update password"
                  : fil
                    ? "I-set ang password"
                    : "Set password"}
            </button>
          </div>
        </div>
      )}

      {tab === "community" && (
        <div className="moryon-card pad-14 stack-10">
          <div className="title-md">{fil ? "Community Posts" : "Community Posts"}</div>
          {moryon.posts.length === 0 ? (
            <div className="body-sm">{fil ? "Walang posts." : "No posts."}</div>
          ) : (
            <div className="stack-8">
              {moryon.posts.map((p) => (
                <div key={p.id} className="moryon-card pad-10 stack-6">
                  <div className="row-between">
                    <span className="title-sm">{p.title}</span>
                    <button
                      type="button"
                      className="outline-btn danger"
                      style={{ width: "auto", minHeight: 28, padding: "0 8px", fontSize: "0.72rem" }}
                      onClick={() => {
                        moryon.deleteCommunityPost(p.id);
                        appendAudit("delete", "community", p.id, `Deleted community post ${p.title}.`);
                      }}
                    >
                      {fil ? "Tanggalin" : "Delete"}
                    </button>
                  </div>
                  <div className="body-sm" style={{ color: "var(--ink-soft)" }}>
                    {p.kind} · {p.authorName} · {p.createdAt ? new Date(p.createdAt).toLocaleString() : ""}
                  </div>
                  <div className="body-sm">{p.body}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "reports" && (
        <div className="stack-12">
          <div className="moryon-card pad-14 stack-10">
            <div className="title-md">{fil ? "Fare Reports" : "Fare Reports"}</div>
            {moryon.fareReports.length === 0 ? (
              <div className="body-sm">{fil ? "Walang fare reports." : "No fare reports."}</div>
            ) : (
              <div className="stack-8">
                {moryon.fareReports.map((r) => (
                  <div key={r.id} className="row-between" style={{ gap: 8 }}>
                    <div className="body-sm" style={{ flex: 1 }}>
                      {r.routeName || r.id} · {r.vehicleType}
                    </div>
                    <button
                      type="button"
                      className="outline-btn danger"
                      style={{ width: "auto", minHeight: 28, padding: "0 8px", fontSize: "0.72rem" }}
                      onClick={() => {
                        moryon.deleteFareReport(r.id);
                        appendAudit("delete", "fare_report", r.id, `Deleted fare report.`);
                      }}
                    >
                      {fil ? "Tanggalin" : "Delete"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="moryon-card pad-14 stack-10">
            <div className="title-md">{fil ? "Ride Reports" : "Ride Reports"}</div>
            {moryon.rideReports.length === 0 ? (
              <div className="body-sm">{fil ? "Walang ride reports." : "No ride reports."}</div>
            ) : (
              <div className="stack-8">
                {moryon.rideReports.map((r) => (
                  <div key={r.id} className="row-between" style={{ gap: 8 }}>
                    <div className="body-sm" style={{ flex: 1 }}>
                      {r.id}
                    </div>
                    <button
                      type="button"
                      className="outline-btn danger"
                      style={{ width: "auto", minHeight: 28, padding: "0 8px", fontSize: "0.72rem" }}
                      onClick={() => {
                        moryon.deleteRideReport(r.id);
                        appendAudit("delete", "ride_report", r.id, `Deleted ride report.`);
                      }}
                    >
                      {fil ? "Tanggalin" : "Delete"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="moryon-card pad-14 stack-10">
            <div className="title-md">{fil ? "Route Issues" : "Route Issues"}</div>
            {moryon.routeIssues.length === 0 ? (
              <div className="body-sm">{fil ? "Walang route issues." : "No route issues."}</div>
            ) : (
              <div className="stack-8">
                {moryon.routeIssues.map((r) => (
                  <div key={r.id} className="row-between" style={{ gap: 8 }}>
                    <div className="body-sm" style={{ flex: 1 }}>
                      {r.id}
                    </div>
                    <button
                      type="button"
                      className="outline-btn danger"
                      style={{ width: "auto", minHeight: 28, padding: "0 8px", fontSize: "0.72rem" }}
                      onClick={() => {
                        moryon.deleteRouteIssue(r.id);
                        appendAudit("delete", "route_issue", r.id, `Deleted route issue.`);
                      }}
                    >
                      {fil ? "Tanggalin" : "Delete"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "activity" && (
        <div className="moryon-card pad-14 stack-10">
          <div className="title-md">{fil ? "Activity History" : "Activity History"}</div>
          {dataState === "loading" ? (
            <div className="body-sm">{fil ? "Nilo-load…" : "Loading…"}</div>
          ) : [...audit, ...moryon.auditLogs.map((a: AuditLogEntry) => ({
            id: a.id,
            action: a.action,
            entityType: a.entityType,
            entityId: a.entityId,
            summary: a.summary,
            actor: a.actor,
            createdAtMs: a.createdAtMs
          }))].length === 0 ? (
            <div className="body-sm">{fil ? "Walang aktibidad." : "No activity yet."}</div>
          ) : (
            <div className="stack-6">
              {[...audit, ...moryon.auditLogs.map((a: AuditLogEntry) => ({
                id: a.id,
                action: a.action,
                entityType: a.entityType,
                entityId: a.entityId,
                summary: a.summary,
                actor: a.actor,
                createdAtMs: a.createdAtMs
              }))]
                .sort((a, b) => b.createdAtMs - a.createdAtMs)
                .slice(0, 50)
                .map((e) => (
                  <div key={e.id} className="body-sm" style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                    <div className="row-between">
                      <strong>{e.action}</strong>
                      <span className="label-xs" style={{ color: "var(--ink-soft)" }}>
                        {new Date(e.createdAtMs).toLocaleString()}
                      </span>
                    </div>
                    <div>{e.summary}</div>
                    <div className="label-xs" style={{ color: "var(--ink-soft)" }}>
                      {e.entityType}:{e.entityId} · {e.actor}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
