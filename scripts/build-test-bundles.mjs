import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";

const rootDir = process.cwd();
const outDir = path.join(rootDir, "tests", ".bundles");

const bundles = {
  accountDeletionQueue: "src/utils/accountDeletionQueue.ts",
  accountPersistence: "src/utils/accountPersistence.ts",
  accountStorageScope: "src/utils/accountStorageScope.ts",
  accountSyncMeta: "src/utils/accountSyncMeta.ts",
  adminContentStore: "src/utils/adminContentStore.ts",
  adminDataStore: "src/utils/adminDataStore.ts",
  androidAuthFallback: "src/services/androidAuthFallback.ts",
  avatarUpload: "src/utils/avatarUpload.ts",
  dashboardData: "src/utils/dashboardData.ts",
  emailAuthValidation: "src/utils/emailAuthValidation.ts",
  environmentalAnimationEngine: "src/services/environmentalAnimationEngine.ts",
  geoMath: "src/utils/geoMath.ts",
  gpsEngine: "src/utils/gpsEngine.ts",
  heatVisionEngine: "src/services/heatVisionEngine.ts",
  heatVisionTypes: "src/types/heatVision.ts",
  homeOrigin: "src/utils/homeOrigin.ts",
  kalmanLocationFilter: "src/utils/kalmanLocationFilter.ts",
  legendData: "src/data/marinduqueLegendData.ts",
  liveSyncService: "src/services/liveSyncService.ts",
  mapCameraMath: "src/utils/mapCameraMath.ts",
  mapLabelLayout: "src/utils/mapLabelLayout.ts",
  marinduqueSettlements: "src/data/marinduqueSettlements.ts",
  nightLightingService: "src/services/nightLightingService.ts",
  nightVisionEngine: "src/services/nightVisionEngine.ts",
  offlineService: "src/services/offlineService.ts",
  osmService: "src/services/osmService.ts",
  profileFormValidation: "src/utils/profileFormValidation.ts",
  profileStorage: "src/utils/profileStorage.ts",
  profileSyncPolicy: "src/utils/profileSyncPolicy.ts",
  rideLogService: "src/services/rideLogService.ts",
  savedDataSync: "src/utils/savedDataSync.ts",
  smartFareEngine: "src/services/smartFareEngine.ts",
  smartRideEngine: "src/services/smartRideEngine.ts",
  solarPositionEngine: "src/services/solarPositionEngine.ts",
  solarVisionService: "src/services/solarVisionService.ts",
  solarVisionValidation: "src/services/solarVisionValidation.ts",
  sunriseAtmosphereEngine: "src/services/sunriseAtmosphereEngine.ts",
  tricycleFareMatrixService: "src/services/tricycleFareMatrixService.ts",
  tripPlanner: "src/engines/tripPlanner.ts",
  weatherAnalytics: "src/services/weatherAnalytics.ts",
  weatherService: "src/services/weatherService.ts",
  weatherValidation: "src/services/weatherValidation.ts"
};

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

let built = 0;
for (const [name, source] of Object.entries(bundles)) {
  await build({
    entryPoints: [path.join(rootDir, source)],
    bundle: true,
    format: "esm",
    platform: "neutral",
    outfile: path.join(outDir, `${name}.bundle.mjs`),
    logLevel: "error"
  });
  built += 1;
}

console.log(`Built ${built} test bundles -> tests/.bundles`);
