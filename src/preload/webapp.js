// Preload for the full Conversia web app window.
//
// Chrome's Web Speech recognition (webkitSpeechRecognition) needs Google's
// servers and does not work in Electron. Eight Conversia pages use it, so we
// install a compatible SpeechRecognition that records the mic and sends the
// clip to Conversia's own speech-to-text (/api/desktop/stt).

const { contextBridge, ipcRenderer, webFrame } = require("electron");

const trusted = ipcRenderer.sendSync("webapp:is-trusted");

if (trusted) {
  contextBridge.exposeInMainWorld("__conversiaDesktop", {
    isDesktop: true,
    transcribe: (bytes, mime) => ipcRenderer.invoke("voice:stt", bytes, mime),
  });

  const polyfill = function installDesktopSpeechRecognition() {
    if (window.__conversiaSpeechPolyfill) return;
    window.__conversiaSpeechPolyfill = true;
    const bridge = window.__conversiaDesktop;
    if (!bridge || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return;

    const makeList = (items) => {
      const list = items.slice();
      list.item = (i) => list[i];
      return list;
    };

    const pickMime = () =>
      ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported(m)) || "";

    class DesktopSpeechRecognition extends EventTarget {
      constructor() {
        super();
        this.lang = "id-ID";
        this.continuous = false;
        this.interimResults = false;
        this.maxAlternatives = 1;
        this.grammars = null;
        for (const t of ["start", "end", "result", "error", "nomatch", "audiostart", "audioend", "soundstart", "soundend", "speechstart", "speechend"]) {
          this["on" + t] = null;
        }
        this._active = false;
      }

      _emit(type, props) {
        const ev = new Event(type);
        if (props) Object.assign(ev, props);
        this.dispatchEvent(ev);
        const h = this["on" + type];
        if (typeof h === "function") {
          try {
            h.call(this, ev);
          } catch (e) {
            console.error(e);
          }
        }
      }

      start() {
        if (this._active) {
          throw new DOMException("recognition has already started", "InvalidStateError");
        }
        this._active = true;
        this._stop = false;
        this._abort = false;
        this._results = [];
        this._run();
      }

      stop() {
        this._stop = true;
        this._endSegment && this._endSegment();
      }

      abort() {
        this._abort = true;
        this._stop = true;
        this._endSegment && this._endSegment();
      }

      async _run() {
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
        } catch (e) {
          this._active = false;
          this._emit("error", { error: "not-allowed", message: String(e) });
          this._emit("end");
          return;
        }

        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        ctx.createMediaStreamSource(stream).connect(analyser);
        this._emit("start");
        this._emit("audiostart");

        try {
          do {
            const seg = await this._record(stream, analyser);
            if (this._abort) break;
            if (!seg) {
              if (!this.continuous) this._emit("error", { error: "no-speech", message: "No speech detected" });
              continue;
            }
            this._emit("speechend");
            const res = await bridge.transcribe(seg.bytes, seg.mime);
            if (this._abort) break;
            if (res && res.error) {
              const code = res.error === "not_logged_in" ? "not-allowed" : "network";
              this._emit("error", { error: code, message: res.error });
              break;
            }
            const text = (res && res.text ? res.text : "").trim();
            if (!text) {
              this._emit("nomatch");
              continue;
            }
            const alt = { transcript: text, confidence: 0.9 };
            const result = makeList([alt]);
            result.isFinal = true;
            this._results.push(result);
            this._emit("result", { resultIndex: this._results.length - 1, results: makeList(this._results) });
          } while (this.continuous && !this._stop);
        } finally {
          stream.getTracks().forEach((t) => t.stop());
          ctx.close().catch(() => {});
          this._active = false;
          this._emit("audioend");
          this._emit("end");
        }
      }

      // Records one utterance; resolves null when nothing was said.
      _record(stream, analyser) {
        return new Promise((resolve) => {
          const mime = pickMime();
          const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
          const chunks = [];
          const buf = new Float32Array(analyser.fftSize);
          const t0 = performance.now();
          let floor = 0;
          let floorN = 0;
          let spoke = false;
          let lastVoice = 0;
          let finished = false;

          const finish = () => {
            if (finished) return;
            finished = true;
            this._endSegment = null;
            clearInterval(timer);
            if (rec.state !== "inactive") rec.stop();
          };
          this._endSegment = finish;

          rec.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
          rec.onstop = async () => {
            if (!spoke || !chunks.length) return resolve(null);
            const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
            resolve({ bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type });
          };

          const timer = setInterval(() => {
            analyser.getFloatTimeDomainData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
            const rms = Math.sqrt(sum / buf.length);
            const now = performance.now();
            if (now - t0 < 300) {
              floor += rms;
              floorN++;
              return;
            }
            const threshold = Math.max(0.012, (floor / Math.max(1, floorN)) * 2.5);
            if (rms > threshold) {
              if (!spoke) {
                this._emit("soundstart");
                this._emit("speechstart");
              }
              spoke = true;
              lastVoice = now;
            }
            if (spoke && now - lastVoice > 1100) finish();
            else if (!spoke && now - t0 > 8000) finish();
            else if (now - t0 > 25000) finish();
          }, 50);

          rec.start(200);
        });
      }
    }

    window.SpeechRecognition = DesktopSpeechRecognition;
    window.webkitSpeechRecognition = DesktopSpeechRecognition;
  };

  if (typeof contextBridge.executeInMainWorld === "function") {
    contextBridge.executeInMainWorld({ func: polyfill });
  } else {
    webFrame.executeJavaScript(`(${polyfill.toString()})()`);
  }
}
