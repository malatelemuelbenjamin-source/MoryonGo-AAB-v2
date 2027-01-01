import React from "react";
import type { SavedPlace, UserPrefs } from "../../types/moryon";
import type { RideLogEntry } from "../../types/rideLog";
import {
  deriveMunicipalityFromName,
  formatRideDateTime,
  getPreferenceSummaryRows,
  getRideFareLabel,
  getRideHistoryPreview,
  getSavedPlacePreview,
  type DashboardStats
} from "../../utils/dashboardData";

const MODE_ICON: Record<string, string> = {
  jeepney: "🚐",
  tricycle: "🛺",
  ferry: "⛴️"
};

const MODE_LABEL: Record<string, string> = {
  jeepney: "Jeepney",
  tricycle: "Tricycle",
  ferry: "Ferry"
};

export const DashboardStatGrid: React.FC<{ stats: DashboardStats; fil: boolean }> = ({
  stats,
  fil
}) => {
  const items = [
    {
      key: "places",
      icon: "📍",
      value: stats.savedPlaces,
      label: fil ? "Saved places" : "Saved places"
    },
    {
      key: "rides",
      icon: "🧾",
      value: stats.recordedRides,
      label: fil ? "Recorded rides" : "Recorded rides"
    },
    {
      key: "favorites",
      icon: "⭐",
      value: stats.favoriteMunicipalities,
      label: fil ? "Favorite towns" : "Favorite towns"
    },
    {
      key: "recent",
      icon: "🕘",
      value: stats.recentDestinations,
      label: fil ? "Recent destinations" : "Recent destinations"
    }
  ];
  return (
    <div className="dash-stats" data-testid="dashboard_stats_grid" aria-label={fil ? "Buod ng account" : "Account overview"}>
      {items.map((item, index) => (
        <div
          key={item.key}
          className="dash-stat dash-anim"
          data-testid={`dashboard_stat_${item.key}`}
          style={{ animationDelay: `${40 + index * 35}ms` }}
        >
          <span className="dash-stat-icon" aria-hidden="true">
            {item.icon}
          </span>
          <span className="dash-stat-value">{item.value}</span>
          <span className="dash-stat-label">{item.label}</span>
        </div>
      ))}
    </div>
  );
};

export interface QuickAccessActions {
  onEditProfile: () => void;
  onOpenSavedPlaces: () => void;
  onOpenRideHistory: () => void;
  onOpenPreferences: () => void;
  onOpenAccountInfo: () => void;
  onOpenSyncStatus: () => void;
}

export const QuickAccessGrid: React.FC<QuickAccessActions & { fil: boolean }> = ({
  fil,
  onEditProfile,
  onOpenSavedPlaces,
  onOpenRideHistory,
  onOpenPreferences,
  onOpenAccountInfo,
  onOpenSyncStatus
}) => {
  const cards = [
    {
      key: "edit_profile",
      icon: "✏️",
      title: fil ? "I-edit ang Profile" : "Edit Profile",
      hint: fil ? "Pangalan, photo, tirahan" : "Name, photo, home",
      onClick: onEditProfile
    },
    {
      key: "saved_places",
      icon: "📍",
      title: fil ? "Saved Places" : "Saved Places",
      hint: fil ? "Mga naka-pin na lugar" : "Pinned locations",
      onClick: onOpenSavedPlaces
    },
    {
      key: "ride_history",
      icon: "🧾",
      title: fil ? "Ride History" : "Ride History",
      hint: fil ? "Mga nakaraang biyahe" : "Past trips & fares",
      onClick: onOpenRideHistory
    },
    {
      key: "preferences",
      icon: "⚙️",
      title: fil ? "Commuter Preferences" : "Commuter Preferences",
      hint: fil ? "Wika, tema, ruta, mapa" : "Language, theme, routes, map",
      onClick: onOpenPreferences
    },
    {
      key: "account_info",
      icon: "🪪",
      title: fil ? "Account Information" : "Account Information",
      hint: fil ? "Google account at role" : "Google account & role",
      onClick: onOpenAccountInfo
    },
    {
      key: "sync_status",
      icon: "☁️",
      title: fil ? "Sync Status" : "Sync Status",
      hint: fil ? "Cloud backup at pending" : "Cloud backup & pending",
      onClick: onOpenSyncStatus
    }
  ];
  return (
    <section className="dash-section" aria-label={fil ? "Mabilis na daan" : "Quick access"}>
      <div className="dash-section-head">
        <h3 className="dash-section-title">{fil ? "Mabilis na Daan" : "Quick Access"}</h3>
      </div>
      <div className="dash-quick-grid">
        {cards.map((card, index) => (
          <button
            key={card.key}
            type="button"
            className="dash-quick-card dash-anim"
            data-testid={`dashboard_quick_${card.key}`}
            style={{ animationDelay: `${60 + index * 30}ms` }}
            onClick={card.onClick}
          >
            <span className="dash-quick-icon" aria-hidden="true">
              {card.icon}
            </span>
            <span className="dash-quick-copy">
              <span className="dash-quick-title">{card.title}</span>
              <span className="dash-quick-hint">{card.hint}</span>
            </span>
            <span className="dash-quick-chevron" aria-hidden="true">
              ›
            </span>
          </button>
        ))}
      </div>
    </section>
  );
};

export const SavedPlacesPreview: React.FC<{
  places: readonly SavedPlace[];
  municipalities: readonly string[];
  fil: boolean;
  onViewAll: () => void;
  onSelectPlace: (place: SavedPlace) => void;
}> = ({ places, municipalities, fil, onViewAll, onSelectPlace }) => {
  const preview = getSavedPlacePreview(places, 3);
  return (
    <section className="dash-card dash-preview dash-anim" data-testid="dashboard_saved_places_preview">
      <div className="dash-section-head">
        <div>
          <h3 className="dash-section-title">{fil ? "Saved Places" : "Saved Places"}</h3>
          <p className="dash-section-sub">
            {places.length > 0
              ? fil
                ? `${places.length} naka-save na lugar`
                : `${places.length} saved ${places.length === 1 ? "place" : "places"}`
              : fil
                ? "Wala pang naka-save na lugar"
                : "No saved places yet"}
          </p>
        </div>
        <button
          type="button"
          className="dash-viewall"
          data-testid="dashboard_saved_places_view_all_btn"
          onClick={onViewAll}
        >
          {fil ? "Tingnan lahat" : "View All"} ›
        </button>
      </div>
      {preview.length === 0 ? (
        <div className="dash-empty" data-testid="dashboard_saved_places_empty">
          <span aria-hidden="true">📍</span>
          <div>
            <div className="dash-empty-title">
              {fil ? "Wala pang saved places" : "No saved places yet"}
            </div>
            <div className="dash-empty-text">
              {fil
                ? "Mag-pin ng Home o Work sa Saved tab para mabilis na mag-plano ng biyahe."
                : "Pin Home or Work in the Saved tab for faster trip planning."}
            </div>
          </div>
        </div>
      ) : (
        <div className="dash-list">
          {preview.map((place) => {
            const municipality = deriveMunicipalityFromName(place.name, municipalities);
            const isHome = place.label.trim().toLowerCase() === "home";
            const isWork = place.label.trim().toLowerCase() === "work";
            return (
              <button
                key={place.id}
                type="button"
                className="dash-row dash-row-btn"
                data-testid={`dashboard_saved_place_${place.id}`}
                onClick={() => onSelectPlace(place)}
              >
                <span className="dash-row-icon" aria-hidden="true">
                  {isHome ? "🏠" : isWork ? "💼" : "📍"}
                </span>
                <span className="dash-row-copy">
                  <span className="dash-row-title">{place.label}</span>
                  <span className="dash-row-sub">
                    {place.name}
                    {municipality ? ` · ${municipality}, Marinduque` : ""}
                  </span>
                </span>
                <span className="dash-row-chevron" aria-hidden="true">
                  ›
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};

export const RideHistoryPreview: React.FC<{
  rideLogs: readonly RideLogEntry[];
  fil: boolean;
  onViewAll: () => void;
}> = ({ rideLogs, fil, onViewAll }) => {
  const preview = getRideHistoryPreview(rideLogs, 3);
  return (
    <section className="dash-card dash-preview dash-anim" data-testid="dashboard_ride_history_preview">
      <div className="dash-section-head">
        <div>
          <h3 className="dash-section-title">{fil ? "Ride History" : "Ride History"}</h3>
          <p className="dash-section-sub">
            {rideLogs.length > 0
              ? fil
                ? `${rideLogs.length} naka-record na biyahe`
                : `${rideLogs.length} recorded ${rideLogs.length === 1 ? "ride" : "rides"}`
              : fil
                ? "Wala pang naka-record na biyahe"
                : "No recorded rides yet"}
          </p>
        </div>
        <button
          type="button"
          className="dash-viewall"
          data-testid="dashboard_ride_history_view_all_btn"
          onClick={onViewAll}
        >
          {fil ? "Tingnan lahat" : "View All History"} ›
        </button>
      </div>
      {preview.length === 0 ? (
        <div className="dash-empty" data-testid="dashboard_ride_history_empty">
          <span aria-hidden="true">🧾</span>
          <div>
            <div className="dash-empty-title">
              {fil ? "Wala pang ride history" : "No ride history yet"}
            </div>
            <div className="dash-empty-text">
              {fil
                ? "Ang mga natapos na Smart Ride, GPS Meter, at manual na biyahe ay lalabas dito."
                : "Completed Smart Rides, GPS Meter trips, and manual rides will appear here."}
            </div>
          </div>
        </div>
      ) : (
        <div className="dash-list">
          {preview.map((log) => {
            const fareLabel = getRideFareLabel(log.farePhp, fil);
            const dateLabel = formatRideDateTime(log.startedAtMs, fil);
            return (
              <div key={log.id} className="dash-ride-row" data-testid={`dashboard_ride_${log.id}`}>
                <span className="dash-row-icon" aria-hidden="true">
                  {MODE_ICON[log.vehicleType] || "🧭"}
                </span>
                <div className="dash-row-copy">
                  <div className="dash-row-title">
                    {log.originName} → {log.destinationName}
                  </div>
                  <div className="dash-row-sub">
                    {dateLabel}
                    {dateLabel ? " · " : ""}
                    {MODE_LABEL[log.vehicleType] || log.vehicleType}
                    {fareLabel ? ` · ${fareLabel}` : ""}
                  </div>
                  {log.notes ? (
                    <div className="dash-ride-note" data-testid={`dashboard_ride_note_${log.id}`}>
                      “{log.notes}”
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

export const PreferencesPreview: React.FC<{
  prefs: UserPrefs;
  fil: boolean;
  onEditPreferences: () => void;
}> = ({ prefs, fil, onEditPreferences }) => {
  const rows = getPreferenceSummaryRows(prefs, fil);
  return (
    <section className="dash-card dash-preview dash-anim" data-testid="dashboard_preferences_preview">
      <div className="dash-section-head">
        <div>
          <h3 className="dash-section-title">{fil ? "Commuter Preferences" : "Commuter Preferences"}</h3>
          <p className="dash-section-sub">
            {fil ? "Naka-save sa iyong account at device" : "Saved on your account and device"}
          </p>
        </div>
        <button
          type="button"
          className="dash-viewall"
          data-testid="dashboard_edit_preferences_btn"
          onClick={onEditPreferences}
        >
          {fil ? "I-edit" : "Edit Preferences"} ›
        </button>
      </div>
      <dl className="dash-pref-grid">
        {rows.map((row) => (
          <div key={row.key} className="dash-pref-row" data-testid={`dashboard_pref_${row.key}`}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
};
