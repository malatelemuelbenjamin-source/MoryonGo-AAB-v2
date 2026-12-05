import React from "react";

interface MapErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
}

interface MapErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Defensive error boundary isolating the interactive map canvas so an unexpected
 * rendering or graphics context failure never crashes the rest of MoryonGo.
 */
export class MapErrorBoundary extends React.Component<
  MapErrorBoundaryProps,
  MapErrorBoundaryState
> {
  constructor(props: MapErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: unknown): MapErrorBoundaryState {
    const msg =
      error instanceof Error && error.message
        ? error.message
        : "The map renderer encountered an unexpected error.";
    return { hasError: true, message: msg };
  }

  componentDidCatch(error: unknown): void {
    console.error("[MoryonGo MapErrorBoundary]", error);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: "" });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="map-error-fallback"
          role="alert"
          aria-live="assertive"
        >
          <div className="map-error-card">
            <div className="title-md">Map display paused</div>
            <p className="body-sm" style={{ marginTop: 6 }}>
              {this.state.message}
            </p>
            <p className="body-sm" style={{ marginTop: 4, color: "var(--ink-soft)" }}>
              Your routes, saved places, and live GPS tracking data are still safe.
            </p>
            <button
              type="button"
              className="crimson-btn"
              style={{ marginTop: 12, minHeight: 42 }}
              onClick={this.handleReload}
            >
              Reload Map
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
