// frontend/app/dashboard/page.js
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../src/lib/supabaseClient";

const todayISO = new Date().toISOString().slice(0, 10);

export default function DashboardPage() {
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [loadingUser, setLoadingUser] = useState(true);

  const [currentInstrument, setCurrentInstrument] = useState("ES");
  const [sessionDate, setSessionDate] = useState(todayISO);
  const [tradePlan, setTradePlan] = useState("");

  // ✅ NEW: Yesterday's Value Area (YVA)
  // shape: { hva, lva, poc, source, locked, computed_at }
  const [yesterdayValueArea, setYesterdayValueArea] = useState(null);

  const [normalValueAreas, setNormalValueAreas] = useState([]);
  const [compositeValueAreas, setCompositeValueAreas] = useState([]);
  const [biggerTimeframeLevels, setBiggerTimeframeLevels] = useState([]); // used as "Levels"
  const [zones, setZones] = useState([]);

  const [saveStatus, setSaveStatus] = useState("All changes saved.");

  // archive modal
  const [archiveLabel, setArchiveLabel] = useState("");
  const [showArchivePrompt, setShowArchivePrompt] = useState(false);

  // archived sessions modal
  const [showArchivedModal, setShowArchivedModal] = useState(false);
  const [archivedSessions, setArchivedSessions] = useState([]);
  const [loadingArchived, setLoadingArchived] = useState(false);

  const saveTimeoutRef = useRef(null);
  const isInitialLoadRef = useRef(false);

  // AUTH GUARD
  useEffect(() => {
    let cancelled = false;

    async function loadUser() {
      setLoadingUser(true);
      const { data, error } = await supabase.auth.getUser();

      if (cancelled) return;

      if (error || !data?.user) {
        router.push("/login");
        return;
      }

      setUser(data.user);
      setLoadingUser(false);
      isInitialLoadRef.current = true;
    }

    loadUser();

    return () => {
      cancelled = true;
    };
  }, [router]);

  const buildPayload = () => {
    if (!user) return null;
    return {
      userId: user.id,
      instrument: currentInstrument,
      sessionDate,
      yesterdayValueArea, // ✅ NEW
      normalValueAreas,
      compositeValueAreas,
      biggerTimeframeLevels,
      zones,
      tradePlan,
    };
  };

  const saveSession = async () => {
    const payload = buildPayload();
    if (!payload) {
      setSaveStatus("Not logged in.");
      return;
    }

    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        console.error("Failed to save session:", await res.text());
        setSaveStatus("Save error.");
        return;
      }

      setSaveStatus("All changes saved.");
    } catch (err) {
      console.error("Save session error:", err);
      setSaveStatus("Save error.");
    }
  };

  const loadSession = async (instrument, date) => {
    if (!user) return;

    try {
      const params = new URLSearchParams({
        userId: user.id,
        instrument,
        sessionDate: date,
      });

      const res = await fetch(`/api/session?${params.toString()}`, {
        method: "GET",
      });

      if (!res.ok) {
        console.error("Failed to load session:", await res.text());
        return;
      }

      const json = await res.json();
      const session = json.session;

      if (!session) {
        setYesterdayValueArea(null); // ✅ NEW reset
        setNormalValueAreas([]);
        setCompositeValueAreas([]);
        setBiggerTimeframeLevels([]);
        setZones([]);
        setTradePlan("");
        return;
      }

      // ✅ NEW: load yva
      setYesterdayValueArea(session.yesterday_value_area || null);

      setNormalValueAreas(session.normal_value_areas || []);
      setCompositeValueAreas(session.composite_value_areas || []);
      setBiggerTimeframeLevels(session.bigger_timeframe_levels || []);
      setZones(session.zones || []);
      setTradePlan(session.trade_plan || "");
    } catch (err) {
      console.error("Load session error:", err);
    }
  };

  const scheduleAutoSave = () => {
    setSaveStatus("Saving...");
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      saveSession();
    }, 800);
  };

  useEffect(() => {
    if (!user || !isInitialLoadRef.current) return;
    isInitialLoadRef.current = false;
    loadSession(currentInstrument, sessionDate);
  }, [user, currentInstrument, sessionDate]);

  const handleInstrumentChange = async (e) => {
    const newInstrument = e.target.value;
    await saveSession();
    setCurrentInstrument(newInstrument);
    setSaveStatus("All changes saved.");
    loadSession(newInstrument, sessionDate);
  };

  const handleSessionDateChange = async (e) => {
    const newDate = e.target.value || todayISO;
    await saveSession();
    setSessionDate(newDate);
    setSaveStatus("All changes saved.");
    loadSession(currentInstrument, newDate);
  };

  // ✅ NEW: YVA helpers
  const addYesterdayValueArea = () => {
    setYesterdayValueArea((prev) =>
      prev ?? {
        hva: "",
        lva: "",
        poc: "",
        source: "manual",
        locked: false,
        computed_at: null,
      }
    );
    scheduleAutoSave();
  };

  const updateYesterdayValueArea = (field, value) => {
    setYesterdayValueArea((prev) => ({
      ...(prev ?? {
        hva: "",
        lva: "",
        poc: "",
        source: "manual",
        locked: false,
        computed_at: null,
      }),
      [field]: value,
      source: "manual",
    }));
    scheduleAutoSave();
  };

  const removeYesterdayValueArea = () => {
    setYesterdayValueArea(null);
    scheduleAutoSave();
  };

  // VALUE AREAS (normal + composite)
  const addNormalValueArea = () => {
    setNormalValueAreas((prev) => [...prev, { hva: "", lva: "", poc: "" }]);
    scheduleAutoSave();
  };

  const updateNormalValueArea = (index, field, value) => {
    setNormalValueAreas((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
    scheduleAutoSave();
  };

  const removeNormalValueArea = (index) => {
    setNormalValueAreas((prev) => prev.filter((_, i) => i !== index));
    scheduleAutoSave();
  };

  const addCompositeValueArea = () => {
    setCompositeValueAreas((prev) => [
      ...prev,
      { chva: "", clva: "", cpoc: "" },
    ]);
    scheduleAutoSave();
  };

  const updateCompositeValueArea = (index, field, value) => {
    setCompositeValueAreas((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
    scheduleAutoSave();
  };

  const removeCompositeValueArea = (index) => {
    setCompositeValueAreas((prev) => prev.filter((_, i) => i !== index));
    scheduleAutoSave();
  };

  // LEVELS (named price levels - reused biggerTimeframeLevels)
  const addBiggerTimeframeLevel = () => {
    setBiggerTimeframeLevels((prev) => [
      ...prev,
      { name: "", price: "", timeframe: "1H" },
    ]);
    scheduleAutoSave();
  };

  const updateBiggerTimeframeLevel = (index, field, value) => {
    setBiggerTimeframeLevels((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
    scheduleAutoSave();
  };

  const removeBiggerTimeframeLevel = (index) => {
    setBiggerTimeframeLevels((prev) => prev.filter((_, i) => i !== index));
    scheduleAutoSave();
  };

  // ZONES
  const addZone = () => {
    setZones((prev) => [
      ...prev,
      {
        type: "Supply", // Supply | Demand | Zone | Anomaly
        name: "",
        top: "",
        bottom: "",
        timeframe: "15M",
      },
    ]);
    scheduleAutoSave();
  };

  const updateZone = (index, field, value) => {
    setZones((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
    scheduleAutoSave();
  };

  const removeZone = (index) => {
    setZones((prev) => prev.filter((_, i) => i !== index));
    scheduleAutoSave();
  };

  const handleTradePlanChange = (e) => {
    setTradePlan(e.target.value);
    scheduleAutoSave();
  };

  // ARCHIVE: prompt + call API
  const handleArchiveClick = () => {
    setArchiveLabel("");
    setShowArchivePrompt(true);
  };

  const confirmArchive = async () => {
    if (!user) {
      alert("You must be logged in to archive a session.");
      return;
    }

    const label = archiveLabel.trim();
    if (!label) {
      alert("Please enter a name for this archived session.");
      return;
    }

    try {
      const payload = buildPayload();
      if (!payload) {
        alert("No session payload to archive.");
        return;
      }

      const res = await fetch("/api/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          label,
        }),
      });

      const json = await res.json();
      console.log("Archive response:", res.status, json);

      if (!res.ok || !json.ok) {
        alert(json.error || "Failed to archive session.");
        return;
      }

      alert(`Session archived as: "${label}"`);
      setShowArchivePrompt(false);
    } catch (err) {
      console.error("Archive error:", err);
      alert("Unexpected error while archiving. Check console.");
    }
  };

  const cancelArchive = () => {
    setShowArchivePrompt(false);
    setArchiveLabel("");
  };

  // LOAD ARCHIVED SESSIONS LIST
  const handleOpenArchivedClick = async () => {
    if (!user) {
      alert("You must be logged in to view archived sessions.");
      return;
    }

    setShowArchivedModal(true);
    setLoadingArchived(true);
    setArchivedSessions([]);

    try {
      const params = new URLSearchParams({
        userId: user.id,
        instrument: currentInstrument,
      });

      const res = await fetch(`/api/archive?${params.toString()}`, {
        method: "GET",
      });

      const json = await res.json();
      console.log("Archived list response:", res.status, json);

      if (!res.ok || !json.ok) {
        alert(json.error || "Failed to load archived sessions.");
        setLoadingArchived(false);
        return;
      }

      setArchivedSessions(json.archived || []);
      setLoadingArchived(false);
    } catch (err) {
      console.error("Load archived sessions error:", err);
      setLoadingArchived(false);
      alert("Unexpected error loading archived sessions. Check console.");
    }
  };

  const closeArchivedModal = () => {
    setShowArchivedModal(false);
  };

  const handleRestoreArchived = async (archived) => {
    try {
      const { instrument, session_date, snapshot } = archived;

      if (!snapshot) {
        alert("No snapshot found on this archived row.");
        return;
      }

      setCurrentInstrument(instrument);
      setSessionDate(session_date);

      // ✅ handle both keys (old/new) to be safe
      setYesterdayValueArea(
        snapshot.yesterdayValueArea ||
          snapshot.yesterday_value_area ||
          null
      );

      setNormalValueAreas(
        snapshot.normalValueAreas ||
          snapshot.normal_value_areas ||
          []
      );
      setCompositeValueAreas(
        snapshot.compositeValueAreas ||
          snapshot.composite_value_areas ||
          []
      );
      setBiggerTimeframeLevels(
        snapshot.biggerTimeframeLevels ||
          snapshot.bigger_timeframe_levels ||
          []
      );
      setZones(snapshot.zones || []);
      setTradePlan(snapshot.tradePlan || snapshot.trade_plan || "");

      setShowArchivedModal(false);
      setSaveStatus("Loaded archived snapshot (not yet re-saved).");
    } catch (err) {
      console.error("Restore archived error:", err);
      alert("Failed to restore archived session.");
    }
  };

  // Test live price (using fake or future real service)
  const handleTestLivePriceClick = async () => {
    try {
      const res = await fetch(
        `/api/price?instrument=${encodeURIComponent(currentInstrument)}`,
        { method: "GET" }
      );

      const json = await res.json();
      console.log("Live price test response:", res.status, json);

      if (!res.ok || !json.ok) {
        alert(`Error fetching live price:\n${json.error || "Request failed."}`);
        return;
      }

      alert(`Live price for ${json.instrument}:\n\n${json.price}`);
    } catch (err) {
      console.error("Test live price error:", err);
      alert("Unexpected error fetching price. Check console.");
    }
  };

  const handleDownloadPdfClick = async () => {
    if (!user) {
      alert("You must be logged in to download a PDF.");
      return;
    }

    try {
      const params = new URLSearchParams({
        userId: user.id,
        instrument: currentInstrument,
        sessionDate,
      });

      const res = await fetch(`/api/pdf?${params.toString()}`, {
        method: "GET",
      });

      if (!res.ok) {
        const text = await res.text();
        console.error("PDF error:", text);
        alert("Failed to generate PDF. Check console.");
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);

      const a = document.createElement("a");
      a.href = url;
      a.download = `trade-thesis-${currentInstrument}-${sessionDate}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("PDF download error:", err);
      alert("Unexpected error generating PDF. Check console.");
    }
  };

  if (loadingUser) {
    return (
      <div className="app-shell" style={{ maxWidth: 600, margin: "40px auto" }}>
        <p style={{ color: "#e5e7eb", fontSize: "0.9rem" }}>
          Checking authentication...
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="app-shell">
        <header>
          <div className="title-block">
            <h1>Trade Thesis Alert System</h1>
            <p>
              Pre-load your value areas, key levels, and zones. Backend + Gemini
              will handle alerts and narrative later.
            </p>
          </div>
          <div className="tag">INTRADAY PLAN</div>
        </header>

        <div className="instrument-row">
          <label htmlFor="instrumentSelect">INSTRUMENT</label>
          <div className="instrument-select">
            <span>Futures</span>
            <select
              id="instrumentSelect"
              value={currentInstrument}
              onChange={handleInstrumentChange}
            >
              <option value="ES">ES (S&amp;P 500)</option>
              <option value="NQ">NQ (Nasdaq)</option>
              <option value="YM">YM (Dow)</option>
              <option value="RTY">RTY (Russell)</option>
              <option value="CL">CL (Crude Oil)</option>
              <option value="GC">GC (Gold)</option>
            </select>
          </div>
        </div>

        <main>
          {/* VALUE AREAS PANEL */}
          <section className="panel">
            <div className="panel-inner">
              <div className="panel-header">
                <h2>VALUE AREAS</h2>
                <span>Normal &amp; Composite</span>
              </div>
              <p className="hint">
                Define your HVA/LVA/POC and composite CHVA/CLVA/CPOC for the
                session. Keep Yesterday&apos;s Value Area separate.
              </p>

              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={addNormalValueArea}
                >
                  <span className="icon">＋</span> Add Value Area
                </button>

                <button type="button" className="btn" onClick={addCompositeValueArea}>
                  <span className="icon">＋</span> Add Composite Value Area
                </button>

                {/* ✅ NEW */}
                <button type="button" className="btn" onClick={addYesterdayValueArea}>
                  <span className="icon">＋</span> Add Yesterday&apos;s Value Area
                </button>
              </div>

              <div className="levels-grid">
                {/* ✅ NEW: Yesterday VA card */}
                {yesterdayValueArea && (
                  <div className="card" key="yva">
                    <div className="card-header">
                      <div>
                        <div className="card-title">Yesterday&apos;s Value Area</div>
                        <div className="card-sub">YHVA · YLVA · YPOC</div>
                      </div>
                      <button
                        type="button"
                        className="remove-btn"
                        onClick={removeYesterdayValueArea}
                      >
                        Remove
                      </button>
                    </div>

                    <div className="inputs-row">
                      <div className="field">
                        <label>YHVA</label>
                        <input
                          type="number"
                          step="0.25"
                          placeholder="e.g. 5234.75"
                          value={yesterdayValueArea.hva ?? ""}
                          disabled={!!yesterdayValueArea.locked}
                          onChange={(e) => updateYesterdayValueArea("hva", e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label>YLVA</label>
                        <input
                          type="number"
                          step="0.25"
                          placeholder="e.g. 5208.25"
                          value={yesterdayValueArea.lva ?? ""}
                          disabled={!!yesterdayValueArea.locked}
                          onChange={(e) => updateYesterdayValueArea("lva", e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label>YPOC</label>
                        <input
                          type="number"
                          step="0.25"
                          placeholder="e.g. 5221.50"
                          value={yesterdayValueArea.poc ?? ""}
                          disabled={!!yesterdayValueArea.locked}
                          onChange={(e) => updateYesterdayValueArea("poc", e.target.value)}
                        />
                      </div>
                    </div>

                    <div style={{ marginTop: 6, fontSize: "0.75rem", color: "#9ca3af" }}>
                      Source: {yesterdayValueArea.source || "manual"}
                      {yesterdayValueArea.computed_at
                        ? ` · computed_at: ${yesterdayValueArea.computed_at}`
                        : ""}
                    </div>
                  </div>
                )}

                {normalValueAreas.map((nva, idx) => (
                  <div className="card" key={`nva-${idx}`}>
                    <div className="card-header">
                      <div>
                        <div className="card-title">Value Area</div>
                        <div className="card-sub">HVA · LVA · POC</div>
                      </div>
                      <button
                        type="button"
                        className="remove-btn"
                        onClick={() => removeNormalValueArea(idx)}
                      >
                        Remove
                      </button>
                    </div>
                    <div className="inputs-row">
                      <div className="field">
                        <label>HVA</label>
                        <input
                          type="number"
                          step="0.25"
                          placeholder="e.g. 5234.75"
                          value={nva.hva ?? ""}
                          onChange={(e) =>
                            updateNormalValueArea(idx, "hva", e.target.value)
                          }
                        />
                      </div>
                      <div className="field">
                        <label>LVA</label>
                        <input
                          type="number"
                          step="0.25"
                          placeholder="e.g. 5208.25"
                          value={nva.lva ?? ""}
                          onChange={(e) =>
                            updateNormalValueArea(idx, "lva", e.target.value)
                          }
                        />
                      </div>
                      <div className="field">
                        <label>POC</label>
                        <input
                          type="number"
                          step="0.25"
                          placeholder="e.g. 5221.50"
                          value={nva.poc ?? ""}
                          onChange={(e) =>
                            updateNormalValueArea(idx, "poc", e.target.value)
                          }
                        />
                      </div>
                    </div>
                  </div>
                ))}

                {compositeValueAreas.map((cva, idx) => (
                  <div className="card" key={`cva-${idx}`}>
                    <div className="card-header">
                      <div>
                        <div className="card-title">Composite Value Area</div>
                        <div className="card-sub">CHVA · CLVA · CPOC</div>
                      </div>
                      <button
                        type="button"
                        className="remove-btn"
                        onClick={() => removeCompositeValueArea(idx)}
                      >
                        Remove
                      </button>
                    </div>
                    <div className="inputs-row">
                      <div className="field">
                        <label>CHVA</label>
                        <input
                          type="number"
                          step="0.25"
                          placeholder="e.g. 5250.00"
                          value={cva.chva ?? ""}
                          onChange={(e) =>
                            updateCompositeValueArea(idx, "chva", e.target.value)
                          }
                        />
                      </div>
                      <div className="field">
                        <label>CLVA</label>
                        <input
                          type="number"
                          step="0.25"
                          placeholder="e.g. 5185.25"
                          value={cva.clva ?? ""}
                          onChange={(e) =>
                            updateCompositeValueArea(idx, "clva", e.target.value)
                          }
                        />
                      </div>
                      <div className="field">
                        <label>CPOC</label>
                        <input
                          type="number"
                          step="0.25"
                          placeholder="e.g. 5218.75"
                          value={cva.cpoc ?? ""}
                          onChange={(e) =>
                            updateCompositeValueArea(idx, "cpoc", e.target.value)
                          }
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* LEVELS PANEL (Zones + Levels) */}
          <section className="panel">
            <div className="panel-inner">
              <div className="panel-header">
                <h2>LEVELS</h2>
                <span>Zones &amp; Price Levels</span>
              </div>
              <p className="hint">
                Define zones (ranges) and single-price levels tied to specific
                timeframes.
              </p>
              <div className="btn-row">
                <button type="button" className="btn btn-primary" onClick={addZone}>
                  <span className="icon">＋</span> Add Zone
                </button>
                <button type="button" className="btn" onClick={addBiggerTimeframeLevel}>
                  <span className="icon">＋</span> Add Level
                </button>
              </div>

              <div className="levels-grid">
                {/* ZONES */}
                {zones.map((z, idx) => (
                  <div className="card" key={`zone-${idx}`}>
                    <div className="card-header">
                      <div>
                        <div className="card-title">Zone</div>
                        <div className="card-sub">
                          Type · Name · Top/Bottom · Timeframe
                        </div>
                      </div>
                      <button
                        type="button"
                        className="remove-btn"
                        onClick={() => removeZone(idx)}
                      >
                        Remove
                      </button>
                    </div>
                    <div className="inputs-row">
                      <div className="field">
                        <label>Type</label>
                        <select
                          value={z.type ?? "Supply"}
                          onChange={(e) => updateZone(idx, "type", e.target.value)}
                        >
                          <option value="Supply">Supply</option>
                          <option value="Demand">Demand</option>
                          <option value="Zone">Zone</option>
                          <option value="Anomaly">Anomaly</option>
                        </select>
                      </div>
                      <div className="field">
                        <label>Name of Zone</label>
                        <input
                          type="text"
                          placeholder="e.g. Morning Star Doji"
                          value={z.name ?? ""}
                          onChange={(e) => updateZone(idx, "name", e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="inputs-row">
                      <div className="field">
                        <label>Top of Zone</label>
                        <input
                          type="number"
                          step="0.25"
                          placeholder="e.g. 5260.00"
                          value={z.top ?? ""}
                          onChange={(e) => updateZone(idx, "top", e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label>Bottom of Zone</label>
                        <input
                          type="number"
                          step="0.25"
                          placeholder="e.g. 5248.50"
                          value={z.bottom ?? ""}
                          onChange={(e) => updateZone(idx, "bottom", e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label>Timeframe</label>
                        <select
                          value={z.timeframe ?? "15M"}
                          onChange={(e) => updateZone(idx, "timeframe", e.target.value)}
                        >
                          <option value="5M">5 min</option>
                          <option value="15M">15 min</option>
                          <option value="30M">30 min</option>
                          <option value="1H">1 hr</option>
                          <option value="4H">4 hr</option>
                          <option value="1D">1 Day</option>
                          <option value="1W">1 Week</option>
                        </select>
                      </div>
                    </div>
                  </div>
                ))}

                {/* LEVELS (single-price) */}
                {biggerTimeframeLevels.map((lvl, idx) => (
                  <div className="card" key={`btl-${idx}`}>
                    <div className="card-header">
                      <div>
                        <div className="card-title">Level</div>
                        <div className="card-sub">Name · Price · Timeframe</div>
                      </div>
                      <button
                        type="button"
                        className="remove-btn"
                        onClick={() => removeBiggerTimeframeLevel(idx)}
                      >
                        Remove
                      </button>
                    </div>
                    <div className="inputs-row">
                      <div className="field">
                        <label>Name of Level</label>
                        <input
                          type="text"
                          placeholder="e.g. Weekly High, Monthly POC"
                          value={lvl.name ?? ""}
                          onChange={(e) =>
                            updateBiggerTimeframeLevel(idx, "name", e.target.value)
                          }
                        />
                      </div>
                    </div>
                    <div className="inputs-row two">
                      <div className="field">
                        <label>Price of Level</label>
                        <input
                          type="number"
                          step="0.25"
                          placeholder="e.g. 5300.00"
                          value={lvl.price ?? ""}
                          onChange={(e) =>
                            updateBiggerTimeframeLevel(idx, "price", e.target.value)
                          }
                        />
                      </div>
                      <div className="field">
                        <label>Timeframe</label>
                        <select
                          value={lvl.timeframe ?? "1H"}
                          onChange={(e) =>
                            updateBiggerTimeframeLevel(idx, "timeframe", e.target.value)
                          }
                        >
                          <option value="5M">5 min</option>
                          <option value="15M">15 min</option>
                          <option value="30M">30 min</option>
                          <option value="1H">1 hr</option>
                          <option value="4H">4 hr</option>
                          <option value="1D">1 Day</option>
                          <option value="1W">1 Week</option>
                        </select>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <p className="supply-note">
                Later, Gemini can generate messages like "just hit supply", "tapped
                50% of demand", or "retested weekly level" using these zones and
                levels plus your trade plan.
              </p>
            </div>
          </section>
        </main>

        {/* TRADE PLAN */}
        <section className="panel trade-plan-wrapper">
          <div className="panel-inner">
            <div className="panel-header">
              <h2>TRADE PLAN / HYPO</h2>
              <span>Detailed narrative for Gemini</span>
            </div>
            <p className="hint">
              Write your main idea(s) for the day: bias, key scenarios, what you
              expect from bigger timeframe, context like volume, news, etc.
              Autosave will keep this synced as you type.
            </p>
            <div className="field">
              <label htmlFor="tradePlan">Trade Plan / Hypo</label>
              <textarea
                id="tradePlan"
                placeholder="Example: If price holds above yesterday's value and breaks above the composite high, I'm looking for continuation in line with the weekly uptrend..."
                value={tradePlan}
                onChange={handleTradePlanChange}
              />
            </div>
            <div className="status-text">{saveStatus}</div>
          </div>
        </section>

        {/* SAVE & ARCHIVE / EXPORT */}
        <section className="save-panel">
          <div className="panel">
            <div className="panel-inner">
              <div className="panel-header">
                <h2>SAVE / ARCHIVE</h2>
                <span>Name &amp; store this session</span>
              </div>
              <p className="hint">
                At the end of the day, give this session a label so the backend
                can archive it and tie it to a PDF.
              </p>
              <div className="field">
                <label htmlFor="sessionDate">Session Date</label>
                <input
                  id="sessionDate"
                  type="date"
                  value={sessionDate}
                  onChange={handleSessionDateChange}
                />
              </div>
              <div className="field">
                <label htmlFor="sessionLabel">Session Name</label>
                <input
                  id="sessionLabel"
                  type="text"
                  placeholder="e.g. FOMC Trend Day, Failed Auction Short"
                  value={archiveLabel}
                  onChange={(e) => setArchiveLabel(e.target.value)}
                />
              </div>
              <p className="save-hint">
                This field is used when you archive the session. Your intraday
                edits are auto-saved as you go.
              </p>
            </div>
          </div>

          <div className="panel">
            <div className="panel-inner">
              <div className="panel-header">
                <h2>EXPORT</h2>
                <span>Database &amp; PDF</span>
              </div>
              <p className="hint">
                Archive saves a snapshot into an archived_sessions table. PDF
                will export the current working config.
              </p>
              <div className="save-actions-row">
                <button type="button" className="btn btn-primary" onClick={handleArchiveClick}>
                  <span className="icon">💾</span> Archive Session
                </button>
                <button type="button" className="btn" onClick={handleDownloadPdfClick}>
                  <span className="icon">📄</span> Download PDF
                </button>
                <button type="button" className="btn" onClick={handleOpenArchivedClick}>
                  <span className="icon">📂</span> Open Archived Day
                </button>
                <button type="button" className="btn" onClick={handleTestLivePriceClick}>
                  <span className="icon">⚡</span> Test Live Price
                </button>
              </div>
              <p className="save-hint">
                Backend responsibilities: • copy today’s working config into
                history under this label, • reset “current” sessions at 23:59, •
                generate PDFs on demand, • eventually run a live watcher for
                alerts.
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* ARCHIVE LABEL PROMPT (small overlay) */}
      {showArchivePrompt && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15,23,42,0.85)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 40,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 420,
              backgroundColor: "#020617",
              borderRadius: 16,
              border: "1px solid rgba(148,163,184,0.7)",
              padding: 18,
              boxShadow: "0 18px 60px rgba(15,23,42,0.95)",
            }}
          >
            <h3
              style={{
                fontSize: "1.05rem",
                fontWeight: 600,
                marginBottom: 8,
                color: "#e5e7eb",
              }}
            >
              Archive Session
            </h3>
            <p
              style={{
                fontSize: "0.85rem",
                color: "#9ca3af",
                marginBottom: 10,
              }}
            >
              Give this archived session a clear name. This label will be shown
              when you open archived days later.
            </p>
            <div className="field" style={{ marginBottom: 10 }}>
              <label htmlFor="archiveLabel">Archive Name</label>
              <input
                id="archiveLabel"
                type="text"
                placeholder="e.g. CPI Trend Up, Double Distribution Short"
                value={archiveLabel}
                onChange={(e) => setArchiveLabel(e.target.value)}
              />
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 8,
                marginTop: 6,
              }}
            >
              <button
                type="button"
                className="btn"
                style={{ paddingInline: 14 }}
                onClick={cancelArchive}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ paddingInline: 14 }}
                onClick={confirmArchive}
              >
                Confirm Archive
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ARCHIVED SESSIONS MODAL */}
      {showArchivedModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15,23,42,0.85)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 30,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 640,
              maxHeight: "80vh",
              backgroundColor: "#020617",
              borderRadius: 18,
              border: "1px solid rgba(148,163,184,0.7)",
              padding: 18,
              boxShadow: "0 18px 60px rgba(15,23,42,0.95)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 10,
                gap: 8,
              }}
            >
              <div>
                <h3
                  style={{
                    fontSize: "1.1rem",
                    fontWeight: 600,
                    color: "#e5e7eb",
                  }}
                >
                  Archived Sessions
                </h3>
                <p
                  style={{
                    fontSize: "0.85rem",
                    color: "#9ca3af",
                    marginTop: 2,
                  }}
                >
                  Instrument: {currentInstrument}. Scroll to pick a day to
                  restore into the working dashboard.
                </p>
              </div>
              <button
                type="button"
                className="remove-btn"
                onClick={closeArchivedModal}
              >
                Close
              </button>
            </div>

            <div
              style={{
                flex: 1,
                overflowY: "auto",
                paddingRight: 4,
                marginTop: 6,
              }}
            >
              {loadingArchived ? (
                <p style={{ color: "#e5e7eb", fontSize: "0.9rem" }}>
                  Loading archived sessions...
                </p>
              ) : archivedSessions.length === 0 ? (
                <p style={{ color: "#9ca3af", fontSize: "0.85rem" }}>
                  No archived sessions found for this instrument yet.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {archivedSessions.map((row) => (
                    <div
                      key={row.id}
                      style={{
                        borderRadius: 12,
                        border: "1px solid rgba(55,65,81,0.9)",
                        padding: 10,
                        background:
                          "radial-gradient(circle at top left, rgba(251,146,60,0.06), transparent 55%), #020617",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <div>
                        <div
                          style={{
                            fontSize: "0.9rem",
                            fontWeight: 500,
                            color: "#e5e7eb",
                          }}
                        >
                          {row.label || "(No name)"}
                        </div>
                        <div
                          style={{
                            fontSize: "0.8rem",
                            color: "#9ca3af",
                            marginTop: 2,
                          }}
                        >
                          Date: {row.session_date}
                        </div>
                        <div
                          style={{
                            fontSize: "0.78rem",
                            color: "#6b7280",
                            marginTop: 2,
                          }}
                        >
                          Created:{" "}
                          {row.created_at
                            ? new Date(row.created_at).toLocaleString()
                            : "Unknown"}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn"
                        style={{ whiteSpace: "nowrap" }}
                        onClick={() => handleRestoreArchived(row)}
                      >
                        <span className="icon">↩</span> Load Snapshot
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
