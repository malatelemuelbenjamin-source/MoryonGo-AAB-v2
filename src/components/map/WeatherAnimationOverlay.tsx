/**
 * Backward-compatible re-export forwarding legacy WeatherAnimationOverlay imports
 * to the centralized 12-type EnvAnimationEngine component (single RAF loop, zero duplication).
 */
export {
  EnvAnimationEngine as WeatherAnimationOverlay,
  type EnvAnimationEngineProps as WeatherAnimationOverlayProps,
  type LiveMapCameraSnapshot
} from "./EnvAnimationEngine";
