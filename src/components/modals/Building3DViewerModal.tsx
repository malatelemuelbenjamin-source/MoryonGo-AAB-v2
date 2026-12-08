import React, { useEffect, useRef, useState } from "react";
import { useMoryon } from "../../context/MoryonContext";
import type { OsmBuilding } from "../../types/moryon";
import { sanitizeBuildingPrivacy } from "../../utils/geoMath";
import { ModalSheet } from "../ModalSheet";

function shadeRgb(r: number, g: number, b: number, factor: number): string {
  const f = Math.max(0.45, Math.min(1.25, factor));
  return `rgb(${Math.min(255, Math.round(r * f))},${Math.min(255, Math.round(g * f))},${Math.min(255, Math.round(b * f))})`;
}

export const Building3DViewerModal: React.FC<{ building: OsmBuilding }> = ({ building }) => {
  const { prefs, originPoint, planAndFocusTrip, addSavedPlace, closeModal } = useMoryon();
  const fil = prefs.language === "fil";
  const b = sanitizeBuildingPrivacy(building);

  const [autoSpin, setAutoSpin] = useState(true);
  const [wireframe, setWireframe] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewStateRef = useRef({
    yawDeg: 38,
    pitchDeg: 30,
    camScale: 1.0,
    autoSpin: true,
    wireframe: false
  });
  const dragRef = useRef({ active: false, lx: 0, ly: 0 });

  useEffect(() => {
    viewStateRef.current.autoSpin = autoSpin;
  }, [autoSpin]);

  useEffect(() => {
    viewStateRef.current.wireframe = wireframe;
  }, [wireframe]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      viewStateRef.current.camScale = Math.max(
        0.55,
        Math.min(2.1, viewStateRef.current.camScale + (e.deltaY < 0 ? 0.12 : -0.12))
      );
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    const cosLat = Math.cos((b.centerLat * Math.PI) / 180);
    const mLat = 111320;
    const mLng = 111320 * cosLat;
    const pts: [number, number][] = b.polygon.map(([la, lo]) => [
      (lo - b.centerLng) * mLng,
      (la - b.centerLat) * mLat
    ]);
    const maxR = Math.max(4.5, ...pts.map(([x, z]) => Math.hypot(x, z)));
    const bH = Math.max(3.5, Math.min(40, b.heightMeters));

    let signedArea = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[(i + 1) % pts.length];
      signedArea += x1 * z2 - x2 * z1;
    }
    const winding = signedArea >= 0 ? 1 : -1;

    const roofRgb =
      b.category === "business"
        ? [196, 66, 60]
        : b.category === "civic"
          ? [47, 111, 78]
          : b.category === "house"
            ? [181, 123, 72]
            : [140, 114, 88];
    const wallRgb =
      b.category === "business"
        ? [243, 231, 211]
        : b.category === "civic"
          ? [246, 239, 225]
          : b.category === "house"
            ? [250, 243, 230]
            : [235, 224, 205];
    const winRgb = b.category === "business" ? [46, 92, 117] : b.category === "civic" ? [41, 74, 94] : [62, 97, 120];
    const sun = [0.55, 0.72, 0.42];

    let rafId = 0;
    const drawFrame = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const vs = viewStateRef.current;
      if (vs.autoSpin) vs.yawDeg = (vs.yawDeg + 0.45) % 360;

      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(240, rect.width);
      const h = Math.max(220, rect.height);
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h * 0.57;
      const yr = (vs.yawDeg * Math.PI) / 180;
      const pr = (vs.pitchDeg * Math.PI) / 180;
      const cosY = Math.cos(yr);
      const sinY = Math.sin(yr);
      const cosP = Math.cos(pr);
      const sinP = Math.sin(pr);
      const fitSpan = Math.max(12, maxR * 2.25, bH * 1.45);
      const baseScale = ((Math.min(w, h) * 0.72) / fitSpan) * vs.camScale;
      const camDist = fitSpan * 3.4;

      const project = (x: number, y: number, z: number): [number, number, number] => {
        const ys = y - bH * 0.35;
        const rx = x * cosY - z * sinY;
        const rz = x * sinY + z * cosY;
        const ry = ys * cosP - rz * sinP;
        const rz2 = ys * sinP + rz * cosP;
        const denom = Math.max(fitSpan * 0.6, camDist - rz2);
        const persp = camDist / denom;
        return [cx + rx * baseScale * persp, cy - ry * baseScale * persp, rz2];
      };

      const gHalf = Math.max(10, maxR * 1.45);
      ctx.strokeStyle = "rgba(107,133,150,0.28)";
      ctx.lineWidth = 1;
      for (let i = -6; i <= 6; i++) {
        const t = (i / 6) * gHalf;
        const aPt = project(t, 0, -gHalf);
        const bPt = project(t, 0, gHalf);
        ctx.beginPath();
        ctx.moveTo(aPt[0], aPt[1]);
        ctx.lineTo(bPt[0], bPt[1]);
        ctx.stroke();
        const cPt = project(-gHalf, 0, t);
        const dPt = project(gHalf, 0, t);
        ctx.beginPath();
        ctx.moveTo(cPt[0], cPt[1]);
        ctx.lineTo(dPt[0], dPt[1]);
        ctx.stroke();
      }
      ctx.font = "700 11px 'Plus Jakarta Sans', -apple-system, sans-serif";
      ctx.fillStyle = "#BBD2E0";
      ctx.textAlign = "center";
      for (const [lbl, gx, gz] of [
        ["N", 0, gHalf * 1.12],
        ["S", 0, -gHalf * 1.12],
        ["E", gHalf * 1.12, 0],
        ["W", -gHalf * 1.12, 0]
      ] as [string, number, number][]) {
        const p = project(gx, 0, gz);
        ctx.fillText(lbl, p[0], p[1] + 4);
      }

      ctx.beginPath();
      pts.forEach(([fx, fz], i) => {
        const p = project(fx + 1.4, 0.02, fz - 1.4);
        if (i === 0) ctx.moveTo(p[0], p[1]);
        else ctx.lineTo(p[0], p[1]);
      });
      ctx.closePath();
      ctx.fillStyle = "rgba(0,0,0,0.34)";
      ctx.fill();

      interface Face3D {
        pts: [number, number, number][];
        fill: string;
        stroke: string;
        lw: number;
        win: boolean;
      }
      const faces: Face3D[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x1, z1] = pts[i];
        const [x2, z2] = pts[(i + 1) % pts.length];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.25) continue;
        const nx = (dz / len) * winding;
        const nz = (-dx / len) * winding;
        const lf = 0.72 + (nx * sun[0] + nz * sun[2]) * 0.28;

        faces.push({
          pts: [
            [x1, 0, z1],
            [x2, 0, z2],
            [x2, bH, z2],
            [x1, bH, z1]
          ],
          fill: vs.wireframe
            ? `rgba(${wallRgb[0]},${wallRgb[1]},${wallRgb[2]},0.14)`
            : shadeRgb(wallRgb[0], wallRgb[1], wallRgb[2], lf),
          stroke: vs.wireframe ? "#7CE8B4" : "rgba(67,55,44,0.55)",
          lw: vs.wireframe ? 1.6 : 1.0,
          win: false
        });

        if (!vs.wireframe && len >= 3.2) {
          const cols = Math.max(1, Math.min(7, Math.floor(len / 2.8)));
          const floors = Math.max(1, Math.min(6, b.levels));
          const floorH = bH / floors;
          for (let fl = 0; fl < floors; fl++) {
            const wb = fl * floorH + floorH * (fl === 0 && b.category === "business" ? 0.12 : 0.3);
            const wt = fl * floorH + floorH * (fl === 0 && b.category === "business" ? 0.8 : 0.74);
            for (let c = 0; c < cols; c++) {
              const t0 = (c + 0.22) / cols;
              const t1 = (c + 0.78) / cols;
              const wx0 = x1 + dx * t0 + nx * 0.06;
              const wz0 = z1 + dz * t0 + nz * 0.06;
              const wx1 = x1 + dx * t1 + nx * 0.06;
              const wz1 = z1 + dz * t1 + nz * 0.06;
              const rgb = fl === 0 && b.category === "business" ? [31, 78, 104] : winRgb;
              faces.push({
                pts: [
                  [wx0, wb, wz0],
                  [wx1, wb, wz1],
                  [wx1, wt, wz1],
                  [wx0, wt, wz0]
                ],
                fill: shadeRgb(rgb[0], rgb[1], rgb[2], lf + 0.08),
                stroke: "rgba(255,255,255,0.28)",
                lw: 0.8,
                win: true
              });
            }
          }
        }
      }

      if (b.roofStyle === "gabled" && pts.length <= 16) {
        const peakH = bH + Math.max(1.3, Math.min(3.6, maxR * 0.34));
        for (let i = 0; i < pts.length; i++) {
          const [x1, z1] = pts[i];
          const [x2, z2] = pts[(i + 1) % pts.length];
          const mx = (x1 + x2) * 0.5;
          const mz = (z1 + z2) * 0.5;
          const ml = Math.max(0.1, Math.hypot(mx, mz));
          const sh = 0.84 + ((mx / ml) * sun[0] + (mz / ml) * sun[2]) * 0.22;
          faces.push({
            pts: [
              [x1, bH, z1],
              [x2, bH, z2],
              [0, peakH, 0]
            ],
            fill: vs.wireframe
              ? `rgba(${roofRgb[0]},${roofRgb[1]},${roofRgb[2]},0.22)`
              : shadeRgb(roofRgb[0], roofRgb[1], roofRgb[2], sh),
            stroke: vs.wireframe ? "#7CE8B4" : "rgba(43,29,20,0.45)",
            lw: vs.wireframe ? 1.6 : 1.1,
            win: false
          });
        }
      } else {
        faces.push({
          pts: pts.map(([x, z]) => [x, bH, z]),
          fill: vs.wireframe
            ? `rgba(${roofRgb[0]},${roofRgb[1]},${roofRgb[2]},0.22)`
            : shadeRgb(roofRgb[0], roofRgb[1], roofRgb[2], 1.06),
          stroke: vs.wireframe ? "#7CE8B4" : "rgba(43,29,20,0.5)",
          lw: vs.wireframe ? 1.8 : 1.2,
          win: false
        });
      }

      const sorted = faces
        .map((f) => {
          const prj = f.pts.map(([x, y, z]) => project(x, y, z));
          const depth = prj.reduce((acc, p) => acc + p[2], 0) / prj.length + (f.win ? 0.18 : 0);
          return { f, prj, depth };
        })
        .sort((a, b2) => a.depth - b2.depth);

      for (const { f, prj } of sorted) {
        ctx.beginPath();
        prj.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p[0], p[1]);
          else ctx.lineTo(p[0], p[1]);
        });
        ctx.closePath();
        ctx.fillStyle = f.fill;
        ctx.fill();
        ctx.strokeStyle = f.stroke;
        ctx.lineWidth = f.lw;
        ctx.lineJoin = "round";
        ctx.stroke();
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [b]);

  const catBg =
    b.category === "business"
      ? "rgba(179,18,44,0.14)"
      : b.category === "civic"
        ? "rgba(47,111,78,0.14)"
        : b.category === "house"
          ? "rgba(201,150,46,0.16)"
          : "rgba(123,99,76,0.15)";
  const catColor =
    b.category === "business"
      ? "#B3122C"
      : b.category === "civic"
        ? "#2F6F4E"
        : b.category === "house"
          ? "#A6771E"
          : "#7B634C";
  const catText =
    b.category === "business"
      ? fil
        ? "Negosyo"
        : "Business"
      : b.category === "civic"
        ? fil
          ? "Pampubliko"
          : "Civic & Landmark"
        : b.category === "house"
          ? fil
            ? "Bahay"
            : "House"
          : fil
            ? "Gusali"
            : "Building";

  const extraChips: string[] = [];
  if (b.category !== "house") {
    if (b.tags?.cuisine) extraChips.push(`Cuisine: ${b.tags.cuisine}`);
    if (b.tags?.opening_hours) extraChips.push(`Hours: ${b.tags.opening_hours}`);
    if (b.tags?.phone) extraChips.push(`Phone: ${b.tags.phone}`);
    if (b.tags?.religion) extraChips.push(`Religion: ${b.tags.religion}`);
  }
  extraChips.push(`GPS: ${b.centerLat.toFixed(5)}, ${b.centerLng.toFixed(5)}`);
  extraChips.push(`OSM ${b.id}`);

  return (
    <ModalSheet onClose={closeModal} maxWidth={480}>
      <div className="modal-header-sticky row" style={{ alignItems: "flex-start", gap: 8 }}>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: catBg,
            color: catColor,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2L3 7v10l9 5 9-5V7l-9-5zm0 2.18L18.6 7.8 12 11.42 5.4 7.8 12 4.18zM5 9.65l6 3.3v6.87l-6-3.33V9.65zm8 10.17v-6.87l6-3.3v6.84l-6 3.33z" />
          </svg>
        </div>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="row" style={{ gap: 5, marginBottom: 2 }}>
            <span className="cat-badge-3d" style={{ background: catBg, color: catColor }}>
              {catText}
            </span>
            <span className="cat-badge-3d" style={{ background: "var(--surface-2)", color: "var(--ink-soft)" }}>
              3D OSM
            </span>
          </div>
          <div className="title-md" style={{ lineHeight: 1.2 }}>{b.name}</div>
          <div className="body-sm">
            {b.subType} · {b.address}
          </div>
        </div>
        <button className="circle-btn modal-close-btn" onClick={closeModal} type="button" aria-label="Close" title="Close (Esc)">
          ✕
        </button>
      </div>

      <div className="viewer-3d-stage">
        <canvas
          ref={canvasRef}
          onPointerDown={(e) => {
            dragRef.current = { active: true, lx: e.clientX, ly: e.clientY };
            setAutoSpin(false);
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!dragRef.current.active) return;
            const vs = viewStateRef.current;
            vs.yawDeg = (vs.yawDeg + (e.clientX - dragRef.current.lx) * 0.55) % 360;
            vs.pitchDeg = Math.max(12, Math.min(78, vs.pitchDeg + (e.clientY - dragRef.current.ly) * 0.35));
            dragRef.current.lx = e.clientX;
            dragRef.current.ly = e.clientY;
          }}
          onPointerUp={() => {
            dragRef.current.active = false;
          }}
        />
        <div className="viewer-3d-hint">{fil ? "I-drag para paikutin (360°)" : "Drag to orbit 360°"}</div>
        <div className="viewer-3d-controls">
          <button
            className={`viewer-pill-btn${autoSpin ? " active" : ""}`}
            onClick={() => setAutoSpin((s) => !s)}
            type="button"
            title="Toggle auto spin"
          >
            {autoSpin ? "⏸" : "▶"}
          </button>
          <button
            className={`viewer-pill-btn${wireframe ? " active" : ""}`}
            onClick={() => setWireframe((w) => !w)}
            type="button"
            title="Toggle wireframe"
          >
            ▦
          </button>
          <button
            className="viewer-pill-btn"
            onClick={() => {
              viewStateRef.current.yawDeg = 38;
              viewStateRef.current.pitchDeg = 30;
              viewStateRef.current.camScale = 1.0;
              setAutoSpin(true);
            }}
            type="button"
            title="Reset view"
          >
            ↺
          </button>
        </div>
        <div className="viewer-3d-zoom">
          <button
            className="viewer-pill-btn"
            onClick={() => {
              viewStateRef.current.camScale = Math.max(0.55, viewStateRef.current.camScale - 0.18);
            }}
            type="button"
            title="Zoom out"
          >
            −
          </button>
          <button
            className="viewer-pill-btn"
            onClick={() => {
              viewStateRef.current.camScale = Math.min(2.1, viewStateRef.current.camScale + 0.18);
            }}
            type="button"
            title="Zoom in"
          >
            +
          </button>
        </div>
      </div>

      <div className="metrics-3d-grid">
        <div className="metric-3d-tile">
          <div className="m-lbl">{fil ? "TAAS (EST.)" : "HEIGHT (EST.)"}</div>
          <div className="m-val">{b.heightMeters.toFixed(1)} m</div>
        </div>
        <div className="metric-3d-tile">
          <div className="m-lbl">{fil ? "PALAPAG" : "LEVELS"}</div>
          <div className="m-val">
            {b.levels} {b.levels === 1 ? "floor" : "floors"}
          </div>
        </div>
        <div className="metric-3d-tile">
          <div className="m-lbl">{fil ? "SUKAT" : "FOOTPRINT"}</div>
          <div className="m-val">{Math.max(1, Math.round(b.areaSqM))} m²</div>
        </div>
      </div>

      <div className="chip-wrap">
        {extraChips.map((c) => (
          <span key={c} className="tag-3d-chip">
            {c}
          </span>
        ))}
      </div>

      <div className="row" style={{ gap: 6 }}>
        <button
          className="crimson-btn grow"
          type="button"
          onClick={() => {
            closeModal();
            planAndFocusTrip(originPoint, { name: b.name, lat: b.centerLat, lng: b.centerLng });
          }}
        >
          {fil ? "Ruta papunta dito" : "Directions here"}
        </button>
        <button
          className="outline-btn"
          type="button"
          style={{ width: "auto", padding: "0 12px" }}
          onClick={() => {
            addSavedPlace({ label: b.name, name: b.address || b.subType, lat: b.centerLat, lng: b.centerLng });
          }}
        >
          {fil ? "I-save" : "Save"}
        </button>
        <button
          className="outline-btn"
          type="button"
          style={{ width: "auto", padding: "0 12px" }}
          onClick={closeModal}
        >
          {fil ? "Isara" : "Close"}
        </button>
      </div>
    </ModalSheet>
  );
};
