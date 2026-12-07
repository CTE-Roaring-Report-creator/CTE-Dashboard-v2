// ─── CLASSROOM DISPLAY: SETTINGS KEPT IN THE DASHBOARD ───────────────────────
// The display reads these from display-settings.display. Its own settings panel
// keeps only what belongs to one device: the token, volumes, the Friday song
// file, the profile and the PIN.
//
// The shape matches the display's own settings object, so the display can lay
// these over its defaults without translating anything.

const P = (label, cls, start, end, bellwork = true, packup = true) => ({ label, cls, start, end, bellwork, packup });
const blankClass = (id, name) => ({
  id, name, objective: "", agenda: "", reminder: "", extra: "",
  slides: false, slidesUrl: "", production: false, packList: "",
});

export const DISPLAY_DEFAULTS = {
  sampleTimes: true,
  accent: "#F2B33D",
  classes: [
    blankClass("intro", "Intro to Technology"),
    blankClass("innov", "Digital Innovations"),
    { ...blankClass("film", "Film & Broadcasting"), packList: "Save and export your work\nCameras and mics back to the cart\nLog out and push in chairs" },
  ],
  schedules: {
    regular: [
      P("1", "intro", "08:00", "08:52"), P("2", "innov", "08:57", "09:49"), P("Adv", "advisory", "09:54", "10:20", false, true),
      P("3", "film", "10:25", "11:17"), P("4", "film", "11:22", "12:14"), P("Lunch", "lunch", "12:14", "12:49", false, false),
      P("5", "intro", "12:54", "13:46"), P("6", "prep", "13:51", "14:43", false, false),
    ],
    early: [
      P("1", "intro", "08:00", "08:40"), P("2", "innov", "08:45", "09:25"), P("Adv", "advisory", "09:30", "09:50", false, true),
      P("3", "film", "09:55", "10:35"), P("4", "film", "10:40", "11:20"), P("Lunch", "lunch", "11:20", "11:55", false, false),
      P("5", "intro", "12:00", "12:40"), P("6", "prep", "12:45", "13:25", false, false),
    ],
    assembly: [
      P("1", "intro", "08:00", "08:45"), P("2", "innov", "08:50", "09:35"), P("Assembly", "none", "09:40", "10:30", false, false),
      P("3", "film", "10:35", "11:20"), P("4", "film", "11:25", "12:10"), P("Lunch", "lunch", "12:10", "12:45", false, false),
      P("5", "intro", "12:50", "13:35"), P("6", "prep", "13:40", "14:43", false, false),
    ],
  },
  minDayWeekday: 3,            // every Wednesday is a Min Day; 0 = no weekly Min Day
  bwPrompt: "",
  bwMin: 3, bwTone: "chime", bwDoneSec: 6,
  packMin: 3, packTone: "chime", speak: true, speakText: "Three minutes. Time to pack up.",
  packList: "Save your work\nLog out and push in chairs\nWait for the bell, not the clock",
  packExtras: [{ text: "Stack chairs", period: "7", days: [2, 5] }],
  fridayOn: true,
  rotateSec: 15,
  advAutoplay: false,
  bwUrl: "", goal: 90, showLive: true,
  showWeek: true, weekDueFri: true,
  done: { show: true, defaultLevel: 1 },
  adv: {
    roarMin: 0, days: {
      1: { theme: "Management Monday", focus: "", agenda: "Daily Roar\nManagement Monday", production: false },
      2: { theme: "WayFinder", focus: "", agenda: "Daily Roar\nWayFinder", production: false },
      3: { theme: "Community Wednesday", focus: "", agenda: "Daily Roar\nCommunity Wednesday", production: false },
      4: { theme: "Study Hall", focus: "", agenda: "Daily Roar\nStudy Hall", production: false },
      5: { theme: "Fun Friday", focus: "", agenda: "Daily Roar\nFun Friday", production: false },
    },
  },
  prod: { dueDay: 3, dueTime: "08:57", airDay: 5, airTime: "12:07", url: "", episode: "", nameField: "name", crewField: "crew", statusField: "status" },
};

export const DISPLAY_KEYS = Object.keys(DISPLAY_DEFAULTS);

export const SCHEDULE_NAMES = { regular: "Regular", early: "Min Day", assembly: "Assembly", off: "No school" };
export const SPECIAL_CLASSES = [["advisory", "Advisory"], ["lunch", "Lunch"], ["prep", "Prep"], ["none", "Other (no alerts)"]];
export const TONES = [["chime", "Soft chime"], ["bell", "Single bell"], ["ding", "Two-note ding"], ["none", "No sound"]];
export const DONE_LEVELS = { 1: "Level Up only", 2: "Level Up + Independent Time", 3: "All open" };
export const DAY_NAMES = { 1: "Monday", 2: "Tuesday", 3: "Wednesday", 4: "Thursday", 5: "Friday" };

// Display class ids → the dashboard's display class ids (used for standing agendas).
export const DISPLAY_CLASS_ALIAS = { intro: "intro-tech", innov: "digital-innovation", film: "film" };

const clone = o => JSON.parse(JSON.stringify(o));

function merge(base, over) {
  if (Array.isArray(base)) return Array.isArray(over) ? over : base;
  if (base && typeof base === "object") {
    const out = { ...base };
    if (over && typeof over === "object" && !Array.isArray(over)) {
      for (const k in over) out[k] = (k in base) ? merge(base[k], over[k]) : over[k];
    }
    return out;
  }
  return over === undefined || over === null ? base : over;
}

/** Saved display block laid over the defaults, so missing fields always have a value. */
export function withDefaults(display) {
  return merge(clone(DISPLAY_DEFAULTS), display || {});
}

/** Which bell schedule a date runs on, and whether that came from the calendar. */
export function scheduleFor(dateKey, daySchedules, display) {
  const set = daySchedules?.[dateKey];
  if (set && set !== "auto") return { key: set, manual: true };
  const [y, m, d] = dateKey.split("-").map(Number);
  const w = new Date(y, m - 1, d).getDay();
  if (w === 0 || w === 6) return { key: "off", manual: false };
  if (+(display?.minDayWeekday ?? 3) === w) return { key: "early", manual: false };
  return { key: "regular", manual: false };
}

function mondayKeyOf(d) {
  const m = new Date(d); m.setHours(0, 0, 0, 0);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  const p = n => String(n).padStart(2, "0");
  return `${m.getFullYear()}-${p(m.getMonth() + 1)}-${p(m.getDate())}`;
}

/**
 * Turn the display's "Download settings" file into what the dashboard stores.
 * Device-only parts (volumes, the song file, the GitHub settings, today's
 * live done-board level) are left behind.
 */
export function convertDisplayBackup(raw) {
  if (!raw || typeof raw !== "object" || !raw.schedules || !Array.isArray(raw.classes)) {
    throw new Error("That isn’t a settings file from the classroom display. In the display, open Settings → Test & backup → Download settings.");
  }
  const display = {};
  for (const k of DISPLAY_KEYS) if (k in raw) display[k] = clone(raw[k]);
  if (raw.done) display.done = { show: raw.done.show !== false, defaultLevel: +raw.done.defaultLevel || 1 };

  const assemblyDays = String(raw.assemblyDates || "").split(/[\s,]+/)
    .filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s));

  let roar = null;
  const links = raw.roarLinks || {};
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw.roarWeek || "") && [1, 2, 3, 4, 5].some(d => String(links[d] || "").trim())) {
    roar = { monday: raw.roarWeek, links: { ...links } };
  }

  const skipped = [];
  if (raw.fridaySong || raw.songVolume !== undefined) skipped.push("the Friday song and volumes (they stay on each device)");
  if (raw.gh?.owner) skipped.push("the GitHub connection (each device is paired separately)");

  return { display: withDefaults(display), assemblyDays, roar, skipped, currentWeek: mondayKeyOf(new Date()) };
}
