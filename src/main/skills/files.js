// Folder skills: the avatar may only touch folders the user added in
// Pengaturan -> Folder, each "read" (look and read) or "write" (also create
// and change text files). Every path is resolved inside its folder; anything
// that points outside (.., another drive, a link) is refused.
const fs = require("fs");
const path = require("path");
const { shell } = require("electron");
const settings = require("../settings");

const done = (say, data) => ({ ok: true, say, ...(data ? { data } : {}) });
const fail = (say) => ({ ok: false, say });

const TEXT_EXT = new Set([
  ".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".log", ".xml", ".yaml", ".yml", ".ini", ".cfg", ".env.example",
  ".html", ".htm", ".css", ".js", ".ts", ".tsx", ".jsx", ".py", ".java", ".c", ".cpp", ".h", ".cs", ".go", ".rs", ".php",
  ".rb", ".sql", ".sh", ".bat", ".ps1", ".srt", ".vtt",
]);
const MAX_READ = 8000;
const MAX_FILE = 2 * 1024 * 1024;
const SKIP_DIRS = new Set(["node_modules", ".git", "$RECYCLE.BIN", "System Volume Information"]);

const folders = () => settings.get().folders;
const label = (f) => path.basename(f.path) || f.path;

/** The allowed folder the brain named (by folder name, or its full path). */
function pickFolder(name) {
  const list = folders();
  if (!list.length) return null;
  if (!name) return list.length === 1 ? list[0] : null;
  const n = String(name).toLowerCase();
  return (
    list.find((f) => label(f).toLowerCase() === n) ||
    list.find((f) => path.normalize(f.path).toLowerCase() === path.normalize(String(name)).toLowerCase()) ||
    list.find((f) => label(f).toLowerCase().includes(n)) ||
    null
  );
}

/** Absolute path inside the folder, or null if it would leave it. */
function resolveIn(folder, rel = "") {
  let root = path.resolve(folder.path);
  try {
    root = fs.realpathSync.native(root); // the shared folder may itself be a link
  } catch {
    /* gone; nothing below will exist either */
  }
  let target = path.resolve(root, String(rel || "").replace(/^[\\/]+/, ""));
  try {
    target = fs.realpathSync.native(target);
  } catch {
    /* may not exist yet (write) */
  }
  const relative = path.relative(root, target);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return target;
}

function unknownFolder(name) {
  const list = folders();
  if (!list.length) return fail("Belum ada folder yang dibagikan ke aku. Tambahkan dulu di Pengaturan, bagian Folder.");
  return fail(`Aku cuma boleh buka folder ${list.map(label).join(", ")}${name ? `, bukan ${name}` : ""}.`);
}

const sizeText = (b) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : b > 1e3 ? `${Math.round(b / 1e3)} KB` : `${b} B`);

async function listFolder({ folder, path: rel }) {
  const f = pickFolder(folder);
  if (!f) return unknownFolder(folder);
  const dir = resolveIn(f, rel);
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return fail("Folder itu nggak ada.");
  const entries = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith(".") && !SKIP_DIRS.has(e.name))
    .slice(0, 80)
    .map((e) => {
      const full = path.join(dir, e.name);
      let st = null;
      try {
        st = fs.statSync(full);
      } catch {
        /* ignore */
      }
      return {
        name: e.name,
        type: e.isDirectory() ? "folder" : "file",
        ...(st && !e.isDirectory() ? { size: sizeText(st.size) } : {}),
        ...(st ? { modified: st.mtime.toISOString().slice(0, 10) } : {}),
      };
    });
  return done(`Ada ${entries.length} item di ${rel || label(f)}.`, { folder: label(f), path: rel || "", entries });
}

async function findFiles({ query, folder }) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return fail("Mau cari file apa?");
  const roots = folder ? [pickFolder(folder)].filter(Boolean) : folders();
  if (!roots.length) return unknownFolder(folder);
  const hits = [];
  let visited = 0;
  for (const f of roots) {
    const stack = [{ dir: path.resolve(f.path), depth: 0 }];
    while (stack.length && hits.length < 30 && visited < 20000) {
      const { dir, depth } = stack.pop();
      let entries = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const e of entries) {
        visited++;
        if (e.name.startsWith(".") || SKIP_DIRS.has(e.name)) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (depth < 6 && !e.isSymbolicLink()) stack.push({ dir: full, depth: depth + 1 });
        }
        if (e.name.toLowerCase().includes(q)) {
          hits.push({ folder: label(f), path: path.relative(f.path, full).split(path.sep).join("/"), type: e.isDirectory() ? "folder" : "file" });
          if (hits.length >= 30) break;
        }
      }
    }
  }
  return hits.length
    ? done(`Aku menemukan ${hits.length} file yang cocok dengan "${query}".`, { matches: hits })
    : done(`Nggak ada file yang namanya mengandung "${query}".`, { matches: [] });
}

async function readFile({ folder, path: rel }) {
  const f = pickFolder(folder);
  if (!f) return unknownFolder(folder);
  const file = resolveIn(f, rel);
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return fail("File itu nggak ada.");
  const ext = path.extname(file).toLowerCase();
  if (!TEXT_EXT.has(ext)) return fail(`Aku baru bisa membaca file teks. File ${ext || "ini"} bisa aku bukakan saja.`);
  const st = fs.statSync(file);
  if (st.size > MAX_FILE) return fail("Filenya terlalu besar untuk aku baca.");
  const content = fs.readFileSync(file, "utf8");
  return done(`Aku sudah baca ${path.basename(file)}.`, {
    file: path.basename(file),
    size: sizeText(st.size),
    truncated: content.length > MAX_READ,
    content: content.slice(0, MAX_READ),
  });
}

async function writeFile({ folder, path: rel, text, append }, ctx) {
  const f = pickFolder(folder);
  if (!f) return unknownFolder(folder);
  if (f.mode !== "write") return fail(`Folder ${label(f)} cuma boleh aku baca, bukan aku ubah. Izinnya bisa diganti di Pengaturan.`);
  const file = resolveIn(f, rel);
  if (!file || !rel) return fail("Nama filenya nggak valid.");
  const ext = path.extname(file).toLowerCase() || ".txt";
  if (!TEXT_EXT.has(ext)) return fail("Aku cuma bisa menulis file teks.");
  const body = String(text ?? "").slice(0, 200000);
  const exists = fs.existsSync(file);
  if (exists && !append && settings.get().confirmRisky) {
    const ok = await ctx.confirm?.(`Timpa file "${path.relative(f.path, file)}" di folder ${label(f)}?`);
    if (!ok) return fail("Oke, filenya nggak aku ubah.");
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (append) fs.appendFileSync(file, (exists ? "\n" : "") + body, "utf8");
  else fs.writeFileSync(file, body, "utf8");
  return done(append ? `Sudah aku tambahkan ke ${path.basename(file)}.` : `Sudah aku simpan di ${path.basename(file)}.`, {
    file: path.relative(f.path, file).split(path.sep).join("/"),
  });
}

async function openFile({ folder, path: rel }) {
  const f = pickFolder(folder);
  if (!f) return unknownFolder(folder);
  const target = resolveIn(f, rel);
  if (!target || !fs.existsSync(target)) return fail("File itu nggak ada.");
  const err = await shell.openPath(target);
  return err ? fail("File itu nggak bisa dibuka.") : done(`Aku buka ${path.basename(target)}.`);
}

module.exports = {
  list_folder: listFolder,
  find_files: findFiles,
  read_file: readFile,
  write_file: writeFile,
  open_file: openFile,
  _test: { resolveIn, pickFolder },
};
