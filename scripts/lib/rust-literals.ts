/**
 * Pembaca literal string Rust — dipakai bersama oleh `audit-list-bound.ts` dan
 * `audit-sql.ts`.
 *
 * MENGAPA INI BUKAN SEBUAH REGEX. Kedua gerbang itu dulu membaca `r#"…"#` SAJA,
 * sehingga setiap query yang ditulis sebagai string biasa tidak terlihat sama
 * sekali — termasuk ke-32 query `SNAPSHOT_SOURCES` di `turso.rs`, yang
 * seluruhnya berbentuk `sql: "SELECT * FROM …;"`. Keduanya melaporkan lulus
 * sambil tidak pernah membaca satu pun di antaranya: bentuk lulus palsu yang
 * sama persis dengan `schema-audit.ts` lama yang melaporkan "100% KONSISTEN"
 * atas nol tabel. Komentar di `audit-list-bound.ts` sudah memperingatkan lubang
 * ini untuk TypeScript; cabang Rust-nya tidak pernah ikut ditambal.
 *
 * MENGAPA MENAMBAHKAN REGEX KUTIP BIASA SAJA TIDAK CUKUP. Memasangkan `"`
 * secara buta akan desinkron pada tiga hal yang semuanya ada di repo ini, dan
 * sekali desinkron seluruh sisa berkas terbaca salah:
 *
 *   1. badan `r#"…"#` yang memuat `"` di dalamnya;
 *   2. komentar `//` dan blok komentar yang memuat kutip;
 *   3. literal char `'"'` — `turso.rs` memakai `trim_matches('"')`.
 *
 * Karena itu berkasnya ditelusuri sekali per karakter. Komentar dan literal
 * char dilewati sebagai bukan-literal, sehingga posisi tiap temuan tetap sahih
 * untuk penomoran baris maupun untuk pelipatan query yang dirakit bertahap.
 *
 * SATU SALINAN, BUKAN DUA. Fungsi ini sengaja hidup di `scripts/lib/` alih-alih
 * disalin ke masing-masing gerbang: dua salinan akan drift, dan drift pada
 * pembaca literal berarti salah satu gerbang diam-diam berhenti melihat
 * sebagian kodenya — persis cacat yang modul ini ada untuk memperbaikinya.
 */

export interface LiteralRust {
  /** Badan literal; escape `\n`, `\t`, `\"`, `\\` sudah dipulihkan. */
  isi: string;
  /** Posisi karakter pembuka literal di dalam sumber aslinya. */
  index: number;
  /** Literal mentah `r#"…"#`, yang di Rust tidak mengenal escape. */
  mentah: boolean;
}

export interface OpsiPetikRust {
  /**
   * Buang literal yang berada di dalam `#[cfg(test)]`.
   *
   * Berbeda dari TypeScript yang menaruh tesnya di berkas `*.test.ts`
   * tersendiri, tes Rust hidup di berkas yang sama dengan kode produksi.
   * `audit-list-bound` menyalakannya karena query di dalam tes hanya
   * menegaskan isi fixture berisi segelintir baris, dan menuduhnya berarti
   * menuduh kode yang benar. `audit-sql` MEMBIARKANNYA MATI: mem-`prepare`
   * SQL milik tes tetap berguna, dan mematikannya akan mengurangi cakupan
   * yang sudah dimiliki gerbang itu hari ini.
   */
  tanpaModulTes?: boolean;
  /** Peta makro string lintas modul (mis. `berlaku_sql`, `ingat_kontrak_jauh_sql`). */
  makroGlobal?: Map<string, string>;
}

/** Pulihkan escape Rust yang relevan untuk SQL. */
function lepasEscape(teks: string): string {
  return teks.replace(/\\(["'\\nrt0])/g, (_, ch: string) => {
    if (ch === "n") return "\n";
    if (ch === "r") return "\r";
    if (ch === "t") return "\t";
    if (ch === "0") return "\0";
    return ch;
  });
}

/**
 * Lipat isi argumen `concat!(...)` menjadi satu string bila seluruh argumennya
 * literal string atau panggilan makro tanpa-argumen yang diketahui.
 */
function evaluasiConcatIsi(
  isiArg: string,
  makro: Map<string, string>,
  kedalaman = 0,
): string | null {
  if (kedalaman > 8) return null;
  const gabungan: string[] = [];
  let pos = 0;
  while (pos < isiArg.length) {
    while (pos < isiArg.length && /[\s,]/.test(isiArg[pos] ?? "")) pos++;
    if (pos >= isiArg.length) break;
    if (isiArg[pos] === "/" && isiArg[pos + 1] === "/") {
      while (pos < isiArg.length && isiArg[pos] !== "\n") pos++;
      continue;
    }
    if (isiArg[pos] === "r") {
      let k = pos + 1;
      let pagar = 0;
      while (isiArg[k] === "#") {
        pagar++;
        k++;
      }
      if (isiArg[k] === '"') {
        const tutup = `"${"#".repeat(pagar)}`;
        const endRaw = isiArg.indexOf(tutup, k + 1);
        if (endRaw !== -1) {
          gabungan.push(isiArg.slice(k + 1, endRaw));
          pos = endRaw + tutup.length;
          continue;
        }
      }
    }
    if (isiArg[pos] === '"') {
      const startStr = pos + 1;
      let k = startStr;
      while (k < isiArg.length) {
        if (isiArg[k] === "\\") {
          k += 2;
          continue;
        }
        if (isiArg[k] === '"') break;
        k++;
      }
      if (k < isiArg.length) {
        gabungan.push(lepasEscape(isiArg.slice(startStr, k)));
        pos = k + 1;
        continue;
      }
    }
    const panggilan =
      /^(?:[a-z_][a-z0-9_]*::)*([a-z_][a-z0-9_]*)!\s*\(\s*\)/.exec(
        isiArg.slice(pos),
      );
    if (panggilan) {
      const namaMakro = panggilan[1] as string;
      const mentahMakro = makro.get(namaMakro);
      if (mentahMakro !== undefined) {
        const nilaiMakro = evaluasiBadanMakro(
          mentahMakro,
          makro,
          kedalaman + 1,
        );
        if (nilaiMakro === null) return null;
        gabungan.push(nilaiMakro);
        pos += panggilan[0].length;
        continue;
      }
    }
    return null;
  }
  return gabungan.length > 0 ? gabungan.join("") : null;
}

function evaluasiBadanMakro(
  badan: string,
  makro: Map<string, string>,
  kedalaman = 0,
): string | null {
  if (kedalaman > 8) return null;
  const trim = badan.trim();
  if (trim.startsWith("concat!")) {
    const blok = lipatConcatRust(trim, 0);
    if (!blok) return null;
    return evaluasiConcatIsi(blok.hasil.isi, makro, kedalaman + 1);
  }
  const mRaw = /^r(#+)"([\s\S]*)"\1$/.exec(trim);
  if (mRaw) return mRaw[2] as string;
  const mStr = /^"((?:[^"\\]|\\.)*)"$/.exec(trim);
  if (mStr) return lepasEscape(mStr[1] as string);
  return null;
}

/**
 * Ekstraksi makro Rust tanpa-argumen yang menghasilkan string atau `concat!(...)`.
 * Mengembalikan badan mentahnya agar makro yang memanggil makro lain bisa
 * dievaluasi setelah seluruh berkas dikumpulkan.
 */
export function ekstrakMakroString(sumber: string): Map<string, string> {
  const hasil = new Map<string, string>();
  const pola = /macro_rules!\s+([a-z_][a-z0-9_]*)\s*\{\s*\(\s*\)\s*=>\s*\{/g;
  for (const m of sumber.matchAll(pola)) {
    const nama = m[1] as string;
    const buka = (m.index ?? 0) + m[0].length - 1;
    let dalam = 1;
    let i = buka + 1;
    while (i < sumber.length && dalam > 0) {
      const c = sumber[i];
      if (c === "/" && sumber[i + 1] === "/") {
        while (i < sumber.length && sumber[i] !== "\n") i++;
        continue;
      }
      if (c === '"') {
        i++;
        while (i < sumber.length) {
          if (sumber[i] === "\\") {
            i += 2;
            continue;
          }
          if (sumber[i] === '"') {
            i++;
            break;
          }
          i++;
        }
        continue;
      }
      if (c === "{") dalam++;
      else if (c === "}") dalam--;
      i++;
    }
    if (dalam === 0) {
      const isi = sumber.slice(buka + 1, i - 1).trim();
      hasil.set(nama, isi);
    }
  }
  return hasil;
}

/**
 * Lipat panggilan `concat!(...)` yang hanya memuat literal string dan makro
 * tanpa-argumen menjadi satu `LiteralRust` utuh. Tanpa ini `audit:sql` membaca
 * potongan pertama saja (`incomplete input`) dan `audit:list-bound` kehilangan
 * klausa `LIMIT` di potongan terakhir.
 */
function lipatConcatRust(
  sumber: string,
  mulai: number,
): { hasil: LiteralRust; akhir: number } | null {
  const buka = sumber.indexOf("(", mulai);
  if (buka === -1) return null;
  let dalam = 1;
  let i = buka + 1;
  const n = sumber.length;
  while (i < n && dalam > 0) {
    const c = sumber[i];
    if (c === "/" && sumber[i + 1] === "/") {
      while (i < n && sumber[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && sumber[i + 1] === "*") {
      let d = 1;
      i += 2;
      while (i < n && d > 0) {
        if (sumber[i] === "/" && sumber[i + 1] === "*") {
          d++;
          i += 2;
        } else if (sumber[i] === "*" && sumber[i + 1] === "/") {
          d--;
          i += 2;
        } else i++;
      }
      continue;
    }
    if (c === "r") {
      let j = i + 1;
      let pagar = 0;
      while (sumber[j] === "#") {
        pagar++;
        j++;
      }
      if (sumber[j] === '"') {
        const tutup = `"${"#".repeat(pagar)}`;
        const akhir = sumber.indexOf(tutup, j + 1);
        if (akhir !== -1) {
          i = akhir + tutup.length;
          continue;
        }
      }
    }
    if (c === '"') {
      i++;
      while (i < n) {
        if (sumber[i] === "\\") {
          i += 2;
          continue;
        }
        if (sumber[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (c === "(") dalam++;
    else if (c === ")") dalam--;
    i++;
  }
  if (dalam !== 0) return null;
  return {
    hasil: { isi: sumber.slice(buka + 1, i - 1), index: mulai, mentah: false },
    akhir: i,
  };
}

export function petikRust(
  sumber: string,
  opsi: OpsiPetikRust = {},
): LiteralRust[] {
  const makro = new Map<string, string>();
  if (opsi.makroGlobal) {
    for (const [k, v] of opsi.makroGlobal) makro.set(k, v);
  }
  for (const [k, v] of ekstrakMakroString(sumber)) makro.set(k, v);
  const hasil: LiteralRust[] = [];
  const kurung: Array<{ pos: number; buka: boolean }> = [];
  const cfgTes: number[] = [];
  const n = sumber.length;
  let i = 0;

  while (i < n) {
    const c = sumber[i];

    if (c === "/" && sumber[i + 1] === "/") {
      while (i < n && sumber[i] !== "\n") i++;
      continue;
    }
    if (c === "#" && sumber.startsWith("#[cfg(test)]", i)) {
      cfgTes.push(i);
      i += "#[cfg(test)]".length;
      continue;
    }
    // Komentar blok Rust boleh bersarang.
    if (c === "/" && sumber[i + 1] === "*") {
      let dalam = 1;
      i += 2;
      while (i < n && dalam > 0) {
        if (sumber[i] === "/" && sumber[i + 1] === "*") {
          dalam++;
          i += 2;
        } else if (sumber[i] === "*" && sumber[i + 1] === "/") {
          dalam--;
          i += 2;
        } else i++;
      }
      continue;
    }
    // Lewati badan `macro_rules! nama { ... }`: ia adalah fragmen templat yang
    // baru sah saat dipanggil di `concat!(...)`, bukan query berdiri sendiri.
    if (
      c === "m" &&
      sumber.startsWith("macro_rules!", i) &&
      !/[A-Za-z0-9_]/.test(sumber[i - 1] ?? "")
    ) {
      let j = i + "macro_rules!".length;
      while (j < n && sumber[j] !== "{" && sumber[j] !== "\n") j++;
      if (sumber[j] === "{") {
        let dalam = 1;
        j++;
        while (j < n && dalam > 0) {
          if (sumber[j] === "/" && sumber[j + 1] === "/") {
            while (j < n && sumber[j] !== "\n") j++;
            continue;
          }
          if (sumber[j] === '"') {
            j++;
            while (j < n) {
              if (sumber[j] === "\\") {
                j += 2;
                continue;
              }
              if (sumber[j] === '"') {
                j++;
                break;
              }
              j++;
            }
            continue;
          }
          if (sumber[j] === "{") dalam++;
          else if (sumber[j] === "}") dalam--;
          j++;
        }
        i = j;
        continue;
      }
    }
    // Lipat `concat!(...)` yang menggabungkan string dan makro tanpa-argumen.
    if (
      c === "c" &&
      sumber.startsWith("concat!", i) &&
      !/[A-Za-z0-9_]/.test(sumber[i - 1] ?? "")
    ) {
      let j = i + "concat!".length;
      while (j < n && /\s/.test(sumber[j] ?? "")) j++;
      if (sumber[j] === "(") {
        const blok = lipatConcatRust(sumber, i);
        if (blok) {
          const terlipat = evaluasiConcatIsi(blok.hasil.isi, makro, 0);
          if (terlipat !== null) {
            hasil.push({
              isi: terlipat,
              index: i,
              mentah: false,
            });
            i = blok.akhir;
            continue;
          }
        }
      }
    }
    // Raw string: r"…", r#"…"#, r##"…"##, dan seterusnya.
    if (c === "r") {
      let j = i + 1;
      let pagar = 0;
      while (sumber[j] === "#") {
        pagar++;
        j++;
      }
      if (sumber[j] === '"') {
        const mulai = j + 1;
        const tutup = `"${"#".repeat(pagar)}`;
        const akhir = sumber.indexOf(tutup, mulai);
        if (akhir !== -1) {
          hasil.push({
            isi: sumber.slice(mulai, akhir),
            index: i,
            mentah: true,
          });
          i = akhir + tutup.length;
          continue;
        }
      }
    }
    // Literal char: '"' dan '\\' ikut, tetapi lifetime `'a` tidak.
    if (c === "'") {
      if (sumber[i + 1] === "\\") {
        let j = i + 2;
        while (j < n && sumber[j] !== "'") j++;
        i = j + 1;
        continue;
      }
      if (sumber[i + 2] === "'") {
        i += 3;
        continue;
      }
    }
    if (c === '"') {
      const mulai = i + 1;
      let j = mulai;
      while (j < n) {
        if (sumber[j] === "\\") {
          j += 2;
          continue;
        }
        if (sumber[j] === '"') break;
        j++;
      }
      if (j < n) {
        hasil.push({
          isi: lepasEscape(sumber.slice(mulai, j)),
          index: i,
          mentah: false,
        });
        i = j + 1;
        continue;
      }
      break;
    }
    if (c === "{" || c === "}") kurung.push({ pos: i, buka: c === "{" });
    i++;
  }

  if (!opsi.tanpaModulTes) return hasil;

  // Rentang tiap modul/fungsi `#[cfg(test)]`: dari kurung buka pertama
  // sesudahnya sampai pasangannya. Kurung di dalam string dan komentar tidak
  // pernah masuk daftar ini karena keduanya sudah dilewati di atas.
  //
  // Pencocokan kurung, BUKAN "semua yang ada sesudah `#[cfg(test)]` adalah
  // tes". Jalan pintas itu salah di repo ini: `scanner.rs` dan
  // `attendance_dashboard.rs` sama-sama memuat kode PRODUKSI sesudah modul
  // tesnya, sehingga menyembunyikannya justru menggali lubang cakupan baru.
  const rentangTes: Array<[number, number]> = [];
  for (const awal of cfgTes) {
    const mulaiIdx = kurung.findIndex((k) => k.pos > awal && k.buka);
    if (mulaiIdx === -1) continue;
    let dalam = 0;
    for (let k = mulaiIdx; k < kurung.length; k++) {
      dalam += kurung[k]?.buka ? 1 : -1;
      if (dalam === 0) {
        rentangTes.push([
          kurung[mulaiIdx]?.pos ?? 0,
          kurung[k]?.pos ?? sumber.length,
        ]);
        break;
      }
    }
  }

  return hasil.filter(
    (literal) =>
      !rentangTes.some(([a, b]) => literal.index > a && literal.index < b),
  );
}
