import React from "react";
import { useMoryon } from "../../context/MoryonContext";
import { AuthModal } from "./AuthModal";
import { Building3DViewerModal } from "./Building3DViewerModal";
import { WelcomeGuideModal } from "./WelcomeGuideModal";
import {
  AddPlaceModal,
  AdminAddRouteModal,
  AdminAddTerminalModal,
  ConfirmClearOfflineModal,
  FarePublishModal,
  NewPostModal,
  RenameRouteModal,
  RenameTripModal
} from "./FormAndMeterModals";
import { MapLayersModal } from "./MapLayersModal";
import { AdminAddPlaceModal, PlaceCorrectionModal, PlacesDirectoryModal } from "./PlacesModals";
import {
  MultiStopModal,
  NearbyModal,
  PlaceDetailsModal,
  RouteCompareModal,
  RouteDetailsModal,
  TripArrivalModal,
  TripPlannerModal,
  WeatherModal
} from "./TripModals";
import { FareCalculator } from "../fare/FareCalculator";
import { SmartRideCompletionModal } from "../smart-ride/SmartRideCompletionModal";
import { SmartRideWizardModal } from "../smart-ride/SmartRideWizardModal";

export const ModalHost: React.FC = () => {
  const { activeModal } = useMoryon();
  if (!activeModal) return null;

  switch (activeModal.type) {
    case "trip_planner":
      return <TripPlannerModal />;
    case "route_compare":
      return <RouteCompareModal />;
    case "multistop":
      return <MultiStopModal />;
    case "nearby":
      return <NearbyModal />;
    case "weather":
      return <WeatherModal />;
    case "map_layers":
      return <MapLayersModal />;
    case "building_3d":
      return <Building3DViewerModal building={activeModal.building} />;
    case "place_details":
      return <PlaceDetailsModal place={activeModal.place} />;
    case "places_directory":
      return <PlacesDirectoryModal />;
    case "place_correction":
      return <PlaceCorrectionModal place={activeModal.place} />;
    case "live_meter_setup":
      return <SmartRideWizardModal />;
    case "trip_arrival":
      return <TripArrivalModal />;
    case "route_details":
      return <RouteDetailsModal routeId={activeModal.routeId} />;
    case "new_post":
      return <NewPostModal />;
    case "add_place":
      return (
        <AddPlaceModal
          initialLabel={activeModal.initialLabel}
          initialName={activeModal.initialName}
          initialLat={activeModal.initialLat}
          initialLng={activeModal.initialLng}
        />
      );
    case "rename_route":
      return <RenameRouteModal routeId={activeModal.routeId} currentAlias={activeModal.currentAlias} />;
    case "rename_trip":
      return <RenameTripModal tripId={activeModal.tripId} currentTitle={activeModal.currentTitle} />;
    case "confirm_clear_offline":
      return <ConfirmClearOfflineModal />;
    case "fare_publish":
      return <FarePublishModal kind={activeModal.kind} />;
    case "admin_add_route":
      return <AdminAddRouteModal />;
    case "admin_add_terminal":
      return <AdminAddTerminalModal />;
    case "admin_add_place":
      return <AdminAddPlaceModal />;
    case "smart_ride_wizard":
      return (
        <SmartRideWizardModal
          initialDestination={activeModal.initialDestination}
          initialRouteId={activeModal.initialRouteId}
          initialVehicleType={activeModal.initialVehicleType}
        />
      );
    case "smart_ride_completion":
      return <SmartRideCompletionModal record={activeModal.record} />;
    case "fare_calculator":
      return <FareCalculator mode="modal" initialRouteId={activeModal.initialRouteId} />;
    case "auth":
      return <AuthModal />;
    case "welcome_guide":
      return <WelcomeGuideModal />;
    default:
      return null;
  }
};
