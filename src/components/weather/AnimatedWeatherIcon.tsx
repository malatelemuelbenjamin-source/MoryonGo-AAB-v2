import React from "react";
import type { WeatherCategory } from "../../types/weather";

interface AnimatedWeatherIconProps {
  category: WeatherCategory;
  isDay?: boolean;
  size?: number;
}

/**
 * Lightweight, GPU-friendly animated SVG weather icon driven strictly by real WMO categories.
 * Motion pauses automatically when `prefers-reduced-motion: reduce` is active.
 */
export const AnimatedWeatherIcon: React.FC<AnimatedWeatherIconProps> = React.memo(
  ({ category, isDay = true, size = 56 }) => {
    const label = `Weather icon: ${category.replace("_", " ")}`;

    if (category === "sunny") {
      if (!isDay) {
        return (
          <svg
            width={size}
            height={size}
            viewBox="0 0 64 64"
            role="img"
            aria-label="Clear night sky"
            className="wx-svg-icon"
          >
            <path
              d="M39 14a18 18 0 1 0 11 32 14.5 14.5 0 0 1-11-32Z"
              fill="#FDE68A"
              stroke="#F59E0B"
              strokeWidth="1.6"
            />
            <circle cx="46" cy="20" r="2" fill="#FEF3C7" className="wx-twinkle" />
            <circle cx="51" cy="28" r="1.4" fill="#FEF3C7" className="wx-twinkle-delay" />
          </svg>
        );
      }
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 64 64"
          role="img"
          aria-label="Clear and sunny"
          className="wx-svg-icon"
        >
          <g className="wx-sun-spin" style={{ transformOrigin: "32px 32px" }}>
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <line
                key={deg}
                x1="32"
                y1="7"
                x2="32"
                y2="14"
                stroke="#F59E0B"
                strokeWidth="3"
                strokeLinecap="round"
                transform={`rotate(${deg} 32 32)`}
              />
            ))}
          </g>
          <circle cx="32" cy="32" r="13" fill="#FBBF24" stroke="#D97706" strokeWidth="1.5" />
          <circle cx="28" cy="28" r="4.5" fill="#FEF3C7" opacity="0.65" />
        </svg>
      );
    }

    if (category === "partly_cloudy") {
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={label} className="wx-svg-icon">
          {isDay ? (
            <g className="wx-sun-spin" style={{ transformOrigin: "24px 24px" }}>
              {[0, 60, 120, 180, 240, 300].map((deg) => (
                <line
                  key={deg}
                  x1="24"
                  y1="8"
                  x2="24"
                  y2="12.5"
                  stroke="#F59E0B"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  transform={`rotate(${deg} 24 24)`}
                />
              ))}
              <circle cx="24" cy="24" r="9.5" fill="#FBBF24" />
            </g>
          ) : (
            <path d="M27 12a11 11 0 1 0 7 20 9 9 0 0 1-7-20Z" fill="#FDE68A" />
          )}
          <path
            className="wx-cloud-drift"
            d="M20 46h26a9 9 0 0 0 1.4-17.9A12 12 0 0 0 24.4 25a10 10 0 0 0-4.4 21Z"
            fill="#F1F5F9"
            stroke="#94A3B8"
            strokeWidth="1.5"
          />
        </svg>
      );
    }

    if (category === "cloudy" || category === "fog") {
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={label} className="wx-svg-icon">
          <path
            d="M23 36h25a8 8 0 0 0 1-15.9 10.5 10.5 0 0 0-20-2.6A8.5 8.5 0 0 0 23 36Z"
            fill="#CBD5E1"
          />
          <path
            className="wx-cloud-drift"
            d="M15 44h31a9.5 9.5 0 0 0 1.5-18.9 12.5 12.5 0 0 0-24-3A10 10 0 0 0 15 44Z"
            fill="#E2E8F0"
            stroke="#64748B"
            strokeWidth="1.5"
          />
          {category === "fog" && (
            <g stroke="#94A3B8" strokeWidth="2.4" strokeLinecap="round" opacity="0.85">
              <line x1="14" y1="50" x2="48" y2="50" />
              <line x1="18" y1="55" x2="44" y2="55" />
            </g>
          )}
        </svg>
      );
    }

    if (category === "drizzle" || category === "rain" || category === "heavy_rain") {
      const heavy = category === "heavy_rain";
      const drops = heavy ? [18, 25, 32, 39, 46] : category === "rain" ? [21, 30, 39, 46] : [24, 34, 43];
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={label} className="wx-svg-icon">
          <path
            className="wx-cloud-drift"
            d="M14 38h33a9.5 9.5 0 0 0 1.3-18.9 12.5 12.5 0 0 0-24-2.8A10 10 0 0 0 14 38Z"
            fill={heavy ? "#64748B" : "#94A3B8"}
            stroke="#334155"
            strokeWidth="1.4"
          />
          {drops.map((x, idx) => (
            <line
              key={x}
              x1={x}
              y1="42"
              x2={x - (heavy ? 4 : 2.5)}
              y2={heavy ? "56" : "52"}
              stroke={heavy ? "#0284C7" : "#38BDF8"}
              strokeWidth={heavy ? "2.8" : "2.3"}
              strokeLinecap="round"
              className="wx-rain-drop"
              style={{ animationDelay: `${idx * 0.16}s` }}
            />
          ))}
        </svg>
      );
    }

    if (category === "thunderstorm") {
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={label} className="wx-svg-icon">
          <path
            className="wx-cloud-drift"
            d="M14 36h34a9.5 9.5 0 0 0 1.2-18.9 12.5 12.5 0 0 0-24-2.8A10 10 0 0 0 14 36Z"
            fill="#475569"
            stroke="#1E293B"
            strokeWidth="1.5"
          />
          <polygon
            points="33,34 25,47 31,47 28,58 40,43 34,43 37,34"
            fill="#FACC15"
            stroke="#CA8A04"
            strokeWidth="1"
            className="wx-bolt-pulse"
          />
          <line x1="19" y1="41" x2="16" y2="52" stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round" className="wx-rain-drop" />
          <line x1="45" y1="41" x2="42" y2="52" stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round" className="wx-rain-drop" style={{ animationDelay: "0.25s" }} />
        </svg>
      );
    }

    return (
      <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Weather unavailable" className="wx-svg-icon">
        <circle cx="32" cy="32" r="20" fill="none" stroke="#94A3B8" strokeWidth="2.2" strokeDasharray="4 4" />
        <text x="32" y="37" textAnchor="middle" fontSize="18" fontWeight="700" fill="#64748B">
          —
        </text>
      </svg>
    );
  }
);
