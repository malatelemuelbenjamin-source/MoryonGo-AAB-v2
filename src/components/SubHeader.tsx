import React from "react";

interface SubHeaderProps {
  title: string;
  subtitle?: string;
  onBack: () => void;
  rightSlot?: React.ReactNode;
}

export const SubHeader: React.FC<SubHeaderProps> = ({ title, subtitle, onBack, rightSlot }) => {
  return (
    <header className="sub-header">
      <button type="button" className="back-btn" aria-label="Back" onClick={onBack}>
        ←
      </button>
      <div className="grow">
        <div className="sub-header-brand">
          <img className="brand-badge-sm" src="/moryongo_badge.jpg" alt="" />
          <span className="wordmark" style={{ fontSize: "0.78rem" }}>
            <span className="moryon">MORYON</span>
            <span className="go">GO</span>
          </span>
        </div>
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {rightSlot}
    </header>
  );
};
