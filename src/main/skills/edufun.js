// edufun_course: Talk and Edufun are one. The character opens a course the
// user made on the Edufun page, or makes a new one when asked out loud. The
// class runs in the web classroom (?from=talk starts the lesson right away).
//
// Making a course takes one AI message and can take a while, so it runs in
// the background: the character answers at once, then tells the user (through
// ctx.announce) when the course is ready and opens it.

const done = (say, data) => ({ ok: true, say, ...(data ? { data } : {}) });
const fail = (say) => ({ ok: false, say });

const LEVELS = ["beginner", "intermediate", "advanced"];
const LANGS = ["id", "en", "zh"];

/** deps (for tests): { edufun, openExternal, loggedIn(), tutorName(), language() } */
function makeEdufunCourse(deps) {
  let making = null;

  return async function edufunCourse(args, ctx = {}) {
    if (!deps.loggedIn()) return fail("Masuk ke akun Conversia dulu ya, supaya aku bisa buka kursus Edufun kamu.");
    const action = args.action === "create" ? "create" : "open";

    if (action === "open") {
      const id = Number(args.course_id);
      const courses = await deps.edufun.list({ fresh: true });
      const course = courses.find((c) => c.id === id);
      if (!course) {
        await deps.openExternal(deps.edufun.homeUrl());
        return fail("Kursus itu nggak ketemu. Aku buka halaman Edufun ya, kamu bisa pilih dari sana.");
      }
      await deps.openExternal(`${deps.edufun.learnUrl(course)}?from=talk`);
      return done(`Oke, aku buka kelas ${deps.edufun.titleOf(course)} ya. Kita lanjut belajar di sana.`, { course_id: course.id });
    }

    const goal = String(args.goal || "").trim().slice(0, 500);
    if (!goal) return fail("Mau belajar apa? Bilang topiknya ya, nanti aku buatkan kursusnya.");
    if (making) return fail("Aku masih membuat kursus yang tadi, tunggu sebentar ya.");
    const body = {
      goal,
      level: LEVELS.includes(args.level) ? args.level : "beginner",
      language: LANGS.includes(args.language) ? args.language : LANGS.includes(deps.language()) ? deps.language() : "id",
      name: deps.tutorName(),
    };
    making = deps.edufun
      .create(body)
      .then(async (course) => {
        if (!course) throw new Error("no course");
        ctx.announce?.(`Kursus ${deps.edufun.titleOf(course)} sudah siap. Aku buka kelasnya ya!`);
        await deps.openExternal(`${deps.edufun.learnUrl(course)}?from=talk`);
      })
      .catch((e) => {
        ctx.announce?.(
          e?.status === 402
            ? "Kuota Conversia bulan ini sudah habis, jadi kursusnya belum bisa dibuat."
            : "Maaf, kursusnya gagal dibuat. Coba minta lagi sebentar lagi ya.",
        );
      })
      .finally(() => {
        making = null;
      });
    return done(`Siap, aku buatkan kursus tentang ${goal}. Sebentar ya, nanti aku kabari kalau sudah siap.`, { creating: true });
  };
}

module.exports = { makeEdufunCourse };
