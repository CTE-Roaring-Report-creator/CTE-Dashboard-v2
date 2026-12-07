import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  Monitor, ChevronLeft, ChevronRight, ChevronDown, Download, Upload, AlertTriangle,
  Check, Plus, Trash2, Copy, Clock,
} from "lucide-react";
import QRCode from "qrcode";
import {
  getSyncConfig, loadCalendarConfig, loadMapping, loadSubDays, loadDisplaySettings, saveDisplaySettings,
  loadRoarLinks, saveRoarWeek, loadDaySchedules, saveDaySchedule, saveDaySchedules, onLocalChange,
} from "./driveStorage";
import {
  buildWeekExport, weekdaysOf, localDateStr, agendaLines, DISPLAY_CLASSES, DEFAULT_STANDING_AGENDA,
} from "./displayExport";
import {
  withDefaults, scheduleFor, convertDisplayBackup, SCHEDULE_NAMES, SPECIAL_CLASSES, TONES,
  DONE_LEVELS, DAY_NAMES, DISPLAY_CLASS_ALIAS,
} from "./displayDefaults";

// ─── STYLE ───────────────────────────────────────────────────────────────────

const D = {
  bg0: "#0f1117", bg1: "#161b27", bg2: "#1e2436", bg3: "#252b40",
  border0: "#1e2436", border1: "#2a3050", border2: "#3a4468",
  text0: "#f0ede8", text1: "#9ca3b8", text2: "#5a6380",
  blue: "#1a56c4", blueText: "#6ea0ff", amber: "#f59e0b", green: "#22c55e", red: "#f87171",
};

const btn = {
  display: "inline-flex", alignItems: "center", gap: 7,
  padding: "7px 14px", borderRadius: 8, fontSize: 13, fontWeight: 500,
  border: `1.5px solid ${D.border1}`, cursor: "pointer",
  background: D.bg2, color: D.text1, fontFamily: "inherit", whiteSpace: "nowrap",
};
const btnPrimary = { ...btn, background: D.blue, borderColor: D.blue, color: "white", fontWeight: 600 };
const btnDanger = { ...btn, color: D.red, borderColor: "#5a2a2a" };
const input = {
  width: "100%", boxSizing: "border-box", padding: "8px 10px",
  border: `1.5px solid ${D.border1}`, borderRadius: 8, fontSize: 13,
  background: D.bg3, color: D.text0, outline: "none", fontFamily: "inherit",
};
const label = { display: "flex", flexDirection: "column", gap: 5, fontSize: 12, color: D.text1, minWidth: 0 };
const grid = (min = 220) => ({ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, gap: 12 });
const sectionHead = { fontSize: 11, fontWeight: 700, color: D.text2, letterSpacing: "0.06em", textTransform: "uppercase" };

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const COURSE_IDS = ["intro-tech", "digital-innovation", "media-a", "media-b"];

// ─── DATE HELPERS ────────────────────────────────────────────────────────────

function parseLocal(ds) { const [y, m, d] = ds.split("-").map(Number); return new Date(y, m - 1, d); }
function mondayOf(d) {
  const m = new Date(d); m.setHours(0, 0, 0, 0);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return localDateStr(m);
}
function addWeeks(mondayStr, n) { const d = parseLocal(mondayStr); d.setDate(d.getDate() + 7 * n); return localDateStr(d); }
/** On a weekend, the week you're planning is next week. */
function planningMonday(now = new Date()) {
  const w = now.getDay();
  return w === 0 || w === 6 ? addWeeks(mondayOf(now), 1) : mondayOf(now);
}
const shortDate = ds => { const d = parseLocal(ds); return `${MONTHS[d.getMonth()]} ${d.getDate()}`; };

// ─── PATH HELPERS (edit one field of the nested settings) ────────────────────

function setPath(obj, path, value) {
  const out = JSON.parse(JSON.stringify(obj));
  const keys = path.split(".");
  let cur = out;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    if (cur[k] === undefined || cur[k] === null) cur[k] = /^\d+$/.test(keys[i + 1]) && Array.isArray(cur) ? [] : {};
    cur = cur[k];
  }
  cur[keys[keys.length - 1]] = value;
  return out;
}
function getPath(obj, path) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

const cleanUrl = s => String(s || "").replace(/\s+/g, "");
const looksLikeLink = s => !s || /^https:\/\/\S+$/i.test(s);

// ─── SMALL FIELD COMPONENTS ──────────────────────────────────────────────────

function Field({ title, hint, children, style }) {
  return (
    <label style={{ ...label, ...style }}>
      <span>{title}</span>
      {children}
      {hint && <span style={{ fontSize: 11, color: D.text2, lineHeight: 1.5 }}>{hint}</span>}
    </label>
  );
}

function Text({ v, set, path, title, hint, placeholder, type = "text", clean }) {
  const val = getPath(v, path) ?? "";
  return (
    <Field title={title} hint={hint}>
      <input type={type} value={val} placeholder={placeholder}
        onChange={e => set(path, clean ? clean(e.target.value) : e.target.value)}
        style={{ ...input, ...(type === "color" ? { padding: 2, height: 36 } : {}) }} />
    </Field>
  );
}

function Area({ v, set, path, title, hint, placeholder, rows = 3 }) {
  return (
    <Field title={title} hint={hint}>
      <textarea rows={rows} value={getPath(v, path) ?? ""} placeholder={placeholder}
        onChange={e => set(path, e.target.value)}
        style={{ ...input, resize: "vertical", lineHeight: 1.5 }} />
    </Field>
  );
}

function Num({ v, set, path, title, hint, min, max }) {
  return (
    <Field title={title} hint={hint}>
      <input type="number" min={min} max={max} value={getPath(v, path) ?? ""}
        onChange={e => set(path, e.target.value === "" ? "" : Number(e.target.value))}
        style={{ ...input, maxWidth: 140 }} />
    </Field>
  );
}

function Check2({ v, set, path, title }) {
  return (
    <label style={{ display: "flex", gap: 9, alignItems: "flex-start", fontSize: 13, color: D.text0, cursor: "pointer", lineHeight: 1.4 }}>
      <input type="checkbox" checked={!!getPath(v, path)} onChange={e => set(path, e.target.checked)}
        style={{ marginTop: 2, width: 16, height: 16, accentColor: D.blue }} />
      <span>{title}</span>
    </label>
  );
}

function Select({ v, set, path, title, hint, options, numeric }) {
  return (
    <Field title={title} hint={hint}>
      <select value={String(getPath(v, path) ?? "")}
        onChange={e => set(path, numeric ? Number(e.target.value) : e.target.value)} style={input}>
        {options.map(([val, text]) => <option key={val} value={String(val)}>{text}</option>)}
      </select>
    </Field>
  );
}

function Card({ title, sub, children, right }) {
  return (
    <div style={{ borderRadius: 12, border: `1.5px solid ${D.border1}`, background: D.bg1, overflow: "hidden" }}>
      {(title || right) && (
        <div style={{ padding: "12px 18px", borderBottom: `1px solid ${D.border0}`, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 180 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: D.text0 }}>{title}</div>
            {sub && <div style={{ fontSize: 12, color: D.text2, marginTop: 2, lineHeight: 1.5 }}>{sub}</div>}
          </div>
          {right}
        </div>
      )}
      <div style={{ padding: "14px 18px", display: "flex", flexDirection: "column", gap: 14 }}>{children}</div>
    </div>
  );
}

function Fold({ id, open, onToggle, title, sub, children }) {
  return (
    <div style={{ borderRadius: 12, border: `1.5px solid ${D.border1}`, background: D.bg1, overflow: "hidden" }}>
      <button type="button" onClick={() => onToggle(id)} aria-expanded={open} style={{
        width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "13px 18px",
        background: "none", border: "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left",
      }}>
        <ChevronDown size={16} color={D.text1} style={{ transform: open ? "none" : "rotate(-90deg)", transition: "transform .15s" }} />
        <span style={{ flex: 1 }}>
          <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: D.text0 }}>{title}</span>
          {sub && <span style={{ display: "block", fontSize: 12, color: D.text2, marginTop: 2 }}>{sub}</span>}
        </span>
      </button>
      {open && <div style={{ padding: "4px 18px 18px", display: "flex", flexDirection: "column", gap: 14 }}>{children}</div>}
    </div>
  );
}

function Chip({ kind, children }) {
  const c = kind === "ok" ? D.green : kind === "warn" ? D.amber : D.text1;
  return (
    <div style={{
      display: "inline-flex", alignItems: "center", gap: 7, padding: "6px 12px", borderRadius: 999,
      border: `1.5px solid ${c}55`, background: `${c}14`, color: c, fontSize: 12, fontWeight: 600,
    }}>
      {kind === "ok" ? <Check size={13} /> : kind === "warn" ? <AlertTriangle size={13} /> : <Clock size={13} />}
      {children}
    </div>
  );
}

// ─── MAIN ────────────────────────────────────────────────────────────────────

export default function DisplayTab({ isActive, curricula }) {
  const [loaded, setLoaded] = useState(false);
  const [calendarConfig, setCalendarConfig] = useState(null);
  const [mappings, setMappings] = useState({});
  const [subDays, setSubDays] = useState({});
  const [ds, setDs] = useState({ agendas: {} });           // the whole display-settings file
  const [roar, setRoar] = useState({});
  const [daySched, setDaySched] = useState({});
  const [monday, setMonday] = useState(() => planningMonday());
  const [open, setOpen] = useState({});
  const [schedTab, setSchedTab] = useState("regular");
  const [importState, setImportState] = useState(null);     // { result } | { error }
  const [savedAt, setSavedAt] = useState(null);

  const saveTimer = useRef(null);
  const pending = useRef(null);

  // Re-read everything each time the tab opens, so edits from other tabs show up.
  useEffect(() => {
    if (!isActive) return;
    let cancelled = false;
    loadAllForDisplay().then(d => {
      if (cancelled) return;
      setMappings(d.maps);
      setCalendarConfig(d.cfg);
      setSubDays(d.subs || {});
      if (!pending.current) setDs(d.settings || { agendas: {} });
      setRoar(d.links || {});
      setDaySched(d.sched || {});
      setLoaded(true);
    });
    return () => { cancelled = true; };
  }, [isActive]);
  useEffect(() => onLocalChange(key => { if (key === "day-schedules") loadDaySchedules().then(s => setDaySched(s || {})); }), []);

  // Save the settings file a moment after the last edit, and right away when leaving the tab.
  const flush = useCallback(() => {
    clearTimeout(saveTimer.current);
    if (!pending.current) return;
    const next = pending.current;
    pending.current = null;
    saveDisplaySettings(cleanAgendas(next)).then(() => setSavedAt(new Date()));
  }, []);
  useEffect(() => { if (!isActive) flush(); }, [isActive, flush]);
  useEffect(() => {
    window.addEventListener("beforeunload", flush);
    return () => { window.removeEventListener("beforeunload", flush); flush(); };
  }, [flush]);

  const updateDs = useCallback(updater => {
    setDs(prev => {
      const next = updater(prev);
      pending.current = next;
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(flush, 700);
      return next;
    });
  }, [flush]);

  const hasDisplay = !!ds.display;
  const v = useMemo(() => withDefaults(ds.display), [ds.display]);
  const set = useCallback((path, value) => {
    updateDs(prev => ({ ...prev, display: setPath(withDefaults(prev.display), path, value) }));
  }, [updateDs]);
  const setAgenda = useCallback((classId, text) => {
    updateDs(prev => ({ ...prev, agendas: { ...(prev.agendas || {}), [classId]: text.split("\n") } }));
  }, [updateDs]);

  // ── The week
  const week = useMemo(() => buildWeekExport({
    mondayStr: monday, curricula, mappings, calendarConfig, subDays, displaySettings: cleanAgendas(ds),
  }), [monday, curricula, mappings, calendarConfig, subDays, ds]);
  const dates = weekdaysOf(monday);
  const ni = new Set(calendarConfig?.nonInstructional || []);
  const inYear = dk => calendarConfig?.startDate && calendarConfig?.endDate && dk >= calendarConfig.startDate && dk <= calendarConfig.endDate;
  const schoolDay = dk => inYear(dk) && !ni.has(dk);

  const linkCount = mon => {
    const days = weekdaysOf(mon).filter(schoolDay);
    const links = roar[mon] || {};
    return { have: days.filter(dk => cleanUrl(links[parseLocal(dk).getDay()])).length, need: days.length };
  };
  const thisMon = mondayOf(new Date());
  const nowCount = linkCount(thisMon), nextCount = linkCount(addWeeks(thisMon, 1));
  const subsThisWeek = dates.filter(dk => subDays[dk]);
  const specialThisWeek = dates.filter(dk => schoolDay(dk) && scheduleFor(dk, daySched, v).key !== "regular");

  const setRoarLink = (mon, day, url) => {
    const links = { ...(roar[mon] || {}), [day]: cleanUrl(url) };
    setRoar(prev => ({ ...prev, [mon]: links }));
    saveRoarWeek(mon, links);
  };
  const setDayType = (dk, type) => {
    setDaySched(prev => ({ ...prev, [dk]: type }));
    saveDaySchedule(dk, type);
  };

  const downloadWeek = () => {
    const blob = new Blob([JSON.stringify(week.data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `classroom-display-week-${monday}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // ── Import from the display's settings file
  const onImportFile = async e => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const result = convertDisplayBackup(JSON.parse(await file.text()));
      setImportState({ result });
    } catch (err) {
      setImportState({ error: err instanceof SyntaxError ? "That file isn’t readable settings data." : err.message });
    }
  };
  const applyImport = async () => {
    const { result } = importState;
    updateDs(prev => ({ ...prev, display: result.display }));
    const asm = {};
    for (const dk of result.assemblyDays) if (!daySched[dk] || daySched[dk] === "auto") asm[dk] = "assembly";
    if (Object.keys(asm).length) setDaySched(await saveDaySchedules(asm));
    if (result.roar && !Object.values(roar[result.roar.monday] || {}).some(Boolean)) {
      setRoar(await saveRoarWeek(result.roar.monday, result.roar.links));
    }
    setImportState({ done: true, assembly: Object.keys(asm).length, roar: !!result.roar });
  };

  const toggle = id => setOpen(o => ({ ...o, [id]: !o[id] }));

  if (!loaded) {
    return <div style={{ padding: 40, color: D.text1, fontSize: 14 }}>Loading the classroom display settings…</div>;
  }

  const weekLabel = monday === thisMon ? "This week" : monday === addWeeks(thisMon, 1) ? "Next week" : `Week of ${shortDate(monday)}`;

  return (
    <div style={{ background: D.bg0, minHeight: "100vh", color: D.text0, padding: "24px 20px 120px" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto", display: "flex", flexDirection: "column", gap: 18 }}>

        {/* ── Header */}
        <div style={{ display: "flex", alignItems: "flex-end", gap: 14, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Monitor size={22} color={D.blueText} />
              <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>Classroom Display</h1>
            </div>
            <div style={{ fontSize: 13, color: D.text1, marginTop: 6, lineHeight: 1.5 }}>
              Everything the classroom TV shows. Changes here reach every paired display through GitHub.
            </div>
          </div>
          {savedAt && <div style={{ fontSize: 12, color: D.text2 }}>Saved {savedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</div>}
        </div>

        {/* ── Status strip */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {!hasDisplay && <Chip kind="warn">Display settings not imported yet</Chip>}
          <Chip kind={nowCount.have >= nowCount.need ? "ok" : "warn"}>
            Daily Roar this week: {nowCount.have} of {nowCount.need}
          </Chip>
          <Chip kind={nextCount.have >= nextCount.need ? "ok" : "info"}>
            Next week: {nextCount.have} of {nextCount.need}
          </Chip>
          <Chip kind={v.sampleTimes ? "warn" : "ok"}>{v.sampleTimes ? "Bell times are samples" : "Bell times set"}</Chip>
          {week.warnings.length > 0
            ? <Chip kind="warn">{week.warnings.length} plan warning{week.warnings.length === 1 ? "" : "s"}</Chip>
            : <Chip kind="ok">Plans complete</Chip>}
          {subsThisWeek.length > 0 && <Chip kind="info">Sub: {subsThisWeek.map(dk => WEEKDAY_SHORT[parseLocal(dk).getDay()]).join(", ")}</Chip>}
          {specialThisWeek.length > 0 && <Chip kind="info">
            {specialThisWeek.map(dk => `${WEEKDAY_SHORT[parseLocal(dk).getDay()]} ${SCHEDULE_NAMES[scheduleFor(dk, daySched, v).key]}`).join(" · ")}
          </Chip>}
        </div>

        {/* ── First-time import */}
        {!hasDisplay && !importState && (
          <Card title="Bring over your display settings"
            sub="One time only. On the computer that runs the display, open Settings → Test & backup → Download settings, then load that file here. Bell schedules, classes, alerts, Advisory and production settings move into the dashboard; the Friday song and volumes stay on each device.">
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <ImportButton onChange={onImportFile} primary />
              <button type="button" style={btn} onClick={() => updateDs(prev => ({ ...prev, display: withDefaults(null) }))}>
                Start from the samples instead
              </button>
            </div>
          </Card>
        )}
        {importState && <ImportPanel state={importState} onApply={applyImport} onCancel={() => setImportState(null)} replacing={hasDisplay} />}

        {/* ── The week */}
        <Card
          title={<span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
            {weekLabel}<span style={{ fontWeight: 400, color: D.text2, fontSize: 13 }}>{shortDate(dates[0])} – {shortDate(dates[4])}</span>
          </span>}
          sub="Daily Roar links, each day’s bell schedule, and what the TV will show for each class."
          right={<div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" style={btn} onClick={() => setMonday(m => addWeeks(m, -1))} aria-label="Previous week"><ChevronLeft size={14} /></button>
            <button type="button" style={btn} onClick={() => setMonday(thisMon)} disabled={monday === thisMon}>This week</button>
            <button type="button" style={btn} onClick={() => setMonday(addWeeks(thisMon, 1))} disabled={monday === addWeeks(thisMon, 1)}>Next week</button>
            <button type="button" style={btn} onClick={() => setMonday(m => addWeeks(m, 1))} aria-label="Following week"><ChevronRight size={14} /></button>
          </div>}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            {dates.map((dk, i) => (
              <DayRow key={dk} dk={dk} first={i === 0}
                school={schoolDay(dk)} inYear={inYear(dk)} isSub={!!subDays[dk]}
                sched={scheduleFor(dk, daySched, v)} minDayWeekday={v.minDayWeekday}
                onSched={type => setDayType(dk, type)}
                link={(roar[monday] || {})[parseLocal(dk).getDay()] || ""}
                onLink={url => setRoarLink(monday, parseLocal(dk).getDay(), url)}
                entries={week.data.days[dk] || {}}
              />
            ))}
          </div>
          {week.warnings.length > 0 && (
            <div style={{ fontSize: 12, color: D.amber, lineHeight: 1.6 }}>
              {week.warnings.map(w => <div key={w}>· {w}</div>)}
            </div>
          )}
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 12, color: D.text2 }}>
            <button type="button" style={btn} onClick={downloadWeek}><Download size={13} /> Download week file</button>
            Backup for a display that isn’t paired. Unlisted Daily Roar links stay private: they’re saved only in your private data repository.
          </div>
        </Card>

        {/* ── Setup */}
        <div style={{ ...sectionHead, marginTop: 10 }}>Setup · rarely changed</div>

        <Fold id="pair" open={open.pair} onToggle={toggle} title="Pair a display"
          sub="Connect the classroom iPad or MacBook by scanning a code, instead of typing the token.">
          <PairPanel />
        </Fold>

        <Fold id="classes" open={open.classes} onToggle={toggle} title="Classes and standing agendas"
          sub="What each class shows: the everyday agenda, pack-up list, reminder strip and slides.">
          <ClassesEditor v={v} set={set} agendas={ds.agendas || {}} setAgenda={setAgenda} />
        </Fold>

        <Fold id="schedules" open={open.schedules} onToggle={toggle} title="Bell schedules"
          sub={`Regular, Min Day and Assembly. ${v.sampleTimes ? "Still the sample times." : "Real times entered."}`}>
          <ScheduleEditor v={v} set={set} tab={schedTab} setTab={setSchedTab} />
        </Fold>

        <Fold id="alerts" open={open.alerts} onToggle={toggle} title="Bell Work, pack-up and the done board"
          sub="Timers, sounds, the spoken announcement, checklists and extra jobs.">
          <AlertsEditor v={v} set={set} />
        </Fold>

        <Fold id="advisory" open={open.advisory} onToggle={toggle} title="Advisory"
          sub="The weekly themes and what shows after the Daily Roar.">
          <AdvisoryEditor v={v} set={set} />
        </Fold>

        <Fold id="data" open={open.data} onToggle={toggle} title="Bell Work tracking and the Roarin’ Report"
          sub="Links the display reads data from, and production due and air times.">
          <DataEditor v={v} set={set} />
        </Fold>

        <Fold id="backup" open={open.backup} onToggle={toggle} title="Import from the display"
          sub="Load a settings file downloaded from the classroom display.">
          <div style={{ fontSize: 13, color: D.text1, lineHeight: 1.6 }}>
            Replaces the settings above with the ones in the file. Assembly dates are added to the calendar, and Daily Roar links are kept only for weeks that have none here yet.
          </div>
          <div><ImportButton onChange={onImportFile} /></div>
        </Fold>
      </div>
    </div>
  );
}

async function loadAllForDisplay() {
  const maps = {};
  for (const id of COURSE_IDS) {
    const raw = await loadMapping(id);
    maps[id] = raw?.mapping ? raw.mapping : (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null);
  }
  const [cfg, subs, settings, links, sched] = await Promise.all([
    loadCalendarConfig(), loadSubDays(), loadDisplaySettings(), loadRoarLinks(), loadDaySchedules(),
  ]);
  return { maps, cfg, subs, settings, links, sched };
}

// Agendas are edited as raw lines; drop blanks before they're used.
function cleanAgendas(ds) {
  const agendas = {};
  for (const [k, list] of Object.entries(ds?.agendas || {})) {
    const steps = agendaLines((list || []).join("\n"));
    if (steps.length) agendas[k] = steps;
  }
  return { ...ds, agendas };
}

// ─── WEEK ROW ────────────────────────────────────────────────────────────────

function DayRow({ dk, first, school, inYear, isSub, sched, minDayWeekday, onSched, link, onLink, entries }) {
  const d = parseLocal(dk);
  const [draft, setDraft] = useState(link);
  useEffect(() => { setDraft(link); }, [link]);
  const autoName = +minDayWeekday === d.getDay() ? "Min Day" : "Regular";
  const bad = draft && !looksLikeLink(cleanUrl(draft));

  return (
    <div style={{
      display: "grid", gridTemplateColumns: "minmax(170px, 210px) minmax(0, 1fr)", gap: 16,
      padding: "14px 0", borderTop: first ? "none" : `1px solid ${D.border0}`,
    }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>
          {WEEKDAY_SHORT[d.getDay()]} {shortDate(dk)}
          {isSub && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: D.amber }}>Sub day</span>}
        </div>
        {school ? (
          <select value={sched.manual ? sched.key : "auto"} onChange={e => onSched(e.target.value)}
            aria-label={`Bell schedule for ${shortDate(dk)}`}
            style={{ ...input, padding: "6px 8px", fontSize: 12, borderColor: sched.manual ? D.blue : D.border1 }}>
            <option value="auto">Usual ({autoName})</option>
            <option value="regular">Regular</option>
            <option value="early">Min Day</option>
            <option value="assembly">Assembly</option>
          </select>
        ) : (
          <div style={{ fontSize: 12, color: D.text2, fontStyle: "italic" }}>{inYear ? "No school" : "Outside the school year"}</div>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
        {school && (
          <label style={{ ...label, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <span style={{ width: 82, flexShrink: 0 }}>Daily Roar</span>
            <input type="url" value={draft} placeholder="Paste the unlisted YouTube link"
              onChange={e => setDraft(e.target.value)}
              onBlur={() => { const c = cleanUrl(draft); setDraft(c); if (c !== link) onLink(c); }}
              onPaste={e => {
                const c = cleanUrl(e.clipboardData.getData("text"));
                if (c) { e.preventDefault(); setDraft(c); onLink(c); }
              }}
              style={{ ...input, borderColor: bad ? D.amber : link ? "#22c55e66" : D.border1 }} />
          </label>
        )}
        {bad && <div style={{ fontSize: 11, color: D.amber, marginLeft: 92 }}>Links need to start with https://</div>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
          {DISPLAY_CLASSES.map(dc => <ClassCell key={dc.id} name={dc.name} entry={entries[dc.id]} school={school} />)}
        </div>
      </div>
    </div>
  );
}

function ClassCell({ name, entry, school }) {
  let body;
  if (!school && !entry) body = <span style={{ color: D.text2 }}>—</span>;
  else if (!entry) body = <span style={{ color: D.text2, fontStyle: "italic" }}>Nothing planned (class settings)</span>;
  else if (entry.status === "noClass" || entry.status === "event") body = <span style={{ color: "#f97316" }}>{entry.label}</span>;
  else body = (
    <>
      <div style={{ color: D.text0, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={entry.lesson}>
        {entry.lesson}
        {entry.totalDays > 1 && <span style={{ fontWeight: 400, color: D.text2 }}> · {entry.day}/{entry.totalDays}</span>}
      </div>
      <div style={{ color: entry.objective ? D.text1 : D.amber, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={entry.objective}>
        {entry.objective || "No unit objective"}
      </div>
      <div style={{ color: D.text2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={entry.agenda.join(" → ")}>
        {entry.agenda.join(" → ")}{entry.slidesUrl ? " · Slides ✓" : ""}
      </div>
    </>
  );
  return (
    <div style={{ background: D.bg2, borderRadius: 8, padding: "8px 10px", fontSize: 12, lineHeight: 1.5, minWidth: 0 }}>
      <div style={{ ...sectionHead, fontSize: 10, marginBottom: 2 }}>{name}</div>
      {body}
    </div>
  );
}

// ─── IMPORT ──────────────────────────────────────────────────────────────────

function ImportButton({ onChange, primary }) {
  return (
    <label style={{ ...(primary ? btnPrimary : btn), cursor: "pointer" }}>
      <Upload size={13} /> Load display settings file
      <input type="file" accept="application/json,.json" onChange={onChange} hidden />
    </label>
  );
}

function ImportPanel({ state, onApply, onCancel, replacing }) {
  if (state.error) {
    return (
      <Card title="Couldn’t load that file" right={<button type="button" style={btn} onClick={onCancel}>Close</button>}>
        <div style={{ fontSize: 13, color: D.amber }}>{state.error}</div>
      </Card>
    );
  }
  if (state.done) {
    return (
      <Card title="Display settings imported" right={<button type="button" style={btn} onClick={onCancel}>Done</button>}>
        <div style={{ fontSize: 13, color: D.text1, lineHeight: 1.6 }}>
          Your bell schedules, classes, alerts, Advisory and production settings are in the dashboard now.
          {state.assembly > 0 && ` ${state.assembly} assembly day${state.assembly === 1 ? " was" : "s were"} added to the calendar.`}
          {state.roar && " The Daily Roar links from the file were added to their week."}
          {" "}Check the bell schedules below, then the display will use these once it’s updated to read from the dashboard.
        </div>
      </Card>
    );
  }
  const r = state.result, d = r.display;
  const periods = k => (d.schedules?.[k] || []).length;
  return (
    <Card title="Import these settings?"
      right={<div style={{ display: "flex", gap: 8 }}>
        <button type="button" style={btnPrimary} onClick={onApply}>{replacing ? "Replace and import" : "Import"}</button>
        <button type="button" style={btn} onClick={onCancel}>Cancel</button>
      </div>}>
      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: D.text1, lineHeight: 1.8 }}>
        <li>Bell schedules: Regular {periods("regular")} periods, Min Day {periods("early")}, Assembly {periods("assembly")}{d.sampleTimes ? " (still marked as sample times)" : ""}</li>
        <li>Classes: {(d.classes || []).map(c => c.name).join(", ")}</li>
        <li>Advisory themes: {[1, 2, 3, 4, 5].map(n => d.adv?.days?.[n]?.theme).filter(Boolean).join(", ")}</li>
        <li>Assembly days: {r.assemblyDays.length ? r.assemblyDays.join(", ") : "none"}</li>
        <li>Daily Roar links: {r.roar ? `week of ${shortDate(r.roar.monday)}` : "none current"}</li>
        {d.prod?.url && <li>Roarin’ Report data link{d.bwUrl ? " and Bell Work links" : ""}</li>}
        {r.skipped.length > 0 && <li style={{ color: D.text2 }}>Left on the device: {r.skipped.join("; ")}</li>}
      </ul>
      {replacing && <div style={{ fontSize: 12, color: D.amber }}>This replaces the display settings already in the dashboard.</div>}
    </Card>
  );
}

// ─── SETUP EDITORS ───────────────────────────────────────────────────────────

function ClassesEditor({ v, set, agendas, setAgenda }) {
  const addClass = () => set("classes", [...v.classes, {
    id: "c" + Date.now().toString(36), name: "New class", objective: "", agenda: "", reminder: "", extra: "",
    slides: false, slidesUrl: "", production: false, packList: "",
  }]);
  const removeClass = i => {
    const c = v.classes[i];
    const used = Object.values(v.schedules).some(list => list.some(p => p.cls === c.id));
    if (!window.confirm(`Remove ${c.name}?${used ? " Periods that use it will need a new class in Bell schedules." : ""}`)) return;
    set("classes", v.classes.filter((_, j) => j !== i));
  };
  return (
    <>
      {v.classes.map((c, i) => {
        const b = `classes.${i}`, alias = DISPLAY_CLASS_ALIAS[c.id];
        const standing = (agendas[alias] || DEFAULT_STANDING_AGENDA).join("\n");
        return (
          <div key={c.id} style={{ border: `1px solid ${D.border1}`, borderRadius: 10, padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
              <div style={{ flex: 1 }}><Text v={v} set={set} path={`${b}.name`} title="Class name" /></div>
              <button type="button" style={btnDanger} onClick={() => removeClass(i)} aria-label={`Remove ${c.name}`}><Trash2 size={13} /></button>
            </div>
            <div style={grid(260)}>
              {alias ? (
                <Field title="Standing agenda, one step per line" hint="Used on planned days that don’t have their own agenda. {lesson} becomes the day’s lesson.">
                  <textarea rows={4} value={standing} onChange={e => setAgenda(alias, e.target.value)}
                    style={{ ...input, resize: "vertical", lineHeight: 1.5 }} />
                </Field>
              ) : (
                <div style={{ fontSize: 12, color: D.text2, lineHeight: 1.5 }}>This class isn’t in the Curriculum Dashboard, so it always uses the agenda under “When nothing is planned.”</div>
              )}
              <Area v={v} set={set} path={`${b}.packList`} title="Pack-up checklist" rows={4}
                hint="Blank uses the default list in Bell Work, pack-up and the done board." placeholder={v.packList} />
            </div>
            <div style={grid(260)}>
              <Text v={v} set={set} path={`${b}.reminder`} title="Reminder strip along the bottom" placeholder="Leave blank to hide" />
              <Area v={v} set={set} path={`${b}.extra`} title="Extra rolling slides, one per line as Title: text" rows={2}
                placeholder="Deadlines: Segments due Wednesday 8:57 AM" />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <Check2 v={v} set={set} path={`${b}.slides`} title="After Bell Work, show the day’s Google Slides" />
              <Check2 v={v} set={set} path={`${b}.production`} title="Production mode (Roarin’ Report status instead of slides)" />
            </div>
            <details>
              <summary style={{ cursor: "pointer", fontSize: 12, color: D.text1 }}>When nothing is planned</summary>
              <div style={{ ...grid(260), marginTop: 10 }}>
                <Text v={v} set={set} path={`${b}.objective`} title="Objective" placeholder="Students will…" />
                <Text v={v} set={set} path={`${b}.slidesUrl`} title="Google Slides link" type="url" clean={cleanUrl}
                  placeholder="https://docs.google.com/presentation/d/…" />
                <Area v={v} set={set} path={`${b}.agenda`} title="Agenda, one step per line" rows={3} />
              </div>
            </details>
          </div>
        );
      })}
      <div><button type="button" style={btn} onClick={addClass}><Plus size={13} /> Add class</button></div>
    </>
  );
}

function scheduleProblems(list) {
  const probs = {};
  list.forEach((p, i) => {
    const msgs = [];
    if (!p.start || !p.end) msgs.push("needs a start and end time");
    else if (p.end <= p.start) msgs.push("ends before it starts");
    const next = list[i + 1];
    if (next && p.end && next.start && next.start < p.end) msgs.push(`overlaps ${next.label || "the next period"}`);
    if (msgs.length) probs[i] = msgs;
  });
  return probs;
}

function ScheduleEditor({ v, set, tab, setTab }) {
  const list = v.schedules[tab] || [];
  const opts = [...v.classes.map(c => [c.id, c.name]), ...SPECIAL_CLASSES];
  const probs = scheduleProblems(list);
  const base = `schedules.${tab}`;
  const teach = p => !["lunch", "prep", "none"].includes(p.cls);
  const setRow = (i, key, val) => set(`${base}.${i}.${key}`, val);
  const addRow = () => {
    const last = list[list.length - 1];
    set(base, [...list, { label: String(list.length + 1), cls: v.classes[0]?.id || "none", start: last?.end || "08:00", end: last?.end || "08:50", bellwork: true, packup: true }]);
  };
  const delRow = i => set(base, list.filter((_, j) => j !== i));
  const cell = { ...input, padding: "6px 8px" };
  return (
    <>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {["regular", "early", "assembly"].map(k => (
          <button key={k} type="button" onClick={() => setTab(k)} aria-pressed={tab === k}
            style={tab === k ? btnPrimary : btn}>{SCHEDULE_NAMES[k]}</button>
        ))}
      </div>
      {Object.keys(probs).length > 0 && (
        <div style={{ fontSize: 12, color: D.amber, lineHeight: 1.6 }}>
          {Object.entries(probs).map(([i, m]) => <div key={i}>{list[i].label || `Row ${+i + 1}`} {m.join(", ")}.</div>)}
        </div>
      )}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 640 }}>
          <thead>
            <tr style={{ color: D.text2, textAlign: "left", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em" }}>
              <th style={{ padding: "6px 6px", width: 100 }}>Period</th><th style={{ padding: 6 }}>Class</th>
              <th style={{ padding: 6, width: 120 }}>Start</th><th style={{ padding: 6, width: 120 }}>End</th>
              <th style={{ padding: 6, width: 80, textAlign: "center" }}>Bell Work</th><th style={{ padding: 6, width: 80, textAlign: "center" }}>Pack-up</th>
              <th style={{ width: 44 }} />
            </tr>
          </thead>
          <tbody>
            {list.map((p, i) => (
              <tr key={i} style={{ borderTop: `1px solid ${D.border0}`, background: probs[i] ? "#3a2a1240" : "none" }}>
                <td style={{ padding: 6 }}><input value={p.label} onChange={e => setRow(i, "label", e.target.value)} style={cell} aria-label="Period" /></td>
                <td style={{ padding: 6 }}>
                  <select value={p.cls} onChange={e => setRow(i, "cls", e.target.value)} style={cell} aria-label="Class">
                    {opts.map(([val, t]) => <option key={val} value={val}>{t}</option>)}
                  </select>
                </td>
                <td style={{ padding: 6 }}><input type="time" value={p.start} onChange={e => setRow(i, "start", e.target.value)} style={{ ...cell, colorScheme: "dark" }} aria-label="Start" /></td>
                <td style={{ padding: 6 }}><input type="time" value={p.end} onChange={e => setRow(i, "end", e.target.value)} style={{ ...cell, colorScheme: "dark" }} aria-label="End" /></td>
                <td style={{ padding: 6, textAlign: "center" }}>
                  <input type="checkbox" checked={!!p.bellwork && teach(p) && p.cls !== "advisory"} disabled={!teach(p) || p.cls === "advisory"}
                    onChange={e => setRow(i, "bellwork", e.target.checked)} aria-label="Bell Work timer" style={{ width: 16, height: 16, accentColor: D.blue }} />
                </td>
                <td style={{ padding: 6, textAlign: "center" }}>
                  <input type="checkbox" checked={!!p.packup} disabled={!teach(p)}
                    onChange={e => setRow(i, "packup", e.target.checked)} aria-label="Pack-up alert" style={{ width: 16, height: 16, accentColor: D.blue }} />
                </td>
                <td style={{ padding: 6 }}>
                  <button type="button" onClick={() => delRow(i)} aria-label={`Remove ${p.label}`}
                    style={{ ...btn, padding: 6, color: D.red, borderColor: "transparent", background: "none" }}><Trash2 size={14} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" style={btn} onClick={addRow}><Plus size={13} /> Add period</button>
        {tab !== "regular" && (
          <button type="button" style={btn} onClick={() => {
            if (window.confirm(`Replace the ${SCHEDULE_NAMES[tab]} periods with a copy of Regular?`)) set(base, JSON.parse(JSON.stringify(v.schedules.regular)));
          }}><Copy size={13} /> Copy periods from Regular</button>
        )}
      </div>
      <div style={{ ...grid(240), borderTop: `1px solid ${D.border0}`, paddingTop: 14 }}>
        <Select v={v} set={set} path="minDayWeekday" title="Weekly Min Day" numeric
          options={[[0, "None"], [1, "Mondays"], [2, "Tuesdays"], [3, "Wednesdays"], [4, "Thursdays"], [5, "Fridays"]]}
          hint="Other special days are set on the calendar: right-click a day in the Monthly Calendar, or use the week above." />
        <div style={{ alignSelf: "center" }}>
          <label style={{ display: "flex", gap: 9, alignItems: "center", fontSize: 13, color: D.text0, cursor: "pointer" }}>
            <input type="checkbox" checked={!v.sampleTimes} onChange={e => set("sampleTimes", !e.target.checked)}
              style={{ width: 16, height: 16, accentColor: D.blue }} />
            These are the real bell times
          </label>
          <div style={{ fontSize: 11, color: D.text2, marginTop: 4, marginLeft: 25 }}>Until this is checked, the display warns that the times are samples.</div>
        </div>
      </div>
    </>
  );
}

function AlertsEditor({ v, set }) {
  const extras = v.packExtras || [];
  const setDays = (i, day, on) => {
    const days = new Set(extras[i].days || []);
    if (on) days.add(day); else days.delete(day);
    set(`packExtras.${i}.days`, [...days].sort());
  };
  return (
    <>
      <div style={sectionHead}>Bell Work timer</div>
      <div style={grid(200)}>
        <Num v={v} set={set} path="bwMin" title="Minutes at the start of class" min={1} max={15} />
        <Select v={v} set={set} path="bwTone" title="Tone when time is up" options={TONES} />
      </div>
      <div style={{ ...sectionHead, marginTop: 6 }}>Pack-up alert</div>
      <div style={grid(200)}>
        <Num v={v} set={set} path="packMin" title="Minutes before the bell" min={1} max={15} />
        <Select v={v} set={set} path="packTone" title="Sound" options={TONES} />
      </div>
      <Check2 v={v} set={set} path="speak" title="Read an announcement aloud" />
      <Text v={v} set={set} path="speakText" title="What it says" />
      <Area v={v} set={set} path="packList" title="Default pack-up checklist, one item per line" hint="Used by any class without its own list." />
      <Check2 v={v} set={set} path="fridayOn" title="Play the Friday song at pack-up on Fridays (the song file is chosen on each device)" />

      <div style={{ ...sectionHead, marginTop: 6 }}>Extra pack-up jobs on certain days</div>
      {extras.map((x, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(160px, 2fr) minmax(90px, 1fr) auto auto", gap: 10, alignItems: "end" }}>
          <Text v={v} set={set} path={`packExtras.${i}.text`} title="Job" placeholder="Stack chairs" />
          <Text v={v} set={set} path={`packExtras.${i}.period`} title="Period(s)" placeholder="All" />
          <div style={{ display: "flex", gap: 8, paddingBottom: 8 }}>
            {[1, 2, 3, 4, 5].map(d => (
              <label key={d} style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: 11, color: D.text1, gap: 3 }}>
                <input type="checkbox" checked={(x.days || []).includes(d)} onChange={e => setDays(i, d, e.target.checked)}
                  style={{ width: 15, height: 15, accentColor: D.blue }} />
                {WEEKDAY_SHORT[d]}
              </label>
            ))}
          </div>
          <button type="button" style={{ ...btnDanger, marginBottom: 2 }} onClick={() => set("packExtras", extras.filter((_, j) => j !== i))} aria-label="Remove job"><Trash2 size={13} /></button>
        </div>
      ))}
      <div><button type="button" style={btn} onClick={() => set("packExtras", [...extras, { text: "", period: "", days: [] }])}><Plus size={13} /> Add a job</button></div>

      <div style={{ ...sectionHead, marginTop: 6 }}>Done board</div>
      <div style={grid(220)}>
        <Select v={v} set={set} path="done.defaultLevel" title="Each new day starts at" numeric
          options={[1, 2, 3].map(n => [n, `${n}. ${DONE_LEVELS[n]}`])} />
        <div style={{ alignSelf: "center" }}><Check2 v={v} set={set} path="done.show" title="Show the done board" /></div>
      </div>
      <div style={{ fontSize: 12, color: D.text2 }}>Changing the level during class stays on the display itself.</div>
    </>
  );
}

function AdvisoryEditor({ v, set }) {
  return (
    <>
      <div style={grid(240)}>
        <Num v={v} set={set} path="adv.roarMin" title="Switch away from the Daily Roar after (minutes)" min={0} max={90}
          hint="0 = only when someone taps “Done with the Daily Roar.”" />
        <div style={{ alignSelf: "center" }}><Check2 v={v} set={set} path="advAutoplay" title="Start the Daily Roar playing automatically" /></div>
      </div>
      {[1, 2, 3, 4, 5].map(d => (
        <div key={d} style={{ borderTop: `1px solid ${D.border0}`, paddingTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>{DAY_NAMES[d]}</div>
          <div style={grid(220)}>
            <Text v={v} set={set} path={`adv.days.${d}.theme`} title="Theme" />
            <Text v={v} set={set} path={`adv.days.${d}.focus`} title="Focus in the big panel" placeholder="Blank shows the theme" />
            <Area v={v} set={set} path={`adv.days.${d}.agenda`} title="Agenda, one step per line" rows={2} />
          </div>
          <Check2 v={v} set={set} path={`adv.days.${d}.production`} title="Show production status instead of the agenda after the Daily Roar" />
        </div>
      ))}
    </>
  );
}

function DataEditor({ v, set }) {
  const dayOpts = [[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"]];
  const bwLines = String(v.bwUrl || "").split("\n").map(s => s.trim()).filter(Boolean);
  const badBw = bwLines.filter(s => !looksLikeLink(s));
  return (
    <>
      <div style={sectionHead}>Bell Work tracking</div>
      <Area v={v} set={set} path="bwUrl" title="Apps Script web app links, one per line"
        hint="The DisplayFeed link from each Bell Work spreadsheet. They return counts only, no names." placeholder="https://script.google.com/macros/s/…/exec" />
      {badBw.length > 0 && <div style={{ fontSize: 12, color: D.amber }}>Each link needs to start with https://</div>}
      <div style={grid(220)}>
        <Num v={v} set={set} path="goal" title="Streak goal (% turned in)" min={1} max={100} />
        <div style={{ alignSelf: "center" }}><Check2 v={v} set={set} path="showLive" title="Show the live count during Bell Work" /></div>
      </div>

      <div style={{ ...sectionHead, marginTop: 6 }}>Production, the Roarin’ Report</div>
      <div style={grid(170)}>
        <Select v={v} set={set} path="prod.dueDay" title="Segments due" options={dayOpts} numeric />
        <Text v={v} set={set} path="prod.dueTime" title="Due time" type="time" />
        <Select v={v} set={set} path="prod.airDay" title="Airs" options={dayOpts} numeric />
        <Text v={v} set={set} path="prod.airTime" title="Air time" type="time" />
      </div>
      <div style={grid(260)}>
        <Text v={v} set={set} path="prod.url" title="Segment data link" type="url" clean={cleanUrl}
          placeholder="https://…firebaseio.com/workflow.json" />
        <Text v={v} set={set} path="prod.episode" title="Show a specific episode" placeholder="Blank = automatic" />
      </div>
      <details>
        <summary style={{ cursor: "pointer", fontSize: 12, color: D.text1 }}>Other data sources</summary>
        <div style={{ ...grid(180), marginTop: 10 }}>
          <Text v={v} set={set} path="prod.nameField" title="Field for segment name" />
          <Text v={v} set={set} path="prod.crewField" title="Field for crew" />
          <Text v={v} set={set} path="prod.statusField" title="Field for status" />
        </div>
      </details>

      <div style={{ ...sectionHead, marginTop: 6 }}>Look</div>
      <div style={grid(200)}>
        <Num v={v} set={set} path="rotateSec" title="Seconds per rolling slide" min={5} max={120} />
        <Text v={v} set={set} path="accent" title="Accent color" type="color" />
      </div>
      <Check2 v={v} set={set} path="showWeek" title="Show the Monday to Friday strip on the class screen" />
      <Check2 v={v} set={set} path="weekDueFri" title="Show “Assignments due” on Fridays" />
    </>
  );
}

// ─── PAIR A DISPLAY ──────────────────────────────────────────────────────────
// Makes a link to the display with the read-only token after the #. Browsers
// never send that part of a link to the web host, and the display removes it
// from the address as soon as it has saved the token. The token typed here is
// never saved by the dashboard.

const DISPLAY_URL_KEY = "cte-display-url";
const PAIR_SHOW_MS = 3 * 60 * 1000;

function b64url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function PairPanel() {
  const sync = getSyncConfig();
  const [url, setUrl] = useState(() => { try { return localStorage.getItem(DISPLAY_URL_KEY) || ""; } catch { return ""; } });
  const [owner, setOwner] = useState(sync?.owner || "");
  const [repo, setRepo] = useState(sync?.repo || "cte-dashboard-data");
  const [branch, setBranch] = useState(sync?.branch || "main");
  const [token, setToken] = useState("");
  const [qr, setQr] = useState(null);        // { img, link }
  const [copied, setCopied] = useState(false);
  const hideTimer = useRef(null);

  useEffect(() => () => clearTimeout(hideTimer.current), []);

  const cleanToken = token.replace(/\s+/g, "");
  const cleanUrlStr = url.trim().replace(/#.*$/, "");
  const urlOk = /^(https?|file):\/\/\S+$/i.test(cleanUrlStr);
  const isWriteToken = !!cleanToken && cleanToken === (sync?.token || "").trim();
  const ready = urlOk && owner.trim() && repo.trim() && cleanToken.length >= 20 && !isWriteToken;

  const hide = () => { clearTimeout(hideTimer.current); setQr(null); setCopied(false); };
  const show = async () => {
    try { localStorage.setItem(DISPLAY_URL_KEY, cleanUrlStr); } catch { /* remembered only as a convenience */ }
    const payload = b64url(JSON.stringify({ o: owner.trim(), r: repo.trim(), b: branch.trim() || "main", t: cleanToken }));
    const link = `${cleanUrlStr}#pair=${payload}`;
    const img = await QRCode.toDataURL(link, { errorCorrectionLevel: "M", margin: 2, width: 360, color: { dark: "#000000", light: "#ffffff" } });
    setQr({ img, link });
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(hide, PAIR_SHOW_MS);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(qr.link); setCopied(true); } catch { setCopied(false); }
  };

  return (
    <>
      <div style={{ fontSize: 13, color: D.text1, lineHeight: 1.6 }}>
        On the iPad, open the Camera, point it at the code, and tap the link. The display opens already connected and loads everything from this tab.
        A display paired this way can only <em>read</em> your plans.
      </div>
      <div style={grid(240)}>
        <Field title="Display address" hint="Where the display is hosted, e.g. your Netlify site. Remembered on this computer.">
          <input type="url" value={url} placeholder="https://your-display.netlify.app/" onChange={e => setUrl(e.target.value)}
            style={{ ...input, borderColor: url && !urlOk ? D.amber : D.border1 }} />
        </Field>
        <Field title="Read-only token (not saved)" hint="The fine-grained token with Contents: Read-only for your data repository.">
          <input type="password" value={token} autoComplete="off" placeholder="github_pat_…" onChange={e => { setToken(e.target.value); hide(); }}
            style={{ ...input, borderColor: isWriteToken ? D.red : D.border1 }} />
        </Field>
      </div>
      <details>
        <summary style={{ cursor: "pointer", fontSize: 12, color: D.text1 }}>Repository {owner ? `(${owner}/${repo})` : ""}</summary>
        <div style={{ ...grid(180), marginTop: 10 }}>
          <Field title="GitHub username"><input value={owner} onChange={e => { setOwner(e.target.value); hide(); }} style={input} /></Field>
          <Field title="Data repository"><input value={repo} onChange={e => { setRepo(e.target.value); hide(); }} style={input} /></Field>
          <Field title="Branch"><input value={branch} onChange={e => { setBranch(e.target.value); hide(); }} style={input} /></Field>
        </div>
      </details>
      {isWriteToken && (
        <div style={{ fontSize: 12, color: D.red, lineHeight: 1.5 }}>
          That’s this dashboard’s own token, which can change your data. Use the separate read-only token for displays.
        </div>
      )}
      {!qr ? (
        <div>
          <button type="button" style={{ ...btnPrimary, opacity: ready ? 1 : 0.5, cursor: ready ? "pointer" : "not-allowed" }}
            disabled={!ready} onClick={show}>Show pairing code</button>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 20, alignItems: "flex-start", flexWrap: "wrap" }}>
          <img src={qr.img} alt="Pairing code for the classroom display" width={240} height={240}
            style={{ borderRadius: 10, background: "white", imageRendering: "pixelated" }} />
          <div style={{ flex: 1, minWidth: 220, display: "flex", flexDirection: "column", gap: 10, fontSize: 13, color: D.text1, lineHeight: 1.6 }}>
            <div style={{ color: D.amber, fontWeight: 600 }}>This code contains the read-only token. Anyone who scans or photographs it can read your plans.</div>
            <div>It hides itself in 3 minutes. Pair each device, then hide it.</div>
            <div>For a MacBook, copy the link and open it in the browser there.</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" style={btn} onClick={copy}><Copy size={13} /> {copied ? "Copied" : "Copy pairing link"}</button>
              <button type="button" style={btnPrimary} onClick={hide}>Hide code</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
