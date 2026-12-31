// Voice providers.
//
//   speak(text) -> mp3 Buffer, or null to let the companion use Windows voices
//   transcribe(bytes, mime) -> text
//
// Conversia goes through the Conversia server (needs sign-in). ElevenLabs,
// Fish Audio and OpenAI are called straight from this PC with the user's own
// API key (secrets.js). "windows" speaks with the voices built into Windows,
// offline.
const settings = require("../settings");
const secrets = require("../secrets");
const api = require("../api");
const auth = require("../auth");
const { listenLanguage } = require("../brain/modes");

const TTS_LABELS = {
  conversia: "Conversia Cloud",
  elevenlabs: "ElevenLabs",
  fishaudio: "Fish Audio",
  openai: "OpenAI",
  windows: "Suara Windows (lokal, offline)",
};
const STT_LABELS = {
  conversia: "Conversia Cloud",
  elevenlabs: "ElevenLabs Scribe",
  openai: "OpenAI Whisper",
};

class VoiceError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

async function post(url, { headers = {}, json, form, timeout = 45000, binary = false }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      method: "POST",
      signal: ctrl.signal,
      headers: { ...(json ? { "Content-Type": "application/json" } : {}), ...headers },
      body: json ? JSON.stringify(json) : form,
    });
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      let msg = t.slice(0, 200);
      try {
        const j = JSON.parse(t);
        msg = j?.detail?.message || j?.detail || j?.error?.message || j?.message || msg;
      } catch {
        /* not JSON */
      }
      throw new VoiceError(typeof msg === "string" ? msg : JSON.stringify(msg), `http_${res.status}`);
    }
    return binary ? Buffer.from(await res.arrayBuffer()) : res.json();
  } catch (e) {
    if (e instanceof VoiceError) throw e;
    throw new VoiceError(e.name === "AbortError" ? "Waktu habis" : "Tidak bisa terhubung", e.name === "AbortError" ? "timeout" : "offline");
  } finally {
    clearTimeout(timer);
  }
}

const key = (name) => {
  const k = secrets.get(name);
  if (!k) throw new VoiceError("API key belum diisi", "no_key");
  return k;
};

// ------------------------------------------------------------------ TTS ----
async function elevenVoices() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": key("elevenlabs") }, signal: ctrl.signal });
    if (!res.ok) throw new VoiceError(`HTTP ${res.status}`, `http_${res.status}`);
    const data = await res.json();
    return (data?.voices || []).map((v) => ({ id: v.voice_id, name: v.name }));
  } finally {
    clearTimeout(timer);
  }
}

async function speakWith(provider, text) {
  const s = settings.get();
  const t = String(text || "").slice(0, 1200);
  switch (provider) {
    case "windows":
      return null;
    case "conversia":
      if (!auth.getState().loggedIn) throw new VoiceError("Masuk dulu untuk memakai suara Conversia", "not_logged_in");
      return api.tts(t, s.voiceStyle, s.voiceName);
    case "elevenlabs": {
      let voiceId = s.elevenVoiceId;
      if (!voiceId) voiceId = (await elevenVoices())[0]?.id;
      if (!voiceId) throw new VoiceError("Belum ada suara di akun ElevenLabs", "no_voice");
      return post(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
        headers: { "xi-api-key": key("elevenlabs"), Accept: "audio/mpeg" },
        json: { text: t, model_id: s.elevenModel },
        binary: true,
      });
    }
    case "fishaudio":
      return post("https://api.fish.audio/v1/tts", {
        headers: { Authorization: `Bearer ${key("fishaudio")}`, model: s.fishModel },
        json: { text: t, format: "mp3", ...(s.fishVoiceId ? { reference_id: s.fishVoiceId } : {}) },
        binary: true,
      });
    case "openai":
      return post("https://api.openai.com/v1/audio/speech", {
        headers: { Authorization: `Bearer ${key("openai")}` },
        json: {
          model: "gpt-4o-mini-tts",
          voice: s.openaiVoice,
          input: t,
          response_format: "mp3",
          instructions:
            s.voiceStyle === "cute"
              ? "Speak like a cute, cheerful young woman, bright and warm. Use native pronunciation for the language of the text (Indonesian, English, Mandarin, Japanese or Korean)."
              : "Speak warmly and naturally, with native pronunciation for the language of the text.",
        },
        binary: true,
      });
    default:
      return null;
  }
}

/**
 * Speaks with the chosen provider. If it fails, falls back to the Conversia
 * voice (when signed in), then to Windows voices (null).
 */
async function speak(text) {
  const s = settings.get();
  if (!s.voiceReplies) return null;
  try {
    return await speakWith(s.ttsProvider, text);
  } catch (e) {
    console.warn(`tts ${s.ttsProvider} failed:`, e.message);
    if (s.ttsProvider !== "conversia" && s.ttsProvider !== "windows" && auth.getState().loggedIn) {
      try {
        return await speakWith("conversia", text);
      } catch {
        /* fall through */
      }
    }
    return null;
  }
}

// ------------------------------------------------------------------ STT ----
const extFor = (mime) => (mime.includes("ogg") ? "ogg" : mime.includes("wav") ? "wav" : mime.includes("mp4") ? "m4a" : "webm");

async function transcribeWith(provider, bytes, mime = "audio/webm") {
  const s = settings.get();
  // Practising a language on the Talk page: listen for that language.
  const lang = listenLanguage(s);
  // Speech recognition "mix" (2+ languages), except while practising one language
  const practising = lang !== s.language;
  const mixed = !practising && Array.isArray(s.speechLanguages) && new Set(s.speechLanguages).size > 1 ? [...new Set(s.speechLanguages)] : null;
  if (provider === "conversia") return api.stt(bytes, mime, lang, mixed);
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: mime }), `speech.${extFor(mime)}`);
  if (provider === "elevenlabs") {
    form.append("model_id", "scribe_v1");
    const data = await post("https://api.elevenlabs.io/v1/speech-to-text", { headers: { "xi-api-key": key("elevenlabs") }, form });
    return String(data?.text || "").trim();
  }
  if (provider === "openai") {
    form.append("model", "gpt-4o-mini-transcribe");
    if (!mixed) form.append("language", lang);
    else form.append("prompt", "Voice command; the speaker may switch between these languages: " + mixed.join(", ") + ".");
    if (lang === "id" && !mixed) form.append("prompt", "Perintah suara untuk asisten desktop Conversia. Istilah: volume, suara, buka, YouTube, Spotify, putar.");
    const data = await post("https://api.openai.com/v1/audio/transcriptions", { headers: { Authorization: `Bearer ${key("openai")}` }, form });
    return String(data?.text || "").trim();
  }
  throw new VoiceError("Penyedia tidak dikenal", "unknown");
}

/** Transcribes with the chosen provider, falling back to Conversia when signed in. */
async function transcribe(bytes, mime) {
  const s = settings.get();
  try {
    return await transcribeWith(s.sttProvider, bytes, mime);
  } catch (e) {
    if (s.sttProvider !== "conversia" && auth.getState().loggedIn) {
      console.warn(`stt ${s.sttProvider} failed, using Conversia:`, e.message);
      return transcribeWith("conversia", bytes, mime);
    }
    throw e;
  }
}

/** Does this setup need the Conversia account to listen? */
const sttNeedsLogin = () => settings.get().sttProvider === "conversia";

module.exports = { speak, speakWith, transcribe, sttNeedsLogin, elevenVoices, TTS_LABELS, STT_LABELS, VoiceError };
