(function () {
  const STORAGE_DRIVER_KEY = "moryongo.driverProfile.v1";
  const STORAGE_FARES_KEY = "moryongo.driverFares.v1";
  const STORAGE_THEME_KEY = "moryongo.theme";

  const state = {
    tab: "map",
    stops: [],
    routes: [],
    municipalities: [],
    allBarangays: [],
    driverProfile: null,
    driverFares: [], // strictly published by registered Jeepney/Tricycle drivers; zero fake fares
    highlightedRouteId: null,
    selectedStop: null,
    originStopId: "boac",
    destStopId: "balanacan",
    fareCategory: "regular", // regular | discounted
    fareModeFilter: "all", // all | jeepney | tricycle
    fareSubTab: "barangays", // barangays | routes
    selectedMunicipality: "All",
    barangaySearch: "",
    editingDriver: false,
    publishTargetType: "barangay", // barangay | route
    publishMunicipality: "Boac",
    saniMessages: [
      {
        from: "bot",
        text: "Kumusta! I'm SANI, your Marinduque Jeepney & Tricycle assistant. Ask about routes between towns (e.g., \"Boac to Balanacan Port\" or \"Boac to Gasan\") or check driver-published fares."
      }
    ]
  };

  function loadLocalDriverState() {
    try {
      const savedDriver = localStorage.getItem(STORAGE_DRIVER_KEY);
      if (savedDriver) {
        const parsed = JSON.parse(savedDriver);
        if (parsed && (parsed.vehicleType === "jeepney" || parsed.vehicleType === "tricycle")) {
          state.driverProfile = parsed;
        }
      }
      const savedFares = localStorage.getItem(STORAGE_FARES_KEY);
      if (savedFares) {
        const list = JSON.parse(savedFares);
        if (Array.isArray(list)) {
          state.driverFares = list.filter(
            (f) => f && f.fareRegular > 0 && (f.vehicleType === "jeepney" || f.vehicleType === "tricycle")
          );
        }
      }
    } catch (_) {}
  }

  function persistDriverState() {
    try {
      if (state.driverProfile) {
        localStorage.setItem(STORAGE_DRIVER_KEY, JSON.stringify(state.driverProfile));
      } else {
        localStorage.removeItem(STORAGE_DRIVER_KEY);
      }
      localStorage.setItem(STORAGE_FARES_KEY, JSON.stringify(state.driverFares));
    } catch (_) {}
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function formatPeso(val) {
    if (typeof val !== "number" || !isFinite(val) || val <= 0) return "Ask driver";
    const rounded = Math.round(val * 100) / 100;
    return Number.isInteger(rounded) ? `₱${rounded}` : `₱${rounded.toFixed(2)}`;
  }

  function applyDiscount(regular, category) {
    if (typeof regular !== "number" || regular <= 0) return null;
    if (category === "discounted") return Math.round(regular * 0.8 * 100) / 100;
    return regular;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function syncRouteFromPath() {
    const p = window.location.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
    if (p === "routes") state.tab = "routes";
    else if (p === "fare") state.tab = "fare";
    else if (p === "driver" || p === "driver-portal") state.tab = "driver";
    else if (p === "sani" || p === "more/sani") state.tab = "sani";
    else state.tab = "map";
  }

  function navigateTab(tab) {
    state.tab = tab;
    const pathMap = {
      map: "/",
      routes: "/routes",
      fare: "/fare",
      driver: "/driver",
      sani: "/sani"
    };
    const nextPath = pathMap[tab] || "/";
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, "", nextPath);
    }
    render();
  }

  function findLatestDriverFare(targetId, modeFilter = "all") {
    for (const f of state.driverFares) {
      if (f.targetId !== targetId) continue;
      if (modeFilter !== "all" && f.vehicleType !== modeFilter) continue;
      return f;
    }
    return null;
  }

  function findDirectRoutes(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return [];
    return state.routes.filter(
      (r) => Array.isArray(r.stopIds) && r.stopIds.includes(fromId) && r.stopIds.includes(toId)
    );
  }

  function renderMapCanvas() {
    const canvas = document.getElementById("mapCanvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(300, Math.floor(rect.width * dpr));
    canvas.height = Math.max(220, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";

    // Ocean backdrop
    ctx.fillStyle = isDark ? "#0f1e26" : "#d8e9e4";
    ctx.fillRect(0, 0, w, h);

    // Bounding box of Marinduque
    const minLat = 13.16, maxLat = 13.60;
    const minLng = 121.74, maxLng = 122.18;
    const pad = 26;
    const scaleX = (w - pad * 2) / (maxLng - minLng);
    const scaleY = (h - pad * 2) / (maxLat - minLat);
    const scale = Math.min(scaleX, scaleY);
    const offsetX = (w - (maxLng - minLng) * scale) / 2;
    const offsetY = (h - (maxLat - minLat) * scale) / 2;

    const project = (lng, lat) => [
      offsetX + (lng - minLng) * scale,
      h - (offsetY + (lat - minLat) * scale)
    ];

    // Approximate Marinduque heart-shaped island polygon
    const island = [
      [121.86, 13.55], [121.95, 13.54], [122.05, 13.50], [122.11, 13.43],
      [122.13, 13.34], [122.07, 13.25], [121.96, 13.21], [121.86, 13.26],
      [121.82, 13.36], [121.80, 13.46], [121.84, 13.53]
    ];
    ctx.beginPath();
    island.forEach(([lng, lat], i) => {
      const [x, y] = project(lng, lat);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = isDark ? "#232920" : "#efe6d1";
    ctx.fill();
    ctx.strokeStyle = isDark ? "#3b4738" : "#c7b897";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Draw all 9 Jeepney routes from real OSRM road coordinates
    for (const r of state.routes) {
      const coords = r.coords || [];
      if (coords.length < 2) continue;
      const isHighlighted = !state.highlightedRouteId || state.highlightedRouteId === r.id;
      ctx.beginPath();
      coords.forEach(([lng, lat], idx) => {
        const [x, y] = project(lng, lat);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = r.color || "#b3122c";
      ctx.globalAlpha = isHighlighted ? 0.92 : 0.22;
      ctx.lineWidth = state.highlightedRouteId === r.id ? 4.2 : 2.3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Draw stops
    const stopHits = [];
    for (const s of state.stops) {
      const [x, y] = project(s.lng, s.lat);
      const isTerminal = s.kind === "terminal" || s.kind === "port";
      const isSelected = state.selectedStop && state.selectedStop.id === s.id;
      ctx.beginPath();
      ctx.arc(x, y, isSelected ? 7 : (isTerminal ? 5.2 : 3.6), 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? "#b3122c" : (isTerminal ? "#c89b3c" : "#1f6b48");
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.6;
      ctx.stroke();

      if (isTerminal || isSelected) {
        ctx.font = "600 11px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.fillStyle = isDark ? "#f7efe2" : "#221712";
        ctx.fillText(s.name, x + 8, y + 4);
      }
      stopHits.push({ stop: s, x, y });
    }

    canvas.onclick = (e) => {
      const r = canvas.getBoundingClientRect();
      const cx = e.clientX - r.left;
      const cy = e.clientY - r.top;
      let nearest = null;
      let bestDist = 20;
      for (const item of stopHits) {
        const d = Math.hypot(item.x - cx, item.y - cy);
        if (d < bestDist) {
          bestDist = d;
          nearest = item.stop;
        }
      }
      if (nearest) {
        state.selectedStop = nearest;
        render();
      }
    };
  }

  function renderMapTab() {
    const direct = findDirectRoutes(state.originStopId, state.destStopId);
    const fromStop = state.stops.find((s) => s.id === state.originStopId);
    const toStop = state.stops.find((s) => s.id === state.destStopId);

    const stopOptions = state.stops
      .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`)
      .join("");

    let planHtml = "";
    if (state.originStopId === state.destStopId) {
      planHtml = `<p class="subtle">Select two different stops in Marinduque to check direct Jeepney routes.</p>`;
    } else if (direct.length === 0) {
      planHtml = `<p class="subtle">No single direct Jeepney corridor connects <strong>${escapeHtml(fromStop?.name)}</strong> and <strong>${escapeHtml(toStop?.name)}</strong>. Transfer at <strong>Boac Town Center</strong> or <strong>Santa Cruz</strong>, or take a local Tricycle for barangay legs.</p>`;
    } else {
      planHtml = `<div class="list">` + direct.map((r) => {
        const fare = findLatestDriverFare(r.id, "jeepney");
        const amt = fare ? applyDiscount(fare.fareRegular, state.fareCategory) : null;
        return `
          <div class="list-item">
            <div>
              <div class="row">
                <span class="route-pill" style="background:${escapeHtml(r.color)}">${escapeHtml(r.code)}</span>
                <span class="badge jeepney">Jeepney</span>
              </div>
              <strong style="display:block;margin-top:4px">${escapeHtml(r.name)}</strong>
              <span class="subtle">${r.distanceKm ? `${r.distanceKm.toFixed(1)} km · ` : ""}${fare ? `Driver ${escapeHtml(fare.driverName)} (#${escapeHtml(fare.driverBodyNumber)})` : "Confirm official fare with driver"}</span>
            </div>
            <div>
              ${amt ? `<div class="fare-price">${formatPeso(amt)}</div>` : `<span class="ask-pill">Ask driver</span>`}
            </div>
          </div>
        `;
      }).join("") + `</div>`;
    }

    return `
      <div class="map-wrap">
        <canvas id="mapCanvas"></canvas>
        <div class="map-legend">Marinduque · ${state.routes.length} Jeepney Routes · Tap a stop</div>
      </div>

      ${state.selectedStop ? `
        <div class="card row-between">
          <div>
            <h3>${escapeHtml(state.selectedStop.name)}</h3>
            <p class="subtle">${escapeHtml(state.selectedStop.barangay || "Marinduque")} · ${escapeHtml(state.selectedStop.kind || "stop")}</p>
          </div>
          <div class="row">
            <button class="btn btn-outline" id="setOriginSelected" type="button">Set Origin</button>
            <button class="btn btn-primary" id="setDestSelected" type="button">Set Destination</button>
          </div>
        </div>
      ` : ""}

      <div class="card">
        <div class="row-between" style="margin-bottom:10px">
          <div>
            <h2>Jeepney Trip Planner</h2>
            <p class="subtle">Strictly Jeepney &amp; Tricycle · Zero fake or estimated fares</p>
          </div>
          ${state.highlightedRouteId ? `<button class="icon-btn" id="clearHighlightBtn" type="button">Show all routes</button>` : ""}
        </div>

        <div class="form-grid" style="margin-bottom:12px">
          <div class="field">
            <label for="originSelect">Origin Stop</label>
            <select id="originSelect" class="select">${stopOptions}</select>
          </div>
          <div class="field">
            <label for="destSelect">Destination Stop</label>
            <select id="destSelect" class="select">${stopOptions}</select>
          </div>
        </div>

        ${planHtml}
      </div>
    `;
  }

  function renderRoutesTab() {
    const items = state.routes.map((r) => {
      const fare = findLatestDriverFare(r.id, "jeepney");
      const amt = fare ? applyDiscount(fare.fareRegular, state.fareCategory) : null;
      return `
        <div class="card">
          <div class="row-between">
            <div>
              <div class="row">
                <span class="route-pill" style="background:${escapeHtml(r.color)}">${escapeHtml(r.code)}</span>
                <span class="badge jeepney">Jeepney</span>
              </div>
              <h3 style="margin-top:6px">${escapeHtml(r.name)}</h3>
              <p class="subtle">${escapeHtml(r.origin)} → ${escapeHtml(r.destination)}${r.distanceKm ? ` · ${r.distanceKm.toFixed(1)} km` : ""}</p>
              <p class="subtle" style="margin-top:4px">${fare ? `Driver ${escapeHtml(fare.driverName)} (#${escapeHtml(fare.driverBodyNumber)})${fare.note ? ` · ${escapeHtml(fare.note)}` : ""}` : "No driver-published fare yet — ask the driver before boarding."}</p>
            </div>
            <div style="text-align:right">
              ${amt ? `<div class="fare-price">${formatPeso(amt)}</div>` : `<span class="ask-pill">Ask driver</span>`}
              <div style="margin-top:8px">
                <button class="icon-btn view-route-btn" data-route-id="${escapeHtml(r.id)}" type="button">View on Map</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join("");

    return `
      <div class="card">
        <h2>Marinduque Jeepney Routes (${state.routes.length})</h2>
        <p class="subtle">Inter-municipal Jeepney corridors across Boac, Mogpog, Gasan, Buenavista, Santa Cruz, and Torrijos. Local barangay transfers are served by Tricycles.</p>
      </div>
      <div class="list">${items}</div>
    `;
  }

  function renderFareGuideTab() {
    const totalBrgy = state.allBarangays.length;
    const q = state.barangaySearch.trim().toLowerCase();

    const filteredMunis = state.municipalities
      .filter((m) => state.selectedMunicipality === "All" || m.name === state.selectedMunicipality)
      .map((m) => ({
        ...m,
        barangays: q
          ? m.barangays.filter((b) => b.name.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))
          : m.barangays
      }))
      .filter((m) => m.barangays.length > 0);

    const publishedBrgyCount = state.allBarangays.filter((b) => !!findLatestDriverFare(b.id, state.fareModeFilter)).length;

    let bodyHtml = "";
    if (state.fareSubTab === "barangays") {
      const muniChips = [
        `<button class="chip ${state.selectedMunicipality === "All" ? "active" : ""}" data-muni="All" type="button">All (${totalBrgy})</button>`,
        ...state.municipalities.map(
          (m) => `<button class="chip ${state.selectedMunicipality === m.name ? "active" : ""}" data-muni="${escapeHtml(m.name)}" type="button">${escapeHtml(m.name)} (${m.barangays.length})</button>`
        )
      ].join("");

      const brgyListHtml = filteredMunis.length === 0
        ? `<div class="empty-box"><strong>No matching barangay</strong><p class="subtle">Try clearing your search or selecting All municipalities.</p></div>`
        : filteredMunis.map((m) => {
            const rows = m.barangays.map((b) => {
              const fare = findLatestDriverFare(b.id, state.fareModeFilter);
              const amt = fare ? applyDiscount(fare.fareRegular, state.fareCategory) : null;
              return `
                <div class="list-item">
                  <div>
                    <div class="row">
                      <strong>Brgy. ${escapeHtml(b.name)}</strong>
                      ${fare ? `<span class="badge ${fare.vehicleType}">${fare.vehicleType === "tricycle" ? "Tricycle" : "Jeepney"}</span>` : ""}
                    </div>
                    <span class="subtle">${
                      fare
                        ? `${escapeHtml(b.municipality)} · Driver ${escapeHtml(fare.driverName)} (#${escapeHtml(fare.driverBodyNumber)})${fare.note ? ` · ${escapeHtml(fare.note)}` : ""}`
                        : `${escapeHtml(b.municipality)} · Awaiting driver fare`
                    }</span>
                  </div>
                  <div>
                    ${
                      amt
                        ? `<div class="fare-price">${formatPeso(amt)}</div><div class="subtle" style="text-align:right;font-size:0.74rem">${state.fareCategory === "discounted" ? "20% off" : "Driver rate"}</div>`
                        : `<span class="ask-pill">Ask driver</span>`
                    }
                  </div>
                </div>
              `;
            }).join("");
            return `
              <div class="muni-header">
                <span class="muni-title"><span class="dot" style="background:${escapeHtml(m.accentHex)}"></span>${escapeHtml(m.name)}</span>
                <span class="badge muted">${m.barangays.length} barangays</span>
              </div>
              <div class="list">${rows}</div>
            `;
          }).join("");

      bodyHtml = `
        <div class="card">
          <div class="field" style="margin-bottom:10px">
            <input id="barangaySearchInput" class="input" type="search" placeholder="Search any of the ${totalBrgy} barangays or 6 municipalities…" value="${escapeHtml(state.barangaySearch)}" />
          </div>
          <div class="chip-row" style="margin-bottom:10px">${muniChips}</div>
          <p class="subtle">${publishedBrgyCount} of ${totalBrgy} barangays have a driver-published fare for this mode. Unlisted barangays show "Ask driver" — zero fake fares.</p>
        </div>
        ${brgyListHtml}
      `;
    } else {
      const rows = state.routes.map((r) => {
        const fare = findLatestDriverFare(r.id, state.fareModeFilter);
        const amt = fare ? applyDiscount(fare.fareRegular, state.fareCategory) : null;
        return `
          <div class="list-item">
            <div>
              <div class="row">
                <span class="route-pill" style="background:${escapeHtml(r.color)}">${escapeHtml(r.code)}</span>
                ${fare ? `<span class="badge ${fare.vehicleType}">${fare.vehicleType === "tricycle" ? "Tricycle" : "Jeepney"}</span>` : ""}
              </div>
              <strong style="display:block;margin-top:4px">${escapeHtml(r.name)}</strong>
              <span class="subtle">${
                fare
                  ? `Driver ${escapeHtml(fare.driverName)} (#${escapeHtml(fare.driverBodyNumber)})${fare.note ? ` · ${escapeHtml(fare.note)}` : ""}`
                  : "Confirm official fare directly with your Jeepney driver."
              }</span>
            </div>
            <div>
              ${
                amt
                  ? `<div class="fare-price">${formatPeso(amt)}</div><div class="subtle" style="text-align:right;font-size:0.74rem">${state.fareCategory === "discounted" ? "20% off" : "Driver rate"}</div>`
                  : `<span class="ask-pill">Ask driver</span>`
              }
            </div>
          </div>
        `;
      }).join("");
      bodyHtml = `<div class="list">${rows}</div>`;
    }

    return `
      <div class="card">
        <div class="row" style="margin-bottom:8px">
          <span class="badge">DRIVER-PUBLISHED FARES ONLY · READ-ONLY FOR COMMUTERS</span>
        </div>
        <h2>Marinduque Fare Guide</h2>
        <p class="subtle" style="margin-bottom:12px">Jeepney &amp; Tricycle fares across 6 municipalities and ${totalBrgy} barangays. Commuters cannot save or modify fares.</p>

        <div class="chip-row" style="margin-bottom:8px">
          <button class="chip ${state.fareCategory === "regular" ? "active" : ""}" data-fare-cat="regular" type="button">Regular</button>
          <button class="chip ${state.fareCategory === "discounted" ? "active" : ""}" data-fare-cat="discounted" type="button">Student / Senior / PWD (20%)</button>
        </div>

        <div class="chip-row" style="margin-bottom:8px">
          <button class="chip secondary ${state.fareModeFilter === "all" ? "active" : ""}" data-fare-mode="all" type="button">All Modes</button>
          <button class="chip secondary ${state.fareModeFilter === "jeepney" ? "active" : ""}" data-fare-mode="jeepney" type="button">Jeepney</button>
          <button class="chip secondary ${state.fareModeFilter === "tricycle" ? "active" : ""}" data-fare-mode="tricycle" type="button">Tricycle</button>
        </div>

        <div class="chip-row">
          <button class="chip ${state.fareSubTab === "barangays" ? "active" : ""}" data-fare-sub="barangays" type="button">Barangays (${totalBrgy})</button>
          <button class="chip ${state.fareSubTab === "routes" ? "active" : ""}" data-fare-sub="routes" type="button">Jeepney Routes (${state.routes.length})</button>
        </div>
      </div>

      <div class="notice-banner" id="openDriverFromFare">
        <div>
          <strong>${state.driverProfile ? "Manage your published fares in Driver Portal" : "Are you a Jeepney or Tricycle driver?"}</strong>
          <p class="subtle">Only registered Marinduque Jeepney &amp; Tricycle drivers can publish official fares.</p>
        </div>
        <span class="badge jeepney">Open Portal →</span>
      </div>

      ${bodyHtml}
    `;
  }

  function renderDriverPortalTab() {
    const d = state.driverProfile;
    if (!d || state.editingDriver) {
      const selType = (d && d.vehicleType) || state._draftVehicle || "jeepney";
      const selMuni = (d && d.municipality) || "Boac";
      const muniOpts = ["Boac", "Buenavista", "Gasan", "Mogpog", "Santa Cruz", "Torrijos"]
        .map((m) => `<option value="${m}" ${m === selMuni ? "selected" : ""}>${m}</option>`)
        .join("");

      return `
        <div class="card">
          <h2>${d ? "Update Driver Vehicle Profile" : "Driver Portal Registration"}</h2>
          <p class="subtle" style="margin-bottom:14px">Strictly for Marinduque <strong>Jeepney</strong> and <strong>Tricycle</strong> operators. Registered drivers unlock official fare publishing.</p>

          <form id="driverRegForm" style="display:flex;flex-direction:column;gap:12px">
            <div class="field">
              <label>Vehicle Type (Jeepney or Tricycle Only)</label>
              <div class="vehicle-grid">
                <button type="button" class="vehicle-tile ${selType === "jeepney" ? "selected" : ""}" data-vtype="jeepney">
                  <strong>Jeepney</strong>
                  <div class="subtle">Inter-municipal &amp; town routes</div>
                </button>
                <button type="button" class="vehicle-tile ${selType === "tricycle" ? "selected" : ""}" data-vtype="tricycle">
                  <strong>Tricycle</strong>
                  <div class="subtle">Barangay &amp; TODA service</div>
                </button>
              </div>
              <input type="hidden" id="driverVehicleType" value="${selType}" />
            </div>

            <div class="form-grid">
              <div class="field">
                <label for="driverName">Driver Name *</label>
                <input id="driverName" class="input" required maxlength="80" placeholder="e.g. Kuya Juan" value="${escapeHtml(d?.driverName || "")}" />
              </div>
              <div class="field">
                <label for="driverBody">Body / TODA Number *</label>
                <input id="driverBody" class="input" required maxlength="40" placeholder="e.g. MRQ-J104 or TODA-12" value="${escapeHtml(d?.bodyNumber || "")}" />
              </div>
              <div class="field">
                <label for="driverPlate">Plate Number (optional)</label>
                <input id="driverPlate" class="input" maxlength="24" placeholder="e.g. NAA-4210" value="${escapeHtml(d?.plateNumber || "")}" />
              </div>
              <div class="field">
                <label for="driverMuni">Operating Municipality</label>
                <select id="driverMuni" class="select">${muniOpts}</select>
              </div>
            </div>

            <div class="field">
              <label for="driverRouteToda">Primary Jeepney Route or TODA Terminal *</label>
              <input id="driverRouteToda" class="input" required maxlength="120" placeholder="e.g. Balanacan Port – Boac or Boac Market TODA" value="${escapeHtml(d?.routeOrToda || "")}" />
            </div>

            <div class="row">
              <button class="btn btn-primary" type="submit">${d ? "Save Driver Profile" : "Register Driver Profile"}</button>
              ${d ? `<button class="btn btn-outline" id="cancelDriverEdit" type="button">Cancel</button>` : ""}
            </div>
          </form>
        </div>
      `;
    }

    const muniObj = state.municipalities.find((m) => m.name === state.publishMunicipality) || state.municipalities[0];
    const muniSelectOpts = state.municipalities
      .map((m) => `<option value="${escapeHtml(m.name)}" ${m.name === (muniObj?.name || "Boac") ? "selected" : ""}>${escapeHtml(m.name)} (${m.barangays.length})</option>`)
      .join("");
    const brgySelectOpts = (muniObj?.barangays || [])
      .map((b) => `<option value="${escapeHtml(b.id)}">Brgy. ${escapeHtml(b.name)}, ${escapeHtml(b.municipality)}</option>`)
      .join("");
    const routeSelectOpts = state.routes
      .map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.code)} — ${escapeHtml(r.name)}</option>`)
      .join("");

    const publishedHtml = state.driverFares.length === 0
      ? `<div class="empty-box"><strong>No official fares published yet</strong><p class="subtle">Publish a Jeepney or Tricycle fare above to make it visible in the read-only Fare Guide.</p></div>`
      : `<div class="list">` + state.driverFares.map((f) => `
          <div class="list-item">
            <div>
              <div class="row">
                <span class="badge ${f.vehicleType}">${f.vehicleType === "tricycle" ? "Tricycle" : "Jeepney"}</span>
                <span class="badge muted">${escapeHtml(f.targetCode)}</span>
              </div>
              <strong style="display:block;margin-top:4px">${escapeHtml(f.targetName)}</strong>
              <span class="subtle">Regular ${formatPeso(f.fareRegular)} · 20% off ${formatPeso(applyDiscount(f.fareRegular, "discounted"))}${f.note ? ` · ${escapeHtml(f.note)}` : ""}</span>
            </div>
            <button class="btn btn-danger delete-fare-btn" data-fare-id="${escapeHtml(f.id)}" type="button">Delete</button>
          </div>
        `).join("") + `</div>`;

    return `
      <div class="card">
        <div class="row-between">
          <div>
            <div class="row" style="margin-bottom:6px">
              <span class="badge">ACTIVE DRIVER</span>
              <span class="badge ${d.vehicleType}">${d.vehicleType === "tricycle" ? "Tricycle" : "Jeepney"}</span>
            </div>
            <h2>${escapeHtml(d.driverName)}</h2>
            <p class="subtle">Body / TODA #${escapeHtml(d.bodyNumber)}${d.plateNumber ? ` · Plate ${escapeHtml(d.plateNumber)}` : ""} · ${escapeHtml(d.municipality)}</p>
            <p class="subtle">${escapeHtml(d.routeOrToda)}</p>
          </div>
          <div class="row">
            <button class="btn btn-outline" id="editDriverBtn" type="button">Edit Vehicle</button>
            <button class="btn btn-danger" id="leaveDriverBtn" type="button">Leave Driver Mode</button>
          </div>
        </div>
      </div>

      <div class="card">
        <h2>Publish Official Fare</h2>
        <p class="subtle" style="margin-bottom:12px">Only registered drivers can publish fares. 20% Student / Senior / PWD discounts are calculated automatically.</p>

        <div class="chip-row" style="margin-bottom:12px">
          <button class="chip ${state.publishTargetType === "barangay" ? "active" : ""}" data-pub-type="barangay" type="button">Barangay (218)</button>
          <button class="chip ${state.publishTargetType === "route" ? "active" : ""}" data-pub-type="route" type="button">Jeepney Route (${state.routes.length})</button>
        </div>

        <form id="publishFareForm" style="display:flex;flex-direction:column;gap:10px">
          <div class="form-grid">
            <div class="field">
              <label for="pubVehicleType">Vehicle Mode</label>
              <select id="pubVehicleType" class="select">
                <option value="jeepney" ${d.vehicleType === "jeepney" ? "selected" : ""}>Jeepney</option>
                <option value="tricycle" ${d.vehicleType === "tricycle" ? "selected" : ""}>Tricycle</option>
              </select>
            </div>
            ${
              state.publishTargetType === "barangay"
                ? `
                  <div class="field">
                    <label for="pubMuniSelect">Municipality</label>
                    <select id="pubMuniSelect" class="select">${muniSelectOpts}</select>
                  </div>
                  <div class="field">
                    <label for="pubTargetSelect">Barangay</label>
                    <select id="pubTargetSelect" class="select">${brgySelectOpts}</select>
                  </div>
                `
                : `
                  <div class="field">
                    <label for="pubTargetSelect">Jeepney Route</label>
                    <select id="pubTargetSelect" class="select">${routeSelectOpts}</select>
                  </div>
                `
            }
            <div class="field">
              <label for="pubFareAmount">Official Regular Fare (PHP) *</label>
              <input id="pubFareAmount" class="input" type="number" min="1" max="5000" step="0.5" required placeholder="e.g. 25" />
            </div>
          </div>

          <div class="field">
            <label for="pubFareNote">Terminal / Origin Note (optional)</label>
            <input id="pubFareNote" class="input" maxlength="200" placeholder="e.g. From Boac Public Market TODA" />
          </div>

          <button class="btn btn-primary" type="submit">Publish Official Fare</button>
        </form>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:10px">
          <h2>My Published Fares (${state.driverFares.length})</h2>
          <span class="badge">Live in Fare Guide</span>
        </div>
        ${publishedHtml}
      </div>
    `;
  }

  function answerSani(query) {
    const q = query.toLowerCase();
    const matchedStops = state.stops.filter((s) => q.includes(s.name.toLowerCase().split(" ")[0]));
    if (matchedStops.length >= 2) {
      const direct = findDirectRoutes(matchedStops[0].id, matchedStops[1].id);
      if (direct.length > 0) {
        const lines = direct.map((r) => {
          const fare = findLatestDriverFare(r.id, "jeepney");
          return `• ${r.code} (${r.name}) — ${fare ? `${formatPeso(fare.fareRegular)} regular (Driver #${fare.driverBodyNumber})` : "Ask driver for official fare"}`;
        });
        return `Direct Jeepney route(s) between ${matchedStops[0].name} and ${matchedStops[1].name}:\n${lines.join("\n")}`;
      }
      return `No direct Jeepney corridor links ${matchedStops[0].name} and ${matchedStops[1].name}. Ride a Jeepney to Boac or Santa Cruz town center, then transfer (or take a local Tricycle for barangay legs).`;
    }
    if (q.includes("fare") || q.includes("pamasahe") || q.includes("magkano")) {
      return `MoryonGo shows strictly driver-published Jeepney & Tricycle fares — never fake estimates. Open the Fare Guide tab to search all 6 municipalities and 218 barangays.`;
    }
    if (q.includes("driver") || q.includes("tricycle") || q.includes("toda")) {
      return `Only registered Jeepney and Tricycle drivers can publish official fares through the Driver Portal tab. Commuters can view all published fares read-only in the Fare Guide.`;
    }
    return `Ask me about any two Marinduque towns (for example: "Boac to Balanacan Port" or "Gasan to Buenavista"), or open the Fare Guide to check driver-published Jeepney & Tricycle fares across all 218 barangays.`;
  }

  function renderSaniTab() {
    const msgs = state.saniMessages
      .map((m) => `<div class="msg ${m.from}">${escapeHtml(m.text).replace(/\n/g, "<br/>")}</div>`)
      .join("");

    return `
      <div class="card">
        <h2>SANI Commute Assistant</h2>
        <p class="subtle" style="margin-bottom:12px">Ask about Marinduque Jeepney &amp; Tricycle routes and driver-published fares in English or Filipino.</p>
        <div class="chat-box" id="saniChat">${msgs}</div>
        <div class="chip-row" style="margin:10px 0">
          <button class="chip sani-suggest" type="button">Boac to Balanacan Port</button>
          <button class="chip sani-suggest" type="button">Boac to Gasan</button>
          <button class="chip sani-suggest" type="button">How do drivers publish fares?</button>
        </div>
        <form id="saniForm" class="row" style="flex-wrap:nowrap">
          <input id="saniInput" class="input" placeholder="Ask SANI about Marinduque routes…" />
          <button class="btn btn-primary" type="submit">Send</button>
        </form>
      </div>
    `;
  }

  function render() {
    const root = document.getElementById("appRoot");
    if (!root) return;

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === state.tab);
    });

    if (state.tab === "map") root.innerHTML = renderMapTab();
    else if (state.tab === "routes") root.innerHTML = renderRoutesTab();
    else if (state.tab === "fare") root.innerHTML = renderFareGuideTab();
    else if (state.tab === "driver") root.innerHTML = renderDriverPortalTab();
    else if (state.tab === "sani") root.innerHTML = renderSaniTab();

    bindEvents();
    if (state.tab === "map") {
      requestAnimationFrame(renderMapCanvas);
    }
  }

  function bindEvents() {
    const originSel = document.getElementById("originSelect");
    const destSel = document.getElementById("destSelect");
    if (originSel) {
      originSel.value = state.originStopId;
      originSel.onchange = () => { state.originStopId = originSel.value; render(); };
    }
    if (destSel) {
      destSel.value = state.destStopId;
      destSel.onchange = () => { state.destStopId = destSel.value; render(); };
    }

    const clearHi = document.getElementById("clearHighlightBtn");
    if (clearHi) clearHi.onclick = () => { state.highlightedRouteId = null; render(); };

    const setOrig = document.getElementById("setOriginSelected");
    if (setOrig && state.selectedStop) setOrig.onclick = () => { state.originStopId = state.selectedStop.id; render(); };
    const setDest = document.getElementById("setDestSelected");
    if (setDest && state.selectedStop) setDest.onclick = () => { state.destStopId = state.selectedStop.id; render(); };

    document.querySelectorAll(".view-route-btn").forEach((b) => {
      b.onclick = () => {
        state.highlightedRouteId = b.dataset.routeId;
        navigateTab("map");
      };
    });

    document.querySelectorAll("[data-fare-cat]").forEach((b) => {
      b.onclick = () => { state.fareCategory = b.dataset.fareCat; render(); };
    });
    document.querySelectorAll("[data-fare-mode]").forEach((b) => {
      b.onclick = () => { state.fareModeFilter = b.dataset.fareMode; render(); };
    });
    document.querySelectorAll("[data-fare-sub]").forEach((b) => {
      b.onclick = () => { state.fareSubTab = b.dataset.fareSub; render(); };
    });
    document.querySelectorAll("[data-muni]").forEach((b) => {
      b.onclick = () => { state.selectedMunicipality = b.dataset.muni; render(); };
    });

    const searchInput = document.getElementById("barangaySearchInput");
    if (searchInput) {
      searchInput.oninput = (e) => {
        state.barangaySearch = e.target.value;
        const pos = searchInput.selectionStart;
        render();
        const refreshed = document.getElementById("barangaySearchInput");
        if (refreshed) {
          refreshed.focus();
          refreshed.setSelectionRange(pos, pos);
        }
      };
    }

    const openDriverBanner = document.getElementById("openDriverFromFare");
    if (openDriverBanner) openDriverBanner.onclick = () => navigateTab("driver");

    // Driver registration form
    document.querySelectorAll("[data-vtype]").forEach((btn) => {
      btn.onclick = () => {
        state._draftVehicle = btn.dataset.vtype;
        const hidden = document.getElementById("driverVehicleType");
        if (hidden) hidden.value = btn.dataset.vtype;
        document.querySelectorAll("[data-vtype]").forEach((t) =>
          t.classList.toggle("selected", t.dataset.vtype === btn.dataset.vtype)
        );
      };
    });

    const regForm = document.getElementById("driverRegForm");
    if (regForm) {
      regForm.onsubmit = (e) => {
        e.preventDefault();
        const vehicleType = document.getElementById("driverVehicleType").value;
        if (vehicleType !== "jeepney" && vehicleType !== "tricycle") {
          showToast("Only Jeepney and Tricycle drivers are supported.");
          return;
        }
        state.driverProfile = {
          driverName: document.getElementById("driverName").value.trim(),
          vehicleType,
          bodyNumber: document.getElementById("driverBody").value.trim(),
          plateNumber: document.getElementById("driverPlate").value.trim(),
          municipality: document.getElementById("driverMuni").value,
          routeOrToda: document.getElementById("driverRouteToda").value.trim()
        };
        state.publishMunicipality = state.driverProfile.municipality;
        state.editingDriver = false;
        persistDriverState();
        showToast("Driver profile saved");
        render();
      };
    }

    const cancelEdit = document.getElementById("cancelDriverEdit");
    if (cancelEdit) cancelEdit.onclick = () => { state.editingDriver = false; render(); };

    const editDriverBtn = document.getElementById("editDriverBtn");
    if (editDriverBtn) editDriverBtn.onclick = () => { state.editingDriver = true; render(); };

    const leaveDriverBtn = document.getElementById("leaveDriverBtn");
    if (leaveDriverBtn) {
      leaveDriverBtn.onclick = () => {
        state.driverProfile = null;
        state.editingDriver = false;
        persistDriverState();
        showToast("Returned to read-only Commuter mode");
        render();
      };
    }

    document.querySelectorAll("[data-pub-type]").forEach((btn) => {
      btn.onclick = () => { state.publishTargetType = btn.dataset.pubType; render(); };
    });

    const pubMuni = document.getElementById("pubMuniSelect");
    if (pubMuni) {
      pubMuni.onchange = () => { state.publishMunicipality = pubMuni.value; render(); };
    }

    const pubForm = document.getElementById("publishFareForm");
    if (pubForm && state.driverProfile) {
      pubForm.onsubmit = (e) => {
        e.preventDefault();
        const vehicleType = document.getElementById("pubVehicleType").value;
        const targetId = document.getElementById("pubTargetSelect").value;
        const fareRegular = parseFloat(document.getElementById("pubFareAmount").value);
        const note = document.getElementById("pubFareNote").value.trim();

        if (!isFinite(fareRegular) || fareRegular <= 0 || fareRegular > 5000) {
          showToast("Enter a valid fare between ₱1 and ₱5,000.");
          return;
        }
        let targetCode = "";
        let targetName = "";
        if (state.publishTargetType === "barangay") {
          const brgy = state.allBarangays.find((b) => b.id === targetId);
          if (!brgy) return;
          targetCode = brgy.municipalityCode;
          targetName = `Brgy. ${brgy.name}, ${brgy.municipality}`;
        } else {
          const route = state.routes.find((r) => r.id === targetId);
          if (!route) return;
          targetCode = route.code;
          targetName = route.name;
        }

        state.driverFares.unshift({
          id: "fare_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
          targetId,
          targetCode,
          targetName,
          vehicleType,
          fareRegular,
          note,
          driverName: state.driverProfile.driverName,
          driverBodyNumber: state.driverProfile.bodyNumber,
          createdAt: new Date().toISOString()
        });
        persistDriverState();
        showToast(`Published official fare for ${targetName}`);
        render();
      };
    }

    document.querySelectorAll(".delete-fare-btn").forEach((btn) => {
      btn.onclick = () => {
        if (!state.driverProfile) return;
        state.driverFares = state.driverFares.filter((f) => f.id !== btn.dataset.fareId);
        persistDriverState();
        showToast("Removed published fare");
        render();
      };
    });

    const saniForm = document.getElementById("saniForm");
    if (saniForm) {
      saniForm.onsubmit = (e) => {
        e.preventDefault();
        const inp = document.getElementById("saniInput");
        const q = inp.value.trim();
        if (!q) return;
        state.saniMessages.push({ from: "user", text: q });
        state.saniMessages.push({ from: "bot", text: answerSani(q) });
        render();
      };
    }

    document.querySelectorAll(".sani-suggest").forEach((btn) => {
      btn.onclick = () => {
        const q = btn.textContent.trim();
        state.saniMessages.push({ from: "user", text: q });
        state.saniMessages.push({ from: "bot", text: answerSani(q) });
        render();
      };
    });
  }

  function initTheme() {
    const btn = document.getElementById("themeToggle");
    const apply = (mode) => {
      document.documentElement.setAttribute("data-theme", mode);
      if (btn) btn.textContent = mode === "dark" ? "Light" : "Dark";
      if (state.tab === "map") requestAnimationFrame(renderMapCanvas);
    };
    const stored = localStorage.getItem(STORAGE_THEME_KEY) || "light";
    apply(stored);
    if (btn) {
      btn.onclick = () => {
        const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        localStorage.setItem(STORAGE_THEME_KEY, next);
        apply(next);
      };
    }
  }

  async function boot() {
    loadLocalDriverState();
    initTheme();
    syncRouteFromPath();

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.onclick = () => navigateTab(btn.dataset.tab);
    });
    window.addEventListener("popstate", () => {
      syncRouteFromPath();
      render();
    });
    window.addEventListener("resize", () => {
      if (state.tab === "map") renderMapCanvas();
    });

    try {
      const [transitRes, brgyRes] = await Promise.all([
        fetch("/data/moryongo_data.json"),
        fetch("/data/barangays.json")
      ]);
      const transit = await transitRes.json();
      const brgy = await brgyRes.json();
      state.stops = transit.stops || [];
      state.routes = (transit.routes || []).map((r) => ({ ...r, mode: "jeepney", fareRegular: null }));
      state.municipalities = brgy.municipalities || [];
      state.allBarangays = state.municipalities.flatMap((m) => m.barangays || []);
    } catch (err) {
      showToast("Failed to load Marinduque map data");
    }
    render();
  }

  boot();
})();
