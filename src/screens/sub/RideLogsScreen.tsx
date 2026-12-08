import React from "react";
import { RideLogsPanel } from "../../components/ride-logs/RideLogsPanel";
import { SubHeader } from "../../components/SubHeader";
import { useMoryon } from "../../context/MoryonContext";

export const RideLogsScreen: React.FC = () => {
  const { goBackFromSub } = useMoryon();

  return (
    <>
      <SubHeader
        title="Ride Logs"
        subtitle="Previous trips, routes taken & historical fare costs (saved locally)"
        onBack={goBackFromSub}
      />
      <div className="scroll-body">
        <RideLogsPanel />
      </div>
    </>
  );
};
