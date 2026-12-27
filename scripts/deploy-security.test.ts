import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnvAman, susunLingkungan } from "../deploy/windows/mulai.mjs";
import {
  analisisJalurCgnat,
  formatLaporan,
  formatRencana,
  perbaruiIsiEnv,
  pilihPortKosong,
} from "../deploy/windows/siapkan.mjs";
import { imagePendukung, isiNamaImage } from "./build-images";
import { alamatLoopbackPolos, berkasTerlarang } from "./build-paket";

const rootDir = path.resolve(import.meta.dir, "..");
const read = (rel: string) => readFileSync(path.join(rootDir, rel), "utf8");

function walkFiles(dir: string, prefix = ""): string[] {
  const fullDir = path.join(dir, prefix);
  return readdirSync(fullDir, { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    return entry.isDirectory() ? walkFiles(dir, rel) : [rel];
  });
}

describe("konfigurasi hardening deploy Tahap 2", () => {
  test("isiNamaImage mengisi KOS_WEB_IMAGE, KOS_PROXY_IMAGE, dan KOS_SYNC_IMAGE", () => {
    const contoh = read("deploy/.env.example");
    const hasil = isiNamaImage(contoh, "2.3.0");
    expect(hasil).toContain("KOS_WEB_IMAGE=absensi-perusahaan-web:2.3.0");
    expect(hasil).toContain("KOS_PROXY_IMAGE=absensi-perusahaan-proxy:2.3.0");
    expect(hasil).toContain("KOS_SYNC_IMAGE=absensi-perusahaan-sync:2.3.0");
  });

  test("semua image Docker, Dockerfile, dan aturan Coraza terkunci & sesuai rute perusahaan", () => {
    const compose = read("deploy/docker-compose.yml");
    const pendukung = imagePendukung(compose);
    expect(pendukung).toContain("ghcr.io/tursodatabase/libsql-server:v0.24.33");
    expect(pendukung).not.toContain("caddy:2-alpine");
    expect(compose).toContain('profiles: ["keamanan"]');
    const composeActiveLines = compose
      .split(/\r?\n/)
      .filter((line) => !line.trimStart().startsWith("#"))
      .join("\n");
    expect(composeActiveLines).not.toContain(":latest");
    expect(composeActiveLines).not.toContain("docker.sock");
    expect(composeActiveLines).not.toMatch(/^\s*-\s*"[^"]*8080:8080"/m);
    expect(compose).toContain(
      "KOS_SECURITY_LOG_FILE=/var/log/kos/security.jsonl",
    );
    expect(compose).toContain("KOS_WAF_MODE=$" + "{KOS_WAF_MODE:-On}");
    expect(compose).not.toContain("wget -qO- http://127.0.0.1:8080/health");
    expect(compose).toContain("/dev/tcp/127.0.0.1/8080");
    expect(compose).toContain("database.internal");
    expect(compose).toContain("perusahaan-crowdsec");
    expect(compose).toContain("perusahaan-sync");
    expect(compose).toContain("KOS_SYNC_IMAGE");
    expect(compose).toContain("KOS_SYNC_INTERNAL_URL=http://sync:8090");
    expect(compose).toContain("KOS_SYNC_INTERNAL_SECRET");
    expect(existsSync(path.join(rootDir, "deploy/sync/Dockerfile"))).toBe(true);

    const corazaConf = read("deploy/proxy/coraza/coraza.conf");
    expect(corazaConf).not.toContain("(?!");
    expect(corazaConf).not.toMatch(/^\s*SecDefaultAction\b/m);
    expect(corazaConf).toContain("SecRequestBodyLimit 12582912");
    expect(corazaConf).toContain("SecRequestBodyNoFilesLimit 12582912");
    expect(corazaConf).toContain(
      "tx.allowed_methods=|GET| |HEAD| |POST| |PUT| |PATCH| |DELETE| |OPTIONS|",
    );

    const exclusions = read("deploy/proxy/coraza/crs-exclusions.conf");
    expect(exclusions).toContain("!REQUEST_COOKIES:sppg_session");
    expect(exclusions).toContain("id:100104");
    expect(exclusions).toContain("ctl:ruleRemoveById=920350");

    const proxyDockerfile = read("deploy/proxy/Dockerfile");
    expect(proxyDockerfile).not.toContain(":latest");
    expect(proxyDockerfile).toContain("coraza-caddy/v2@v2.7.1");
    expect(proxyDockerfile).toContain(
      "caddy-crowdsec-bouncer/crowdsec@v0.15.2",
    );
    expect(proxyDockerfile).toContain("caddy-crowdsec-bouncer/http@v0.15.2");
    expect(proxyDockerfile).toContain("kaptinlin/jsonschema@v0.4.6");

    const webDockerfile = read("web-desktop/Dockerfile");
    expect(webDockerfile).toContain("COPY patches ./patches");
    expect(webDockerfile).toContain("oven/bun:1.5-alpine");
    expect(webDockerfile).toContain("mkdir -p /var/log/kos");
  });

  test("Caddyfile menjaga seluruh invarian, URL umpan, dan blokir /_internal/*", () => {
    const caddyfile = read("deploy/Caddyfile");
    expect(caddyfile).toContain("default_sni {$KOS_SITE_HOST}");
    expect(caddyfile).toContain("skip_install_trust");
    expect(caddyfile).toContain("admin off");
    expect(caddyfile).toContain("{$KOS_AUTO_HTTPS}");
    const idxHttpRedirect = caddyfile.indexOf("http_redirect");
    const idxTls = caddyfile.indexOf("\t\t\ttls");
    expect(idxHttpRedirect).toBeGreaterThan(-1);
    expect(idxTls).toBeGreaterThan(idxHttpRedirect);

    for (const umpan of [
      "/.env",
      "/.git",
      "/phpmyadmin",
      "/pma",
      "/wp-login.php",
      "/wp-admin",
      "/xmlrpc.php",
      "/backup.sql",
      "/dump.sql",
      "/database.sql",
      "/actuator",
      "/vendor/phpunit",
      "/cgi-bin/*",
    ]) {
      expect(caddyfile).toContain(umpan);
    }
    expect(caddyfile).toContain('respond "" 404');
    expect(caddyfile).toContain("format json");
    expect(caddyfile).toContain("handle /_internal/*");
    expect(caddyfile).toContain("handle /_sync/*");
    expect(caddyfile).toContain("handle @decoy_paths");
  });

  test("skrip shell memakai akhiran baris LF murni", () => {
    for (const rel of [
      "deploy/proxy/entrypoint.sh",
      "deploy/crowdsec/start.sh",
      "deploy/siapkan-server.sh",
      "deploy/cadangkan.sh",
    ]) {
      const isi = read(rel);
      expect(isi.includes("\r")).toBe(false);
    }
  });

  test("skenario, parser, dan profil CrowdSec cocok dengan event Tahap 1", () => {
    const required = [
      "deploy/crowdsec/acquis.yaml",
      "deploy/crowdsec/profiles.yaml",
      "deploy/crowdsec/start.sh",
      "deploy/crowdsec/parsers/s01-parse/kos-security-logs.yaml",
      "deploy/crowdsec/parsers/s01-parse/kos-caddy-logs.yaml",
      "deploy/crowdsec/scenarios/kos-canary-trap.yaml",
      "deploy/crowdsec/scenarios/kos-decoy-path.yaml",
      "deploy/crowdsec/scenarios/kos-login-bruteforce.yaml",
      "deploy/crowdsec/notifications/http.yaml",
      "deploy/KEAMANAN-SERVER.md",
    ];
    for (const rel of required) {
      expect(existsSync(path.join(rootDir, rel))).toBe(true);
    }

    const parserSec = read(
      "deploy/crowdsec/parsers/s01-parse/kos-security-logs.yaml",
    );
    expect(parserSec).toContain("JsonExtract(evt.Line.Raw, 'event')");
    expect(parserSec).toContain("JsonExtract(evt.Line.Raw, 'ip')");

    const canary = read("deploy/crowdsec/scenarios/kos-canary-trap.yaml");
    expect(canary).toContain("type: trigger");
    expect(canary).toContain("SECURITY_CANARY");

    const decoy = read("deploy/crowdsec/scenarios/kos-decoy-path.yaml");
    expect(decoy).toContain("type: leaky");
    expect(decoy).toContain("capacity: 1");
    expect(decoy).toContain("matches `^/");
    expect(decoy).toContain('leakspeed: "5m"');

    const brute = read("deploy/crowdsec/scenarios/kos-login-bruteforce.yaml");
    expect(brute).toContain("SECURITY_BRUTEFORCE");
    expect(brute).toContain("SECURITY_2FA_FAIL");
    expect(brute).toContain("429");

    const profiles = read("deploy/crowdsec/profiles.yaml");
    expect(profiles).toContain("duration: 24h");
    expect(profiles).toContain("duration: 12h");
    expect(profiles).toContain("duration: 4h");
  });

  test("susunLingkungan Windows menyuntik path WAF bawaan, log keamanan, dan tahan UTF-8 BOM", () => {
    const snippetPath = path.join(
      rootDir,
      "deploy/windows/snippets/site-waf-windows.caddy",
    );
    expect(existsSync(snippetPath)).toBe(true);
    const snippet = readFileSync(snippetPath, "utf8");
    expect(snippet).toContain("max_size 12MB");
    expect(snippet).toContain('respond "" 403');

    const aktif = susunLingkungan(
      {
        KOS_SITE_ADDRESS: "192.168.1.10",
        KOS_TLS: "internal",
      },
      "C:\\AbsensiPerusahaan",
    );
    expect(aktif.masalah).toHaveLength(0);
    expect(aktif.aplikasi.PORT).toBe("3100");
    expect(aktif.aplikasi.HOSTNAME).toBe("127.0.0.1");
    expect(aktif.aplikasi.KOS_SECURITY_LOG_FILE).toContain("security.jsonl");
    expect(aktif.aplikasi.KOS_SYNC_INTERNAL_URL).toBe("http://127.0.0.1:8090");
    expect(
      aktif.aplikasi.KOS_SYNC_INTERNAL_SECRET.length,
    ).toBeGreaterThanOrEqual(32);
    expect(aktif.sync.KOS_SYNC_BIND_ADDR).toBe("127.0.0.1:8090");
    expect(aktif.sync.KOS_SYNC_INTERNAL_SECRET).toBe(
      aktif.aplikasi.KOS_SYNC_INTERNAL_SECRET,
    );
    expect(aktif.sync.KOS_LICENSE_ENFORCED).toBe("1");
    expect(aktif.proxy.KOS_WAF_MODE).toBe("On");

    const mulaiSrc = read("deploy/windows/mulai.mjs");
    expect(mulaiSrc).toContain("perusahaan-sync-server");
    const buildPaketSrc = read("scripts/build-paket.ts");
    expect(buildPaketSrc).toContain("crates/perusahaan-sync-server/Cargo.toml");
    expect(buildPaketSrc).toContain("perusahaan-sync-server.exe");
    expect(aktif.proxy.KOS_CADDY_SNIPPET_DIR).toBe(
      "C:/AbsensiPerusahaan/snippets",
    );
    expect(aktif.proxy.KOS_CADDY_ACCESS_LOG).toBe(
      "C:/AbsensiPerusahaan/log/access.log",
    );
    expect(aktif.proxy.KOS_CADDY_RUNTIME_DIR).toBe(
      "C:/AbsensiPerusahaan/data/caddy-runtime",
    );

    const nonaktif = susunLingkungan(
      {
        KOS_SITE_ADDRESS: "192.168.1.10",
        KOS_TLS: "internal",
        KOS_WAF_MODE: "Off",
      },
      "C:\\AbsensiPerusahaan",
    );
    expect(nonaktif.proxy.KOS_WAF_MODE).toBe("Off");
    expect(nonaktif.proxy.KOS_CADDY_SNIPPET_DIR).toBe(
      "C:/AbsensiPerusahaan/data/caddy-runtime",
    );

    const denganBom = parseEnvAman(
      "\uFEFFKOS_SITE_ADDRESS=192.168.1.10\r\nKOS_PORT_APP=3100\r\n",
    );
    expect(denganBom.KOS_SITE_ADDRESS).toBe("192.168.1.10");
    expect(denganBom.KOS_PORT_APP).toBe("3100");
    const envBersih = perbaruiIsiEnv(
      "\uFEFFKOS_SITE_ADDRESS=lama\r\nKOS_TLS=internal\r\n",
      { KOS_SITE_ADDRESS: "baru" },
    );
    expect(envBersih.startsWith("\uFEFF")).toBe(false);
    expect(envBersih).toContain("KOS_SITE_ADDRESS=baru");
  });

  test("wizard siapkan.mjs, siapkan-server.sh, dan prasyarat Windows bekerja & tidak membocorkan token ke file", () => {
    expect(existsSync(path.join(rootDir, "deploy/windows/Siapkan.cmd"))).toBe(
      true,
    );
    expect(existsSync(path.join(rootDir, "deploy/siapkan-server.sh"))).toBe(
      true,
    );
    const linuxWizard = read("deploy/siapkan-server.sh");
    expect(linuxWizard).toContain("Windows + WSL 2 (Docker)");
    expect(linuxWizard).toContain("powershell.exe");
    expect(linuxWizard).toContain("New-NetFirewallRule");
    expect(linuxWizard).toContain("fDenyTSConnections");
    expect(linuxWizard).toContain("TERDETEKSI CGNAT");
    expect(linuxWizard).toContain("tailscale.com/install.sh");
    expect(linuxWizard).toContain("cloudflared service install");
    expect(linuxWizard).toContain('DEF_ADMIN="$' + '{LAMA_ADMIN:-localhost}"');
    expect(linuxWizard).toContain("PERINGATAN PERFORMA WSL 2");
    expect(linuxWizard).toContain("tunggu_kunci_apt");
    expect(linuxWizard).toContain("docker load -i");
    expect(linuxWizard).toContain("/opt/absensi-perusahaan");

    const dockerReadme = read("deploy/README.md");
    expect(dockerReadme).toContain("Bila ada yang tidak jalan");
    expect(dockerReadme).toContain("DPkg::Lock::Timeout=300");
    expect(dockerReadme).toContain("/opt/absensi-perusahaan");

    expect(
      existsSync(path.join(rootDir, "deploy/Pasang-Prasyarat-Windows.cmd")),
    ).toBe(true);
    const prasyaratPs1 = read("deploy/pasang-prasyarat-windows.ps1");
    expect(prasyaratPs1).toContain("docker-compose.yml");
    expect(prasyaratPs1).toContain("wsl.exe --install -d Ubuntu");
    expect(prasyaratPs1).toContain("Docker.DockerDesktop");
    expect(prasyaratPs1).toContain("Cloudflare.cloudflared");
    expect(prasyaratPs1).toContain("Tailscale.tailscale");
    expect(prasyaratPs1).toContain("HASIL-PRASYARAT.txt");
    expect(prasyaratPs1).toContain("[PERLU RESTART]");
    expect(prasyaratPs1).toContain("DPkg::Lock::Timeout=180");
    expect(prasyaratPs1).toContain("Get-Service -Name 'Cloudflared'");

    const terpakai = new Set([443, 3100]);
    expect(pilihPortKosong([443, 9443, 9445], terpakai)).toBe(9443);
    expect(pilihPortKosong([3100, 3110, 3200], terpakai)).toBe(3110);

    const contoh = read("deploy/windows/.env.example");
    const diperbarui = perbaruiIsiEnv(contoh, {
      KOS_SITE_ADDRESS: "192.168.100.7:9443",
      KOS_SETUP_TOKEN: "token-uji-rahasia-12345678901234567890",
      KOS_PORT_APP: "3110",
    });
    expect(diperbarui).toContain("KOS_SITE_ADDRESS=192.168.100.7:9443");
    expect(diperbarui).toContain("KOS_PORT_APP=3110");
    expect(diperbarui).toContain("# Salin berkas ini menjadi");

    const infoPerangkat = {
      hostname: "SERVER-KANTOR",
      osLabel: "Windows 11 Pro (10.0.22631)",
      arch: "x64",
      isAdmin: true,
      cgnat: analisisJalurCgnat(
        "  1     2 ms     1 ms     1 ms  192.168.100.1\r\n  2     9 ms     8 ms     8 ms  100.64.12.1\r\n  3    15 ms    14 ms    15 ms  36.86.63.1\r\n",
      ),
    };
    expect(infoPerangkat.cgnat.status).toBe("cgnat");
    expect(infoPerangkat.cgnat.ipHop2).toBe("100.64.12.1");
    expect(
      analisisJalurCgnat(
        "  1     1 ms     1 ms     1 ms  192.168.1.1\n  2    10 ms     9 ms     9 ms  36.86.63.1\n",
      ).status,
    ).toBe("publik");
    expect(
      analisisJalurCgnat("  1     *        *        *     Request timed out.\n")
        .status,
    ).toBe("tidak_terdeteksi");

    const rencana = formatRencana({
      infoPerangkat,
      alamatAplikasi: "192.168.100.7:9443",
      portHttps: 9443,
      tls: "internal",
      databaseUrl: "",
      portApp: 3110,
      wafMode: "On",
      pakaiTokenLama: false,
      mauFirewall: true,
      mauMatikanRdp: true,
      mauPasangOtomatis: true,
    });
    expect(rencana).toContain("SERVER-KANTOR");
    expect(rencana).toContain("BUKA inbound TCP 9443");
    expect(rencana).toContain("MATIKAN (port 3389 ditutup)");

    const dataLaporan = {
      infoPerangkat,
      berkasEnv: "C:\\AbsensiPerusahaan\\.env",
      cadanganEnv: "",
      konfig: {
        alamatAplikasi: "192.168.100.7:9443",
        tls: "internal",
        databaseUrl: "",
        portApp: 3110,
        wafMode: "On",
        setupToken: "token-uji-rahasia-12345678901234567890",
      },
      langkah: [
        { nama: "Membuat .env", status: "berhasil", detail: "OK" },
        { nama: "Firewall", status: "gagal", detail: "Akses ditolak" },
      ],
      statusSistem: {
        firewall: "Gagal",
        rdp: "Dimatikan",
        jadwal: "Aktif",
      },
    };
    const layar = formatLaporan(dataLaporan, { sertakanRahasia: true });
    const berkas = formatLaporan(dataLaporan, { sertakanRahasia: false });
    expect(layar).toContain("[BERHASIL] Membuat .env");
    expect(layar).toContain("[GAGAL]    Firewall");
    expect(layar).toContain("token-uji-rahasia-12345678901234567890");
    expect(berkas).not.toContain("token-uji-rahasia-12345678901234567890");
    expect(berkas).toContain("CARA & LOKASI UBAH MANUAL");
    expect(berkas).toContain("wf.msc");
    expect(berkas).toContain("TERDETEKSI CGNAT");
    expect(berkas).toContain("Cloudflare Tunnel");
    expect(berkas).toContain("http://127.0.0.1:3110");
  });

  test("paket Windows menolak coraza-coreruleset dan source map (.map)", () => {
    const ditolak = berkasTerlarang([
      ".env.example",
      "app/.env.local",
      "app/chunk.js.map",
      "snippets/site-waf-windows.caddy",
      "coraza/coraza.conf",
      "snippets/coraza-coreruleset.conf",
      "rules/owasp_crs/REQUEST-942.conf",
      "app/node_modules/coraza/index.js",
    ]);
    expect(ditolak).toEqual([
      "app/.env.local",
      "app/chunk.js.map",
      "coraza/coraza.conf",
      "snippets/coraza-coreruleset.conf",
      "rules/owasp_crs/REQUEST-942.conf",
      "app/node_modules/coraza/index.js",
    ]);

    expect(alamatLoopbackPolos("http://127.0.0.1:3100")).toBe(true);
    expect(alamatLoopbackPolos("http://127.0.0.1:8080?authToken=abc")).toBe(
      false,
    );
    expect(alamatLoopbackPolos("https://db.contoh.id")).toBe(false);

    const winFiles = walkFiles(path.join(rootDir, "deploy/windows"));
    for (const rel of winFiles) {
      expect(rel).not.toMatch(/coraza|coreruleset|owasp[_-]?crs/i);
    }
  });

  test("zero leakage di seluruh berkas deploy/", () => {
    const forbidden = [
      ["sek", "olah"].join(""),
      ["web-", "public"].join(""),
      ["go", "wa"].join(""),
      ["dapo", "dik"].join(""),
      ["sppg_", "wali"].join(""),
      ["pmb/", "daftar"].join(""),
      ["KOS_PUBLIC_", "ADDRESS"].join(""),
      ["KOS_PUBLIC_", "IMAGE"].join(""),
      ["KOS_PORT_", "SITUS"].join(""),
    ];
    const deployFiles = walkFiles(path.join(rootDir, "deploy"));
    const hits: string[] = [];
    for (const rel of deployFiles) {
      const content = readFileSync(
        path.join(rootDir, "deploy", rel),
        "utf8",
      ).toLowerCase();
      for (const word of forbidden) {
        if (content.includes(word.toLowerCase())) {
          hits.push(`${rel}: ${word}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
