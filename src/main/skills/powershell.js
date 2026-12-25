// A long-lived, hidden PowerShell process for Windows system control.
// Starting PowerShell and compiling the C# helpers costs ~1-2 s, so we do it
// once and then send each command over stdin. Scripts and arguments travel
// base64-encoded, so user text can never break out into PowerShell code.

const { spawn } = require("child_process");

// Core Audio (master volume / mute) and media keys.
const CSHARP = String.raw`
using System;
using System.Runtime.InteropServices;

namespace ConversiaDesktop {
  [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr p);
    int UnregisterControlChangeNotify(IntPtr p);
    int GetChannelCount(out int c);
    int SetMasterVolumeLevel(float level, Guid ctx);
    int SetMasterVolumeLevelScalar(float level, Guid ctx);
    int GetMasterVolumeLevel(out float level);
    int GetMasterVolumeLevelScalar(out float level);
    int SetChannelVolumeLevel(uint ch, float level, Guid ctx);
    int SetChannelVolumeLevelScalar(uint ch, float level, Guid ctx);
    int GetChannelVolumeLevel(uint ch, out float level);
    int GetChannelVolumeLevelScalar(uint ch, out float level);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, Guid ctx);
    int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
  }

  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
  }

  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
  }

  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
  class MMDeviceEnumerator { }

  public static class Audio {
    static IAudioEndpointVolume Endpoint() {
      var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
      IMMDevice device;
      Marshal.ThrowExceptionForHR(enumerator.GetDefaultAudioEndpoint(0, 1, out device));
      Guid iid = typeof(IAudioEndpointVolume).GUID;
      object o;
      Marshal.ThrowExceptionForHR(device.Activate(ref iid, 23, IntPtr.Zero, out o));
      return (IAudioEndpointVolume)o;
    }
    public static int GetVolume() {
      float v; Marshal.ThrowExceptionForHR(Endpoint().GetMasterVolumeLevelScalar(out v));
      return (int)Math.Round(v * 100);
    }
    public static int SetVolume(int level) {
      level = Math.Max(0, Math.Min(100, level));
      var ep = Endpoint();
      Marshal.ThrowExceptionForHR(ep.SetMasterVolumeLevelScalar(level / 100f, Guid.Empty));
      if (level > 0) ep.SetMute(false, Guid.Empty);
      return level;
    }
    public static bool GetMute() {
      bool m; Marshal.ThrowExceptionForHR(Endpoint().GetMute(out m)); return m;
    }
    public static bool SetMute(bool m) {
      Marshal.ThrowExceptionForHR(Endpoint().SetMute(m, Guid.Empty)); return m;
    }
  }

  public static class Keys {
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    public static void Press(byte vk) {
      keybd_event(vk, 0, 1, UIntPtr.Zero);
      keybd_event(vk, 0, 3, UIntPtr.Zero);
    }
  }
}
`;

const b64 = (s) => Buffer.from(s, "utf8").toString("base64");

class PowerShellWorker {
  constructor() {
    this.proc = null;
    this.queue = [];
    this.current = null;
    this.buffer = "";
    this.seq = 0;
  }

  ensure() {
    if (this.proc) return;
    this.proc = spawn(
      "powershell.exe",
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "-"],
      { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
    );
    this.proc.stdout.setEncoding("utf8");
    this.proc.stdout.on("data", (d) => this.onData(d));
    this.proc.stderr.on("data", () => {});
    this.proc.on("exit", () => {
      this.proc = null;
      this.buffer = "";
      if (this.current) {
        this.current.reject(new Error("PowerShell exited"));
        clearTimeout(this.current.timer);
        this.current = null;
      }
      this.pump();
    });
    this.proc.stdin.write(
      "$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8\n" +
        `Add-Type -TypeDefinition ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(CSHARP)}')))\n`,
    );
  }

  onData(d) {
    this.buffer += d;
    if (!this.current) return;
    const { id } = this.current;
    const start = this.buffer.indexOf(`<<<${id}>>>`);
    const end = this.buffer.indexOf(`<<<END${id}>>>`);
    if (start === -1 || end === -1) return;
    const json = this.buffer.slice(start + `<<<${id}>>>`.length, end);
    this.buffer = this.buffer.slice(end + `<<<END${id}>>>`.length);
    const job = this.current;
    this.current = null;
    clearTimeout(job.timer);
    try {
      const out = JSON.parse(json);
      if (out.ok) job.resolve(out.data);
      else job.reject(new Error(out.error || "PowerShell error"));
    } catch (e) {
      job.reject(e);
    }
    this.pump();
  }

  pump() {
    if (this.current || !this.queue.length) return;
    this.ensure();
    const job = this.queue.shift();
    this.current = job;
    job.timer = setTimeout(() => {
      // A stuck command: kill the worker; the exit handler rejects the job.
      try {
        this.proc?.kill();
      } catch {
        /* ignore */
      }
    }, job.timeout);
    const line =
      `$__s=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(job.script)}'));` +
      `$__a=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(JSON.stringify(job.args ?? {}))}'))|ConvertFrom-Json;` +
      `try{$__r=& ([scriptblock]::Create($__s)) $__a;$__o=@{ok=$true;data=$__r}}catch{$__o=@{ok=$false;error=$_.Exception.Message}};` +
      `[Console]::Out.Write('<<<${job.id}>>>'+($__o|ConvertTo-Json -Compress -Depth 6)+'<<<END${job.id}>>>');[Console]::Out.Flush()\n`;
    this.proc.stdin.write(line);
  }

  /** Runs `script` (receives the args object as $args[0]); resolves with its output. */
  run(script, args, timeout = 20000) {
    if (process.platform !== "win32") {
      return Promise.reject(new Error("Windows only"));
    }
    return new Promise((resolve, reject) => {
      this.queue.push({ id: ++this.seq, script, args, timeout, resolve, reject });
      this.pump();
    });
  }

  warmUp() {
    if (process.platform === "win32") this.run("1").catch(() => {});
  }

  dispose() {
    try {
      this.proc?.kill();
    } catch {
      /* ignore */
    }
  }
}

module.exports = new PowerShellWorker();
