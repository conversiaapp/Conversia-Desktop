// Tells whether a full-screen app (video, game, presentation) is in front, so
// the avatar and pets can step aside (KNOWN-ISSUES B6).
//
// Windows only. Uses SHQueryUserNotificationState, the same signal Windows
// uses to hold back notifications: QUNS_BUSY (full-screen app),
// QUNS_RUNNING_D3D_FULL_SCREEN (game) and QUNS_PRESENTATION_MODE count as
// full screen. One long-lived PowerShell process polls it every 1.5 s and
// prints a line only when it changes; nothing is spawned per check.

const { spawn } = require("child_process");

const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -Namespace Conversia -Name Quns -MemberDefinition '[DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int state);'
$last = -1
while ($true) {
  $s = 0
  [void][Conversia.Quns]::SHQueryUserNotificationState([ref]$s)
  $busy = if ($s -eq 2 -or $s -eq 3 -or $s -eq 4) { 1 } else { 0 }
  if ($busy -ne $last) { [Console]::Out.WriteLine("busy=$busy"); [Console]::Out.Flush(); $last = $busy }
  Start-Sleep -Milliseconds 1500
}
`;

/** Busy = 2, 3, 4. Exported for tests. */
function parseLine(line) {
  const m = /^busy=([01])$/.exec(String(line).trim());
  return m ? m[1] === "1" : null;
}

let child = null;
let restartTimer = null;
let stopped = false;

/** Calls onChange(true|false) whenever full-screen state changes. Returns stop(). */
function watch(onChange, { platform = process.platform, spawnImpl = spawn } = {}) {
  if (platform !== "win32") return () => {};
  stopped = false;
  const start = () => {
    if (stopped) return;
    const encoded = Buffer.from(SCRIPT, "utf16le").toString("base64");
    child = spawnImpl("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    let buf = "";
    child.stdout.on("data", (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const busy = parseLine(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (busy !== null) onChange(busy);
      }
    });
    child.on("error", () => {});
    child.on("exit", () => {
      child = null;
      // PowerShell died (killed, sleep/resume): try again later, never in a tight loop.
      if (!stopped) restartTimer = setTimeout(start, 30_000);
    });
  };
  start();
  return stop;
}

function stop() {
  stopped = true;
  clearTimeout(restartTimer);
  if (child) child.kill();
  child = null;
}

module.exports = { watch, stop, parseLine };
