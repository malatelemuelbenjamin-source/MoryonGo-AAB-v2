import React from "react";

interface ModalSheetProps {
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: number;
}

export const ModalSheet: React.FC<ModalSheetProps> = ({ onClose, children, maxWidth }) => {
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet" style={maxWidth ? { maxWidth } : undefined}>
        {children}
      </div>
    </div>
  );
};

interface ModalHeaderProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  extra?: React.ReactNode;
}

export const ModalHeader: React.FC<ModalHeaderProps> = ({ title, subtitle, onClose, extra }) => (
  <div className="row-between">
    <div className="grow">
      <h2 className="title-md">{title}</h2>
      {subtitle ? <p className="body-sm">{subtitle}</p> : null}
    </div>
    <div className="row">
      {extra}
      <button type="button" className="circle-btn" onClick={onClose} aria-label="Close">
        ✕
      </button>
    </div>
  </div>
);
