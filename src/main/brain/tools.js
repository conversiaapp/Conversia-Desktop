// Tools the assistant's brain can call. The PC tools are a copy of
// DESKTOP_TOOLS in Conversia-Backend/controller/DesktopAssistantController.js
// (keep them in step); the folder tools are desktop-only and are sent to the
// Conversia server with each request, so every brain gets the same list.
// Each tool belongs to a capability the user can switch off in Pengaturan.

const FOLDERS = [
  "downloads",
  "documents",
  "desktop",
  "pictures",
  "music",
  "videos",
  "home",
];

const fn = (name, description, properties = {}, required = []) => ({
  type: "function",
  function: {
    name,
    description,
    parameters: { type: "object", properties, required },
  },
});

const PC_TOOLS = [
  fn(
    "set_volume",
    "Set the PC master volume to an exact level.",
    { level: { type: "integer", minimum: 0, maximum: 100 } },
    ["level"],
  ),
  fn(
    "change_volume",
    "Turn the PC volume up or down relative to the current level. Use step 10 unless the user says a lot/a little.",
    {
      direction: { type: "string", enum: ["up", "down"] },
      step: { type: "integer", minimum: 1, maximum: 100 },
    },
    ["direction"],
  ),
  fn(
    "set_mute",
    "Mute or unmute the PC speakers.",
    { muted: { type: "boolean" } },
    ["muted"],
  ),
  fn(
    "media_control",
    "Control whatever media is playing (Spotify, YouTube, etc.).",
    {
      action: {
        type: "string",
        enum: ["play_pause", "next", "previous", "stop"],
      },
    },
    ["action"],
  ),
  fn(
    "set_brightness",
    "Set laptop screen brightness (built-in displays only).",
    { level: { type: "integer", minimum: 0, maximum: 100 } },
    ["level"],
  ),
  fn(
    "open_app",
    "Open an installed application by its common name, e.g. 'notepad', 'calculator', 'chrome', 'spotify', 'word', 'settings'.",
    { name: { type: "string" } },
    ["name"],
  ),
  fn(
    "close_app",
    "Politely close an application window (the app may ask to save).",
    { name: { type: "string" } },
    ["name"],
  ),
  fn(
    "open_url",
    "Open a website in the default browser. Use a full https URL.",
    { url: { type: "string" } },
    ["url"],
  ),
  fn(
    "web_search",
    "Search the web or YouTube in the default browser.",
    {
      query: { type: "string" },
      site: { type: "string", enum: ["google", "youtube"] },
    },
    ["query"],
  ),
  fn(
    "play_youtube",
    "Play a video or song on YouTube right away (opens the top result). Use this for 'putar/play/setel/tonton X'. Use web_search with site youtube only when the user wants to browse results.",
    { query: { type: "string" } },
    ["query"],
  ),
  fn(
    "change_avatar",
    "Switch the assistant's avatar. Leave name empty to show the avatar picker.",
    {
      name: {
        type: "string",
        enum: ["Fu Xuan", "Ice Girl", "Mao", "Luna", "Nova", "Iris", "Mia", "Sophia"],
      },
    },
  ),
  fn(
    "open_folder",
    "Open a standard user folder in the file manager.",
    { folder: { type: "string", enum: FOLDERS } },
    ["folder"],
  ),
  fn("take_screenshot", "Capture the whole screen and save it as a PNG."),
  fn("lock_screen", "Lock the computer."),
  fn("show_desktop", "Minimize all windows to show the desktop."),
  fn(
    "get_system_status",
    "Read battery, memory, CPU, uptime, volume or brightness. Use this before answering questions about the PC's state.",
    {
      topic: {
        type: "string",
        enum: ["battery", "memory", "cpu", "uptime", "volume", "brightness", "all"],
      },
    },
    ["topic"],
  ),
  fn(
    "set_timer",
    "Start a timer, or a reminder in N seconds/minutes/hours from now. The avatar will speak and notify when it ends. Kept across restarts.",
    {
      seconds: { type: "integer", minimum: 1, maximum: 86400 },
      label: { type: "string" },
    },
    ["seconds"],
  ),
  fn(
    "set_reminder",
    "Remind the user at a clock time (local time), e.g. 'remind me at 3 pm to call mom', 'tomorrow at 7 wake me'. Kept across restarts.",
    {
      time: { type: "string", description: "24-hour local time HH:MM, e.g. 15:00" },
      date: { type: "string", description: "Local date YYYY-MM-DD. Omit for the next time this clock time comes (today, or tomorrow if it has passed)." },
      label: { type: "string", description: "What to remind about, short" },
    },
    ["time"],
  ),
  fn("list_reminders", "List the upcoming reminders and timers."),
  fn(
    "cancel_reminder",
    "Cancel reminders or timers: those whose label contains the text, or all.",
    { label: { type: "string" }, all: { type: "boolean" } },
  ),
  fn(
    "get_weather",
    "Current weather and today's or tomorrow's forecast for a city. Without a city the user's default city is used.",
    { city: { type: "string" }, day: { type: "string", enum: ["today", "tomorrow"] } },
  ),
  fn(
    "copy_to_clipboard",
    "Put text on the clipboard.",
    { text: { type: "string" } },
    ["text"],
  ),
  fn(
    "create_note",
    "Save a short note to the user's 'Conversia Notes.txt' in Documents.",
    { text: { type: "string" } },
    ["text"],
  ),
  fn(
    "system_power",
    "Sleep, shut down or restart the PC, or cancel a pending shutdown. The desktop app always asks the user to confirm first.",
    {
      action: {
        type: "string",
        enum: ["sleep", "shutdown", "restart", "cancel_shutdown"],
      },
    },
    ["action"],
  ),
  fn(
    "pet",
    "Control the desktop pets that walk on the taskbar: Tororo (white cat), Hijiki (black cat), Wanko (dog in a bowl), Koharu and Haruto (chibi kids), Mochi (dog), Kero (frog), Piyo (bird), Pengu (penguin), Usagi (bunny). show = bring a pet out, hide = put it away (no name: all), come = run to the mouse, sleep/wake, jump, play, visit = sit next to you (the avatar). 'Tidurin kucingnya' means the pet, never the PC.",
    {
      action: { type: "string", enum: ["show", "hide", "come", "sleep", "wake", "jump", "play", "visit"] },
      name: { type: "string", description: "Pet name or kind, e.g. 'Hijiki' or 'kucing hitam'. Empty = every pet out now (or Tororo for show)." },
    },
    ["action"],
  ),
];

// ---- Edufun (only when signed in): Talk and Edufun are one. Same tool as
// EDUFUN_COURSE_TOOL in the backend's DesktopAssistantController.js.
const EDUFUN_TOOLS = [
  fn(
    "edufun_course",
    "Open one of the user's Edufun courses (see 'Edufun courses' in your notes) in the classroom, or create a new course when the user asks to learn a subject properly / asks for a course. For create, put what they want to learn in goal.",
    {
      action: { type: "string", enum: ["open", "create"] },
      course_id: { type: "integer", description: "For open: the course number from your notes" },
      goal: { type: "string", description: "For create: what the user wants to learn, in their words" },
      level: { type: "string", enum: ["beginner", "intermediate", "advanced"] },
      language: { type: "string", enum: ["id", "en", "zh"], description: "Language of the course; the user's language" },
    },
    ["action"],
  ),
];

// ---- local folders (only when the user allowed at least one folder)
const FILE_TOOLS = [
  fn(
    "list_folder",
    "List files and subfolders in one of the folders the user allowed (see 'Allowed folders'). Use path relative to that folder; empty path = the folder itself.",
    { folder: { type: "string", description: "Name of an allowed folder" }, path: { type: "string" } },
    ["folder"],
  ),
  fn(
    "find_files",
    "Search the allowed folders for files whose name contains the query (case-insensitive). Returns up to 30 matches.",
    { query: { type: "string" }, folder: { type: "string", description: "Optional: only this allowed folder" } },
    ["query"],
  ),
  fn(
    "read_file",
    "Read a text file (txt, md, csv, json, log, code...) from an allowed folder. Returns up to about 8000 characters.",
    { folder: { type: "string" }, path: { type: "string" } },
    ["folder", "path"],
  ),
  fn(
    "write_file",
    "Create or update a text file in an allowed folder that has write permission. The app asks the user before overwriting.",
    { folder: { type: "string" }, path: { type: "string" }, text: { type: "string" }, append: { type: "boolean" } },
    ["folder", "path", "text"],
  ),
  fn(
    "open_file",
    "Open a file or subfolder from an allowed folder with its default app.",
    { folder: { type: "string" }, path: { type: "string" } },
    ["folder"],
  ),
];

/** Capability each tool belongs to (Pengaturan -> Agent -> Kemampuan). */
const CAPABILITY = {
  set_volume: "media",
  change_volume: "media",
  set_mute: "media",
  media_control: "media",
  play_youtube: "media",
  set_brightness: "pc",
  take_screenshot: "pc",
  lock_screen: "pc",
  show_desktop: "pc",
  get_system_status: "pc",
  set_timer: "pc",
  set_reminder: "pc",
  list_reminders: "pc",
  cancel_reminder: "pc",
  get_weather: "web",
  copy_to_clipboard: "pc",
  create_note: "pc",
  change_avatar: "pc",
  pet: "pc",
  open_url: "web",
  web_search: "web",
  open_app: "apps",
  close_app: "apps",
  open_folder: "apps",
  system_power: "power",
  list_folder: "files",
  find_files: "files",
  read_file: "files",
  write_file: "files",
  open_file: "files",
  edufun_course: "web",
};

/** Tools for the current settings: switched-off capabilities and folder tools without folders are left out. */
function toolsFor(s, { edufun = false } = {}) {
  const memory = s.autoMemory !== false ? require("./memory").MEMORY_TOOLS : [];
  const all = [...PC_TOOLS, ...(s.folders?.length ? FILE_TOOLS : []), ...(edufun ? EDUFUN_TOOLS : []), ...memory];
  return all.filter((t) => s.capabilities?.[CAPABILITY[t.function.name]] !== false);
}

const allowed = (s, name) => s.capabilities?.[CAPABILITY[name]] !== false;

module.exports = { PC_TOOLS, FILE_TOOLS, EDUFUN_TOOLS, CAPABILITY, toolsFor, allowed };
