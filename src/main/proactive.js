// The character starts talking on its own, like on the web Talk page
// (Conversia-Frontend AssistantPage "proactive"): the same shared settings and
// the same rules.
//
//   opener: when the app starts (proactive && greetOnOpen), the character opens
//           the chosen activity (talkMode) with an AI line instead of the fixed
//           time-of-day greeting. The fixed greeting stays as the fallback.
//   nudges: after a conversation goes quiet, it says something that fits the
//           mode: after 70 s, then 140 s (40 s / 80 s when chatty), at most 2
//           in a row; never when chattiness is quiet or proactive is off. The
//           user talking resets the count. Nothing when they are away from the
//           PC or the avatar is hidden.
const modes = require("./brain/modes");

const MAX_NUDGES = 2;
const AWAY_S = 120; // system idle seconds: the user is not at the PC

/** Delay before nudge number n (0-based), or null when nudges are off. */
function nudgeDelay(s, n) {
  if (!s.proactive || s.chattiness === "quiet" || n >= MAX_NUDGES) return null;
  if (!modes.modeById(s.talkMode).nudge) return null;
  return (s.chattiness === "chatty" ? 40 : 70) * 1000 * (n + 1);
}

function openerCue(s) {
  const m = modes.modeById(s.talkMode);
  return `The user just turned on their PC / opened the app. Greet them warmly for the time of day, then: ${m.opener({ target: s.practiceLanguage })}`;
}

function nudgeCue(s) {
  const m = modes.modeById(s.talkMode);
  return `The user has been quiet for a while after your last words. On your own, ${m.nudge}. Do not repeat what you already said.`;
}

/**
 * deps: { settings, speakFirst(cue) -> line|null, say(line), canSpeak() -> bool,
 *         idleSeconds() -> number, setTimeout, clearTimeout }
 */
function createProactive(deps) {
  const st = { n: 0, timer: null, busy: false };
  const set = deps.setTimeout || setTimeout;
  const clear = deps.clearTimeout || clearTimeout;

  function stop() {
    if (st.timer) clear(st.timer);
    st.timer = null;
  }

  function arm() {
    stop();
    const delay = nudgeDelay(deps.settings.get(), st.n);
    if (delay == null) return;
    st.timer = set(fire, delay);
  }

  async function fire() {
    st.timer = null;
    const s = deps.settings.get();
    if (st.busy || !deps.canSpeak() || deps.idleSeconds() >= AWAY_S) return; // wait for the user again
    st.busy = true;
    try {
      const line = await deps.speakFirst(nudgeCue(s));
      if (!line) return;
      deps.say(line);
      st.n += 1;
      arm();
    } finally {
      st.busy = false;
    }
  }

  return {
    /** The user said something (or the character answered them): count again. */
    userTalked() {
      st.n = 0;
      arm();
    },
    /** The character said something on its own (opener): wait, then maybe nudge. */
    characterSpoke() {
      arm();
    },
    /** The AI opener line for the app start, or null (use the fixed greeting). */
    async opener() {
      const s = deps.settings.get();
      if (!s.proactive || !s.greetOnOpen) return null;
      const line = await deps.speakFirst(openerCue(s)).catch(() => null);
      if (line) this.characterSpoke();
      return line;
    },
    stop,
    _state: st,
  };
}

module.exports = { createProactive, nudgeDelay, openerCue, nudgeCue, MAX_NUDGES };
