import React from "react";
import { BottomNav } from "./components/BottomNav";
import { useTransitionSlot } from "./components/SmoothPresence";
import { ModalHost } from "./components/modals/ModalHost";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { AuthGateLoading, AuthScreen, EmailVerificationScreen } from "./components/AuthScreen";
import { MoryonProvider, useMoryon } from "./context/MoryonContext";
import { NightVisionProvider } from "./context/NightVisionContext";
import { WeatherProvider } from "./context/WeatherContext";
import { hasSeenWelcomeGuide } from "./utils/homeOrigin";
import { CommunityScreen } from "./screens/CommunityScreen";
import { MapScreen } from "./screens/MapScreen";
import { MoreScreen } from "./screens/MoreScreen";
import { RoutesScreen } from "./screens/RoutesScreen";
import { SavedScreen } from "./screens/SavedScreen";
import { DriverPortalScreen } from "./screens/sub/DriverPortalScreen";
import { AdminDashboardScreen } from "./screens/sub/AdminDashboardScreen";
import { FareGuideScreen } from "./screens/sub/FareGuideScreen";
import { HeatEffectsPortalScreen } from "./screens/sub/HeatEffectsPortalScreen";
import { LiveDashboardScreen } from "./screens/sub/LiveDashboardScreen";
import { OfflineMapsScreen } from "./screens/sub/OfflineMapsScreen";
import { RideLogsScreen } from "./screens/sub/RideLogsScreen";
import { TricycleFareMatrixScreen } from "./screens/sub/TricycleFareMatrixScreen";
import { WeatherDashboardScreen } from "./screens/sub/WeatherDashboardScreen";
import {
  InfoPageScreen,
  ReportIssueScreen,
  ReportRideScreen,
  SaniScreen
} from "./screens/sub/SecondarySubScreens";

const AppShellContent: React.FC = () => {
  const {
    tab,
    subScreen,
    isMapFullscreen,
    isOffline,
    prefs,
    toastMessage,
    setActiveModal,
    openSubScreen
  } = useMoryon();
  const { isAdmin } = useAuth();
  const adminLandingDoneRef = React.useRef(false);

  // Admins go straight to their private dashboard after sign-in.
  React.useEffect(() => {
    if (!isAdmin || adminLandingDoneRef.current) return;
    adminLandingDoneRef.current = true;
    setActiveModal(null);
    openSubScreen("admin_dashboard");
  }, [isAdmin, openSubScreen, setActiveModal]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      const apkCallback = url.searchParams.get("apk_callback");
      const apkState = url.searchParams.get("apk_state") || "";
      if (apkCallback === "1" && /^[a-zA-Z0-9_-]{8,128}$/.test(apkState)) {
        try {
          window.sessionStorage.setItem(
            "moryongo_apk_callback_state",
            JSON.stringify({ state: apkState, savedAtMs: Date.now() })
          );
        } catch {
          // Ignore storage failures
        }
      }
      if (url.searchParams.get("auth") === "signin") {
        setActiveModal({ type: "auth" });
        url.searchParams.delete("auth");
        url.searchParams.delete("source");
        url.searchParams.delete("apk_callback");
        url.searchParams.delete("apk_state");
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
        return;
      }
      if (!isAdmin && !hasSeenWelcomeGuide()) {
        setActiveModal({ type: "welcome_guide" });
      }
    } catch {
      // Ignore malformed URLs
    }
  }, [setActiveModal, isAdmin]);

  React.useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    const isPrivateView =
      tab === "saved" || subScreen === "driver_portal" || subScreen === "ride_logs" || subScreen === "admin_dashboard";
    let robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robotsMeta) {
      robotsMeta = document.createElement("meta");
      robotsMeta.name = "robots";
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = isPrivateView ? "noindex, nofollow" : "index, follow";

    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement("link");
      canonicalLink.rel = "canonical";
      document.head.appendChild(canonicalLink);
    }
    const cleanPath = window.location.pathname === "/" ? "/" : window.location.pathname.replace(/\/+$/, "");
    canonicalLink.href = `https://moryongo.online${cleanPath || "/"}`;
  }, [tab, subScreen]);

  const isSub = !!subScreen;
  const isMap = !isSub && tab === "map";
  const isDash =
    subScreen === "live_dashboard" ||
    subScreen === "weather_dashboard" ||
    subScreen === "heat_effects_portal";
  const hideNav = isSub || (isMap && isMapFullscreen);

  const shellClass = `app-shell${isMap ? " map-wide" : ""}${isDash ? " dashboard-wide" : ""}`;
  const mainClass = `screen-root ${
    isSub
      ? ""
      : tab === "map"
      ? `map-mode${isMapFullscreen ? " fullscreen-map" : ""}`
      : "with-nav"
  }`;

  const [hasMountedMap, setHasMountedMap] = React.useState(isMap);
  const [mapEnterSeq, setMapEnterSeq] = React.useState(0);
  React.useEffect(() => {
    if (isMap) {
      if (!hasMountedMap) setHasMountedMap(true);
      setMapEnterSeq((s) => s + 1);
      window.requestAnimationFrame(() => {
        window.dispatchEvent(new CustomEvent("moryongo:map-visible"));
      });
    }
  }, [isMap, hasMountedMap]);

  const renderNonMapContent = () => {
    if (subScreen === "fare_guide") return <FareGuideScreen />;
    if (subScreen === "tricycle_fare_matrix") return <TricycleFareMatrixScreen />;
    if (subScreen === "driver_portal") return <DriverPortalScreen />;
    if (subScreen === "admin_dashboard") return <AdminDashboardScreen />;
    if (subScreen === "live_dashboard") return <LiveDashboardScreen />;
    if (subScreen === "weather_dashboard") return <WeatherDashboardScreen />;
    if (subScreen === "heat_effects_portal") return <HeatEffectsPortalScreen />;
    if (subScreen === "offline_maps") return <OfflineMapsScreen />;
    if (subScreen === "ride_logs") return <RideLogsScreen />;
    if (subScreen === "sani") return <SaniScreen />;
    if (subScreen === "report_ride") return <ReportRideScreen />;
    if (subScreen === "report_issue") return <ReportIssueScreen />;
    if (subScreen === "info") return <InfoPageScreen />;

    if (tab === "routes") return <RoutesScreen />;
    if (tab === "community") return <CommunityScreen />;
    if (tab === "saved") return <SavedScreen />;
    if (tab === "more") return <MoreScreen />;
    return null;
  };

  const activeNonMapKey = isMap ? null : subScreen ? `sub:${subScreen}` : `tab:${tab}`;
  const nonMapContent = !isMap ? renderNonMapContent() : null;
  const screenSlot = useTransitionSlot(activeNonMapKey, nonMapContent, 175);

  return (
    <div className={shellClass}>
      <main className={mainClass}>
        {isOffline ? (
          <div className="offline-ribbon">
            {prefs.language === "fil"
              ? "Offline mode · Available pa rin ang mga ruta at 218 barangay"
              : "Offline mode · Marinduque routes & 218 barangays remain available"}
          </div>
        ) : null}
        {hasMountedMap ? (
          <div
            className={`map-keepalive-host${isMap && mapEnterSeq > 1 ? " is-entering" : ""}`}
            style={isMap ? undefined : { display: "none" }}
            aria-hidden={!isMap}
          >
            <MapScreen />
          </div>
        ) : null}
        {screenSlot.exitingKey && screenSlot.exitingNode ? (
          <div
            key={`exit:${screenSlot.exitingKey}:${screenSlot.exitingSeq}`}
            className={`app-screen-panel is-exiting${isMap ? " over-map" : ""}`}
            aria-hidden="true"
          >
            {screenSlot.exitingNode}
          </div>
        ) : null}
        {!isMap && screenSlot.currentKey && screenSlot.currentNode ? (
          <div key={`enter:${screenSlot.currentKey}`} className="app-screen-panel is-entering">
            {screenSlot.currentNode}
          </div>
        ) : null}
      </main>

      <BottomNav hidden={hideNav} />
      <ModalHost />
      <div className={`snackbar${toastMessage ? " show" : ""}`} role="status" aria-live="polite">
        {toastMessage || ""}
      </div>
    </div>
  );
};

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error("[MoryonGo] Unhandled UI error:", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: "100dvh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
            background: "var(--bg)",
            color: "var(--ink)"
          }}
        >
          <div className="moryon-card pad-14 stack-10" style={{ maxWidth: 360, textAlign: "center" }}>
            <div style={{ fontSize: "1.8rem" }}>⚠️</div>
            <h2 className="title-md">Something went wrong</h2>
            <p className="body-sm">
              MoryonGo recovered from an unexpected display error. Tap below to reload cleanly.
            </p>
            <button
              type="button"
              className="crimson-btn"
              onClick={() => {
                this.setState({ hasError: false });
                window.location.reload();
              }}
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const AppAuthGate: React.FC = () => {
  const { prefs } = useMoryon();
  const { user, authReady, needsEmailVerification } = useAuth();
  const fil = prefs.language === "fil";

  // Every first-screen state renders on the branded background, so the app
  // never shows a white or empty screen while the session loads.
  if (!authReady) {
    return (
      <div data-testid="auth_gate" data-auth-state="loading" className="authv-screen">
        <AuthGateLoading fil={fil} />
      </div>
    );
  }

  if (!user) {
    return (
      <div data-testid="auth_gate" data-auth-state="signed_out" className="authv-screen">
        <AuthScreen fil={fil} />
      </div>
    );
  }

  if (needsEmailVerification) {
    return (
      <div data-testid="auth_gate" data-auth-state="verify_email" className="authv-screen">
        <EmailVerificationScreen fil={fil} email={user.email || ""} />
      </div>
    );
  }

  return <AppShellContent />;
};

export const App: React.FC = () => {
  return (
    <AppErrorBoundary>
      <MoryonProvider>
        <AuthProvider>
          <WeatherProvider>
            <NightVisionProvider>
              <AppAuthGate />
            </NightVisionProvider>
          </WeatherProvider>
        </AuthProvider>
      </MoryonProvider>
    </AppErrorBoundary>
  );
};

export default App;
