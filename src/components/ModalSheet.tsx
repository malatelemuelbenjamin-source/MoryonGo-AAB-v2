import React, { useEffect } from "react";

interface ModalSheetProps {
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: number;
}

export const ModalSheet: React.FC<ModalSheetProps> = ({ onClose, children, maxWidth }) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-sheet"
        style={maxWidth ? { maxWidth: `min(${maxWidth}px, calc(100vw - 24px))` } : undefined}
      >
        <div className="modal-handle-wrap" aria-hidden="true">
          <span className="modal-handle" />
        </div>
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
  <div className="modal-header-sticky row-between">
    <div className="grow" style={{ minWidth: 0 }}>
      <h2 className="title-md" style={{ lineHeight: 1.2, fontSize: "0.96rem" }}>{title}</h2>
      {subtitle ? (
        <p className="body-sm" style={{ marginTop: 1, fontSize: "0.74rem", lineHeight: 1.3 }}>
          {subtitle}
        </p>
      ) : null}
    </div>
    <div className="row" style={{ gap: 6, flexShrink: 0 }}>
      {extra}
      <button
        type="button"
        className="circle-btn modal-close-btn"
        onClick={onClose}
        aria-label="Close"
        title="Close (Esc)"
      >
        ✕
      </button>
    </div>
  </div>
);
