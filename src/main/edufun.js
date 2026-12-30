// Edufun courses from the desktop: the same courses as the web Edufun page
// (Conversia-Backend /api/edufun). Talk and Edufun are one: the character can
// open a course the user made, or make a new one when asked out loud. The
// class itself opens in the browser (web classroom), with the same character.
const api = require("./api");
const auth = require("./auth");
const settings = require("./settings");

const CACHE_MS = 2 * 60 * 1000;
let cache = { at: 0, list: [] };

/** The user's courses (cached for 2 minutes); [] when signed out or offline. */
async function list({ fresh = false } = {}) {
  if (!auth.getState().loggedIn) return [];
  if (!fresh && Date.now() - cache.at < CACHE_MS) return cache.list;
  try {
    const data = await api.call("/api/edufun/courses", { method: "GET", timeout: 15000 });
    cache = { at: Date.now(), list: Array.isArray(data?.courses) ? data.courses : [] };
  } catch {
    cache = { at: Date.now(), list: cache.list };
  }
  return cache.list;
}

const titleOf = (c) => c?.curriculum?.title || c?.title || "Edufun";

/** One line for the brain: the courses it may open (edufun_course). */
function notesFor(courses) {
  if (!courses.length) return "Edufun: the user has no courses yet. If they want to learn a subject properly, offer to make one (edufun_course action=create).";
  const lines = courses.slice(0, 8).map((c) => {
    const total = c.curriculum?.chapters?.length || 0;
    const done = c.progress?.done?.length || 0;
    return `#${c.id} "${titleOf(c)}" (${done} of ${total} chapters done)`;
  });
  return `Edufun courses the user made (open one with edufun_course action=open and its number): ${lines.join("; ")}.`;
}

const webRoot = (base) => String(base || "https://app.conversia.digital").replace(/\/+$/, "");

/** The web Edufun page. */
function homeUrl(base = settings.get().frontendUrl) {
  return `${webRoot(base)}/chat/edufun`;
}

/** Web classroom for a course: the chapter they were on, else the first one not done. */
function learnUrl(c, base = settings.get().frontendUrl) {
  const chapters = c.curriculum?.chapters || [];
  const done = new Set(c.progress?.done || []);
  const id = c.progress?.current?.chapterId || chapters.find((ch) => !done.has(ch.id))?.id || chapters[0]?.id;
  return `${webRoot(base)}/chat/edufun/course/${c.id}${id ? `/learn/${id}` : ""}`;
}

/** Makes a course (one AI message, like on the Edufun page). */
async function create({ goal, level, language, name }) {
  const data = await api.call("/api/edufun/courses", { json: { goal, level, language, name }, timeout: 120000 });
  const course = data?.course;
  if (course) cache = { at: Date.now(), list: [course, ...cache.list.filter((c) => c.id !== course.id)] };
  return course;
}

module.exports = { list, notesFor, learnUrl, homeUrl, create, titleOf, _reset: () => (cache = { at: 0, list: [] }) };
