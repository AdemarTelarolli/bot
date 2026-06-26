const { ActivityType, Events, WebhookClient, AuditLogEvent, ButtonBuilder, ActionRowBuilder, Routes } = require("discord.js");
const axios = require("axios");
const config = require("../../config.json");
const { general } = require("../../DataBaseJson");
const { atualizarHierarquia } = require("../../Functions/hierarquia");
const { buildSingleButtonPanelV2, upsertV2MultiMessage, v2Card } = require("../../Functions/uiV2");
const { startCallRankScheduler } = require("../../Functions/callrank");
const statsModule = require("../../Functions/stats");
const fs = require("fs");
const path = require("path");
const archiver = require("archiver");
const http = require("http");
const crypto = require("crypto");

const ownerIds = String(config?.owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

function getDashboardStatsSafe(args) {
    const fn = statsModule && typeof statsModule.getDashboardStats === "function" ? statsModule.getDashboardStats : null;
    if (fn) return fn(args);
    return { ok: true, rangeDays: Number(args?.days) || 30, totals: { h24: 0, d7: 0, d30: 0, total: 0 }, categories: [] };
}

function pickStatsGuild(client) {
    const guilds = Array.from(client.guilds.cache.values());
    return guilds.find((guild) => !/\bbot\b/i.test(String(guild?.name || ""))) || guilds[0] || null;
}

const __swallowLogLimiter = new Map();
async function postV2(client, channelId, components) {
    return client.rest.post(Routes.channelMessages(channelId), {
        body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components }
    });
}
async function reportSwallowedError(client, where, error) {
    try {
        const now = Date.now();
        const msg = error?.stack || error?.message || String(error);
        const key = `${where}|${error?.code || ""}|${String(error?.message || error || "").slice(0, 80)}`;
        const last = __swallowLogLimiter.get(key) || 0;
        if (now - last < 15000) return;
        __swallowLogLimiter.set(key, now);
        console.error(`[${new Date(now).toISOString()}] ${where}`, error);
        const guild = client.guilds.cache.first();
        if (!guild) return;
        const logsId = "1502863706416087090";
        let ch = client.channels.cache.get(logsId);
        if (!ch) ch = await client.channels.fetch(logsId).catch(() => null);
        if (!ch || !ch.isTextBased()) return;
        const errText = String(msg || "Erro não informado");
        const errShort = errText.length > 1010 ? `${errText.slice(0, 1010)}...` : errText;
        const components = v2Card({
            title: `${guild.name} - Erro Capturado`,
            accentColor: general.get("bot.cor") || "#ED4245",
            thumbnailUrl: guild.iconURL?.({ dynamic: true }) || null,
            fields: [
                { name: "Local", value: `\`${where}\`` },
                { name: "Erro", value: `\`\`\`\n${errShort}\n\`\`\`` }
            ]
        });
        await postV2(client, ch.id, components).catch(() => null);
    } catch (e) {
        console.error(`[${new Date().toISOString()}] reportSwallowedError falhou`, e);
    }
}

function normalizeToken(raw) {
    return String(raw || "").trim().replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

function hashToken(token) {
    return crypto.createHash("sha256").update(String(token || ""), "utf8").digest("hex");
}

function readTranscriptStoreFromDb(channelId) {
    const raw = general.get(`ticket.transcripts.${channelId}`) || null;
    if (!raw || typeof raw !== "object") return null;
    if (!raw.base64 || !raw.ownerId) return null;
    const createdAt = Number(raw.createdAt) || 0;
    const ttlMs = 24 * 60 * 60 * 1000;
    const now = Date.now();
    if (createdAt && (now - createdAt) > ttlMs) {
        try { general.delete(`ticket.transcripts.${channelId}`); } catch {}
        return null;
    }
    return { base64: String(raw.base64), ownerId: String(raw.ownerId), createdAt };
}

function applyTranscriptTheme(html) {
    const src = String(html || "");
    if (!src.trim()) return src;
    if (src.includes('name="tlx_transcript_v2"') || src.includes("tlx_transcript_v2")) return src;
    const css = `
<style id="tlx_transcript_theme">
  :root { --tlx-accent:#00c2ff; --tlx-bg:#0f111a; }
  body {
    background:
      radial-gradient(900px circle at 20% 0%, rgba(0,194,255,.18), transparent 45%),
      radial-gradient(700px circle at 80% 10%, rgba(88,101,242,.16), transparent 45%),
      var(--tlx-bg) !important;
    padding: 18px !important;
  }
  discord-messages {
    display: block !important;
    max-width: 1100px !important;
    margin: 0 auto !important;
    border: 2px solid rgba(0,194,255,.55) !important;
    border-radius: 10px !important;
    box-shadow: 0 0 0 1px rgba(0,0,0,.4), 0 0 30px rgba(0,194,255,.18) !important;
    overflow: hidden !important;
  }
  discord-header {
    border-bottom: 1px solid rgba(0,194,255,.22) !important;
  }
</style>`;

    if (/<\/head>/i.test(src)) return src.replace(/<\/head>/i, `${css}\n</head>`);
    if (/<body(\s[^>]*)?>/i.test(src)) return src.replace(/<body(\s[^>]*)?>/i, (m) => `${m}\n${css}`);
    return `${css}\n${src}`;
}

function startTranscriptSiteServer(client) {
    const port = Number(process.env.PORT || process.env.TRANSCRIPT_PORT || 80);
    const host = String(process.env.HOST || "0.0.0.0");
    const bgUrlRaw = String(process.env.TRANSCRIPT_BG_URL || "").trim();
    const bgUrl = /^https?:\/\/\S+/i.test(bgUrlRaw) ? bgUrlRaw.replace(/"/g, "%22").replace(/'/g, "%27") : "";
    const bgImageCss = bgUrl ? `url("${bgUrl}")` : "none";
    const bgLayer = bgUrl ? `url('${bgUrl}') center/cover fixed no-repeat,` : "";
    const brandUrlRaw = String(process.env.TRANSCRIPT_BRAND_URL || process.env.TRANSCRIPT_BRAND_UR || process.env.TRANSCRIPT_LOGO_URL || "").trim();
    const brandUrl = /^https?:\/\/\S+/i.test(brandUrlRaw) ? brandUrlRaw.replace(/"/g, "%22").replace(/'/g, "%27") : "";
    const logoInner = brandUrl ? `<img src="${brandUrl}" alt="Logo" />` : "PLF";
    const poweredLogo = brandUrl ? `<img class="pimg" src="${brandUrl}" alt="Logo" />` : "";
    const statsPasswordRaw = String(process.env.STATS_SITE_PASSWORD || process.env.STATS_PASSWORD || "").trim();
    const statsPasswordNorm = normalizeToken(statsPasswordRaw);
    const statsPasswordHash = statsPasswordNorm ? hashToken(statsPasswordNorm) : null;

    const statsJs = `
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (m) => (
    m === "&" ? "&amp;" :
    m === "<" ? "&lt;" :
    m === ">" ? "&gt;" :
    m === '"' ? "&quot;" :
    "&#39;"
  ));

  const buildLineSvg = (values, stroke, fill) => {
    const list = Array.isArray(values) ? values.map((n) => Number(n) || 0) : [];
    const w = 240;
    const h = 86;
    const pad = 10;
    const max = Math.max(1, ...list);
    const n = Math.max(1, list.length);
    const pts = list.map((v, i) => {
      const x = pad + (i * (w - pad * 2)) / Math.max(1, n - 1);
      const y = (h - pad) - (v * (h - pad * 2)) / max;
      return [x, y];
    });
    const line = pts.map(([x,y]) => String(x.toFixed(2)) + "," + String(y.toFixed(2))).join(" ");
    const area = String(pad) + "," + String(h - pad) + " " + line + " " + String(w - pad) + "," + String(h - pad);
    return '<svg viewBox="0 0 ' + w + " " + h + '" width="100%" height="86" preserveAspectRatio="none">'
      + '<defs>'
      +   '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
      +     '<stop offset="0" stop-color="' + fill + '" stop-opacity="0.7"></stop>'
      +     '<stop offset="1" stop-color="' + fill + '" stop-opacity="0.05"></stop>'
      +   "</linearGradient>"
      + "</defs>"
      + '<polyline points="' + area + '" fill="url(#g)" stroke="none"></polyline>'
      + '<polyline points="' + line + '" fill="none" stroke="' + stroke + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></polyline>'
      + "</svg>";
  };

  const renderSections = (categories, memberCount) => {
    const root = $("sections");
    if (!root) return;
    const palette = [
      { stroke: "rgba(154,106,255,.95)", fill: "rgba(154,106,255,.22)" },
      { stroke: "rgba(0,194,255,.95)", fill: "rgba(0,194,255,.20)" },
      { stroke: "rgba(255,184,76,.95)", fill: "rgba(255,184,76,.20)" },
      { stroke: "rgba(88,214,141,.95)", fill: "rgba(88,214,141,.20)" }
    ];

    root.innerHTML = (categories || []).map((cat, index) => {
      const key = String(cat?.key || ("c" + index)).replace(/[^a-z0-9_-]/gi, "");
      return '<div class="card section">'
        + '<div class="title2">' + esc(cat.label || "Categoria") + '</div>'
        + '<div class="stats4">'
        +   '<div class="card"><div class="k">24 Horas</div><div class="v">' + esc(cat.h24 || 0) + '</div></div>'
        +   '<div class="card"><div class="k">7 Dias</div><div class="v">' + esc(cat.d7 || 0) + '</div></div>'
        +   '<div class="card"><div class="k">30 Dias</div><div class="v">' + esc(cat.d30 || 0) + '</div></div>'
        +   '<div class="card"><div class="k">Quantidade de membros</div><div class="v">' + esc(memberCount || 0) + '</div></div>'
        + '</div>'
        + '<div class="chartWrap"><div class="chart" id="chart_' + key + '"></div></div>'
        + '</div>';
    }).join("");

    (categories || []).forEach((cat, index) => {
      const key = String(cat?.key || ("c" + index)).replace(/[^a-z0-9_-]/gi, "");
      const el = $("chart_" + key);
      if (!el) return;
      const colors = palette[index % palette.length];
      const counts = (cat.daily && cat.daily.counts) ? cat.daily.counts : [];
      el.innerHTML = buildLineSvg(counts, colors.stroke, colors.fill);
    });
  };

  const render = (payload) => {
    const d = payload && payload.data ? payload.data : null;
    if (!d) return;
    const lock = $("lock");
    const dash = $("dash");
    const title = $("titleStats");
    const sub = $("sub");
    if (lock) lock.style.display = "none";
    if (dash) dash.style.display = "block";
    if (title) title.textContent = "📊 Estatísticas " + (d.guildName || "do servidor");
    if (sub) sub.textContent = "Sistema de estaticas em tempo real";
    renderSections(d.categories || [], d.memberCount || 0);
  };

  async function openDash() {
    const err = $("err");
    if (err) err.textContent = "";
    const password = ($("pwd")?.value || "").trim();
    try {
      const res = await fetch("/api/stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, days: 30 })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || !data.ok) {
        if (err) err.textContent = (data && data.error) ? data.error : "Falha ao carregar estatísticas.";
        return;
      }
      render(data);
    } catch {
      if (err) err.textContent = "Não foi possível conectar ao servidor (/api/stats).";
    }
  }

  window.openDash = openDash;
  const btn = $("btn");
  if (btn) btn.addEventListener("click", openDash);
  const pwd = $("pwd");
  if (pwd) pwd.addEventListener("keydown", (e) => { if (e.key === "Enter") openDash(); });
})();
`.trim();

    const transcriptJs = `
(() => {
  const $ = (id) => document.getElementById(id);
  async function openTranscript() {
    const err = $("err");
    if (err) err.textContent = "";
    const token = ($("token")?.value || "").trim();
    if (!token) { if (err) err.textContent = "Informe o token."; return; }
    try {
      const res = await fetch("/api/transcript", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || !data.ok) {
        if (err) err.textContent = (data && data.error) ? data.error : "Falha ao carregar transcript.";
        return;
      }
      document.open();
      document.write(data.html);
      document.close();
    } catch {
      if (err) err.textContent = "Não foi possível conectar ao servidor (/api/transcript).";
    }
  }
  window.openTranscript = openTranscript;
  const btn = $("btn");
  if (btn) btn.addEventListener("click", openTranscript);
  const token = $("token");
  if (token) token.addEventListener("keydown", (e) => { if (e.key === "Enter") openTranscript(); });
})();
`.trim();

    const statsHtml = `<!doctype html>
<html lang="pt-br">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Estatísticas</title>
  ${brandUrl ? `<link rel="icon" href="${brandUrl}" />` : ""}
  <style>
    :root{
      --bg:#07060d;
      --panel: rgba(18, 18, 26, .82);
      --panel2: rgba(15, 15, 22, .82);
      --line: rgba(154,106,255,.25);
      --acc: rgba(154,106,255,.85);
      --txt:#ffffff;
      --muted:#c9c9d6;
      --danger:#ff6b6b;
    }
    *{box-sizing:border-box}
    body{
      font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial;
      margin:0; min-height:100vh; color:var(--txt);
      background:
        radial-gradient(900px circle at 20% 0%, rgba(154,106,255,.22), transparent 45%),
        radial-gradient(700px circle at 80% 10%, rgba(88,101,242,.16), transparent 45%),
        radial-gradient(900px circle at 70% 90%, rgba(154,106,255,.12), transparent 45%),
        ${bgLayer}
        var(--bg);
      display:flex; align-items:center; justify-content:center;
      padding:24px;
    }
    .wrap{width:min(1380px, 98vw)}
    .modal{
      border-radius:16px;
      background:linear-gradient(180deg, var(--panel), var(--panel2));
      border:1px solid rgba(255,255,255,.08);
      box-shadow:0 0 0 1px rgba(0,0,0,.35), 0 0 45px rgba(154,106,255,.12);
      overflow:hidden;
      backdrop-filter: blur(8px);
    }
    .row{display:grid; grid-template-columns: 180px 1fr;}
    @media (max-width:720px){ .row{grid-template-columns:1fr} .brand{display:none} }
    .brand{
      padding:18px 16px;
      border-right:1px solid var(--line);
      display:flex; flex-direction:column; gap:12px;
      align-items:center; justify-content:center;
      background:rgba(0,0,0,.12);
    }
    .logo{
      width:78px; height:78px; border-radius:18px;
      border:1px solid rgba(255,255,255,.10);
      box-shadow:0 0 0 1px rgba(0,0,0,.35), 0 0 30px rgba(154,106,255,.18);
      display:flex; align-items:center; justify-content:center;
      background:rgba(154,106,255,.10);
      font-weight:900; letter-spacing:.5px;
      overflow:hidden;
    }
    .logo img{width:100%; height:100%; object-fit:cover; display:block}
    .content{padding:22px 22px 18px}
    .statsHead{display:flex; align-items:center; gap:12px; margin-bottom:14px}
    .statsLogo{
      width:46px; height:46px; border-radius:12px;
      border:1px solid rgba(255,255,255,.10);
      box-shadow:0 0 0 1px rgba(0,0,0,.35), 0 0 18px rgba(154,106,255,.14);
      display:flex; align-items:center; justify-content:center;
      background:rgba(154,106,255,.10);
      font-weight:900; letter-spacing:.5px;
      overflow:hidden; flex:0 0 auto;
    }
    .statsLogo img{width:100%; height:100%; object-fit:cover; display:block}
    .statsHeadText{min-width:0}
    h1{font-size:16px; margin:0 0 6px; display:flex; align-items:center; gap:8px}
    p{margin:8px 0; color:var(--muted); font-size:13px; line-height:1.35}
    .hr{height:1px; background:rgba(255,255,255,.08); margin:12px 0}
    .label{font-size:12px; color:var(--muted); margin:0 0 6px}
    input{
      width:100%; padding:12px 14px;
      border-radius:12px;
      border:1px solid rgba(255,255,255,.10);
      background:rgba(10,10,16,.55);
      color:var(--txt);
      outline:none;
      box-shadow:inset 0 0 0 1px rgba(0,0,0,.35);
    }
    input:focus{border-color:rgba(154,106,255,.55); box-shadow:0 0 0 3px rgba(154,106,255,.18), inset 0 0 0 1px rgba(0,0,0,.35)}
    button{
      margin-top:10px; width:100%;
      padding:12px 14px;
      border-radius:12px;
      border:0;
      background:linear-gradient(180deg, rgba(154,106,255,.95), rgba(120,78,235,.95));
      color:#fff; cursor:pointer; font-weight:800;
      box-shadow:0 10px 20px rgba(0,0,0,.25), 0 0 0 1px rgba(0,0,0,.25);
    }
    button:active{transform: translateY(1px)}
    .err{margin-top:10px; color:var(--danger); white-space:pre-wrap; font-size:12px}
    .hint{font-size:12px; color:#9b9bb4; margin-top:10px}
    .overview{display:grid; grid-template-columns: repeat(4, 1fr); gap:12px; margin-top:12px}
    .stats4{display:grid; grid-template-columns: repeat(4, 1fr); gap:12px}
    @media (max-width:1100px){ .overview,.stats4{grid-template-columns:1fr 1fr} }
    @media (max-width:620px){ .overview,.stats4{grid-template-columns:1fr} }
    .card{
      border-radius:14px;
      background:rgba(0,0,0,.22);
      border:1px solid rgba(255,255,255,.08);
      padding:14px;
    }
    .section{margin-top:14px}
    .k{font-size:12px; color:var(--muted)}
    .v{font-size:28px; font-weight:900; margin-top:4px}
    .title2{font-size:14px; font-weight:900; margin:0 0 10px}
    .chartWrap{margin-top:12px}
    .muted{color:var(--muted)}
    .powered{position:fixed;left:0;right:0;bottom:18px;display:flex;justify-content:center;pointer-events:none}
    .pbar{pointer-events:auto;display:flex;align-items:center;gap:8px;color:var(--muted);font-size:12px;font-weight:800;
      background:rgba(18,18,26,.72);border:1px solid rgba(255,255,255,.08);border-radius:999px;
      padding:8px 12px;backdrop-filter: blur(8px);box-shadow:0 0 0 1px rgba(0,0,0,.35)}
    .pimg{width:18px;height:18px;border-radius:6px;object-fit:cover;border:1px solid rgba(255,255,255,.10)}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="modal" id="lock">
      <div class="row">
        <div class="brand">
          <div class="logo">${logoInner}</div>
        </div>
        <div class="content">
          <h1>📊 Estatísticas bloqueadas por senha</h1>
          <p>Use a senha configurada no bot para abrir o painel da PLF.</p>
          <div class="hr"></div>
          <div class="label">Senha do Painel</div>
          <input id="pwd" placeholder="Digite a senha" autocomplete="current-password" />
          <button id="btn">Abrir Painel</button>
          <div id="err" class="err"></div>
          <div class="hint">Mostra Ticket Geral, Ticket Elite, Setagem no Painel e Setagem no Discord Membros.</div>
        </div>
      </div>
    </div>

    <div class="modal" id="dash" style="display:none">
      <div class="content">
        <div class="statsHead">
          <div class="statsLogo">${logoInner}</div>
          <div class="statsHeadText">
            <h1 id="titleStats">📊 Estatísticas do servidor</h1>
            <p class="muted" id="sub">Carregando...</p>
          </div>
        </div>
        <div id="sections"></div>
      </div>
    </div>
  </div>

  <script src="/assets/stats.js" defer></script>

  <div class="powered">
    <div class="pbar">${poweredLogo} Powered by Tlzinx</div>
  </div>
</body>
</html>`;

    const html = (process.env.TRANSCRIPT_PAGE_HTML && String(process.env.TRANSCRIPT_PAGE_HTML).trim().length)
        ? String(process.env.TRANSCRIPT_PAGE_HTML)
        : `<!doctype html>
<html lang="pt-br">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Transcript</title>
  ${brandUrl ? `<link rel="icon" href="${brandUrl}" />` : ""}
  <style>
    :root{
      --bg:#07060d;
      --panel: rgba(18, 18, 26, .82);
      --panel2: rgba(15, 15, 22, .82);
      --line: rgba(154,106,255,.25);
      --acc: rgba(154,106,255,.85);
      --txt:#ffffff;
      --muted:#c9c9d6;
      --danger:#ff6b6b;
      --bg-image:${bgImageCss};
    }
    *{box-sizing:border-box}
    body{
      font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial;
      margin:0; min-height:100vh; color:var(--txt); position:relative;
      background:
        radial-gradient(900px circle at 20% 0%, rgba(154,106,255,.22), transparent 45%),
        radial-gradient(700px circle at 80% 10%, rgba(88,101,242,.16), transparent 45%),
        radial-gradient(900px circle at 70% 90%, rgba(154,106,255,.12), transparent 45%),
        var(--bg);
      display:flex; align-items:center; justify-content:center;
      padding:24px;
      overflow-x:hidden;
    }
    body::before{
      content:"";
      position:fixed;
      inset:0;
      background-image:var(--bg-image);
      background-position:center;
      background-size:cover;
      background-repeat:no-repeat;
      opacity:.35;
      pointer-events:none;
      z-index:0;
    }
    .modal{
      width:min(760px, 95vw);
      border-radius:16px;
      background:linear-gradient(180deg, var(--panel), var(--panel2));
      border:1px solid rgba(255,255,255,.08);
      box-shadow:0 0 0 1px rgba(0,0,0,.35), 0 0 45px rgba(154,106,255,.12);
      overflow:hidden;
      backdrop-filter: blur(8px);
      position:relative;
      z-index:1;
    }
    .row{display:grid; grid-template-columns: 170px 1fr;}
    @media (max-width:640px){ .row{grid-template-columns:1fr} .brand{display:none} }
    .brand{
      padding:18px 16px;
      border-right:1px solid var(--line);
      display:flex; flex-direction:column; gap:12px;
      align-items:center; justify-content:center;
      background:rgba(0,0,0,.12);
    }
    .logo{
      width:74px; height:74px; border-radius:18px;
      border:1px solid rgba(255,255,255,.10);
      box-shadow:0 0 0 1px rgba(0,0,0,.35), 0 0 30px rgba(154,106,255,.18);
      display:flex; align-items:center; justify-content:center;
      background:rgba(154,106,255,.10);
      font-weight:900; letter-spacing:.5px;
      overflow:hidden;
    }
    .logo img{width:100%; height:100%; object-fit:cover; display:block}
    .mini{display:flex; align-items:center; gap:8px; color:var(--muted); font-size:12px}
    .content{padding:18px 18px 16px}
    h1{font-size:16px; margin:0 0 6px; display:flex; align-items:center; gap:8px}
    p{margin:8px 0; color:var(--muted); font-size:13px; line-height:1.35}
    .hr{height:1px; background:rgba(255,255,255,.08); margin:12px 0}
    .label{font-size:12px; color:var(--muted); margin:0 0 6px}
    input{
      width:100%; padding:12px 14px;
      border-radius:12px;
      border:1px solid rgba(255,255,255,.10);
      background:rgba(10,10,16,.55);
      color:var(--txt);
      outline:none;
      box-shadow:inset 0 0 0 1px rgba(0,0,0,.35);
    }
    input:focus{border-color:rgba(154,106,255,.55); box-shadow:0 0 0 3px rgba(154,106,255,.18), inset 0 0 0 1px rgba(0,0,0,.35)}
    button{
      margin-top:10px; width:100%;
      padding:12px 14px;
      border-radius:12px;
      border:0;
      background:linear-gradient(180deg, rgba(154,106,255,.95), rgba(120,78,235,.95));
      color:#fff; cursor:pointer; font-weight:800;
      box-shadow:0 10px 20px rgba(0,0,0,.25), 0 0 0 1px rgba(0,0,0,.25);
    }
    button:active{transform: translateY(1px)}
    .err{margin-top:10px; color:var(--danger); white-space:pre-wrap; font-size:12px}
    .hint{font-size:12px; color:#9b9bb4; margin-top:10px}
    .powered{position:fixed;left:0;right:0;bottom:18px;display:flex;justify-content:center;pointer-events:none;z-index:1}
    .pbar{pointer-events:auto;display:flex;align-items:center;gap:8px;color:var(--muted);font-size:12px;font-weight:800;
      background:rgba(18,18,26,.72);border:1px solid rgba(255,255,255,.08);border-radius:999px;
      padding:8px 12px;backdrop-filter: blur(8px);box-shadow:0 0 0 1px rgba(0,0,0,.35)}
    .pimg{width:18px;height:18px;border-radius:6px;object-fit:cover;border:1px solid rgba(255,255,255,.10)}
  </style>
</head>
<body>
  <div class="modal">
    <div class="row">
      <div class="brand">
        <div class="logo">${logoInner}</div>
        <div class="mini">Discord</div>
      </div>
      <div class="content">
        <h1>🔒 Transcript bloqueado por senha</h1>
        <p>Cole o token gerado ao finalizar o ticket.</p>
        <div class="hr"></div>
        <div class="label">Cole a senha aqui</div>
        <input id="token" placeholder="Ex: 0d7683d" autocomplete="one-time-code" />
        <button id="btn" type="button">Desbloquear</button>
        <div id="err" class="err"></div>
        <div class="hint">O token expira automaticamente.</div>
      </div>
    </div>
  </div>
  <script src="/assets/transcript.js" defer></script>
  <div class="powered">
    <div class="pbar">${poweredLogo} Powered by Tlzinx</div>
  </div>
</body>
</html>`;

    const rate = new Map();
    const server = http.createServer(async (req, res) => {
        try {
            const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
            const ip = (req.headers["x-forwarded-for"] ? String(req.headers["x-forwarded-for"]).split(",")[0] : req.socket.remoteAddress) || "unknown";
            const now = Date.now();
            const r = rate.get(ip) || { n: 0, ts: now };
            if (now - r.ts > 60_000) { r.n = 0; r.ts = now; }
            r.n++;
            rate.set(ip, r);
            if (r.n > 30) {
                res.writeHead(429, { "content-type": "application/json" });
                res.end(JSON.stringify({ ok: false, error: "Muitas tentativas. Aguarde 1 minuto." }));
                return;
            }

            if (req.method === "GET" && url.pathname === "/health") {
                res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
                res.end(JSON.stringify({ ok: true, app: "PLF", ts: Date.now() }));
                return;
            }
            if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/transcript" || url.pathname === "/transcript/")) {
                res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
                res.end(html);
                return;
            }
            if (req.method === "GET" && (url.pathname === "/stats" || url.pathname === "/stats/")) {
                res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
                res.end(statsHtml);
                return;
            }
            if (req.method === "GET" && (url.pathname === "/assets/stats.js" || url.pathname === "/assets/stats.js/")) {
                res.writeHead(200, { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" });
                res.end(statsJs);
                return;
            }
            if (req.method === "GET" && (url.pathname === "/assets/transcript.js" || url.pathname === "/assets/transcript.js/")) {
                res.writeHead(200, { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" });
                res.end(transcriptJs);
                return;
            }
            if (req.method === "POST" && (url.pathname === "/api/transcript" || url.pathname === "/api/transcript/")) {
                let body = "";
                req.on("data", (c) => { body += c; if (body.length > 50_000) req.destroy(); });
                req.on("end", async () => {
                    let payload = null;
                    try { payload = JSON.parse(body || "{}"); } catch {}
                    const tokenNorm = normalizeToken(payload?.token);
                    if (!tokenNorm || tokenNorm.length < 7) {
                        res.writeHead(400, { "content-type": "application/json" });
                        res.end(JSON.stringify({ ok: false, error: "Token inválido." }));
                        return;
                    }
                    const h = hashToken(tokenNorm);
                    const metaKey = `ticket.transcriptTokens.${h}`;
                    const meta = general.get(metaKey) || null;
                    const expiresAt = Number(meta?.expiresAt) || 0;
                    if (!meta?.channelId || !expiresAt || Date.now() > expiresAt) {
                        try { general.delete(metaKey); } catch {}
                        res.writeHead(404, { "content-type": "application/json" });
                        res.end(JSON.stringify({ ok: false, error: "Token não encontrado ou expirado." }));
                        return;
                    }
                    const stored = readTranscriptStoreFromDb(String(meta.channelId));
                    if (!stored) {
                        res.writeHead(404, { "content-type": "application/json" });
                        res.end(JSON.stringify({ ok: false, error: "Transcript expirada ou não encontrada." }));
                        return;
                    }
                    const buf = Buffer.from(stored.base64, "base64");
                    const outHtml = applyTranscriptTheme(buf.toString("utf8"));
                    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
                    res.end(JSON.stringify({ ok: true, html: outHtml }));
                });
                return;
            }
            if (req.method === "POST" && (url.pathname === "/api/stats" || url.pathname === "/api/stats/")) {
                let body = "";
                req.on("data", (c) => { body += c; if (body.length > 50_000) req.destroy(); });
                req.on("end", async () => {
                    let payload = null;
                    try { payload = JSON.parse(body || "{}"); } catch {}
                    if (!statsPasswordHash) {
                        res.writeHead(503, { "content-type": "application/json", "cache-control": "no-store" });
                        res.end(JSON.stringify({ ok: false, error: "Senha do painel não configurada (STATS_SITE_PASSWORD)." }));
                        return;
                    }
                    const pwdNorm = normalizeToken(payload?.password);
                    if (!pwdNorm) {
                        res.writeHead(400, { "content-type": "application/json", "cache-control": "no-store" });
                        res.end(JSON.stringify({ ok: false, error: "Senha inválida." }));
                        return;
                    }
                    if (hashToken(pwdNorm) !== statsPasswordHash) {
                        res.writeHead(401, { "content-type": "application/json", "cache-control": "no-store" });
                        res.end(JSON.stringify({ ok: false, error: "Senha incorreta." }));
                        return;
                    }

                    const days = Number(payload?.days) || 30;
                    const data = getDashboardStatsSafe({ days });
                    const statsGuild = pickStatsGuild(client);
                    const guildName = statsGuild?.name || null;
                    const memberCount = Number(statsGuild?.memberCount) || 0;
                    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
                    res.end(JSON.stringify({ ok: true, data: { ...data, guildName, memberCount, app: "PLF" } }));
                });
                return;
            }

            res.writeHead(404, { "content-type": "application/json" });
            res.end(JSON.stringify({ ok: false, error: "Not found" }));
        } catch {
            try {
                res.writeHead(500, { "content-type": "application/json" });
                res.end(JSON.stringify({ ok: false, error: "Erro interno" }));
            } catch {}
        }
    });

    server.listen(port, host, () => {
        const envUrl = String(process.env.TRANSCRIPT_SITE_URL || "").trim();
        const cleanedUrl = envUrl
            ? envUrl
                .replace(/[`"'"]/g, "")
                .replace(/\s+/g, "")
                .replace(/\/(?:transcript|stats)\/?$/i, "")
            : "";
        const publicUrl = cleanedUrl
            ? (/^https?:\/\//i.test(cleanedUrl) ? cleanedUrl : `https://${cleanedUrl}`).replace(/\/+$/, "")
            : "";
        const shown = publicUrl ? `${publicUrl}/transcript` : `http://localhost:${port}/transcript`;
        console.log(`> Transcript Site: ${shown}`);
    });
}

module.exports = {
    name: "ready",
    run: async (client) => {
        console.clear();
        console.log('> Developer: Tlzinx');
        console.log('> Apps: Tlzinx Studio');
        console.log(`> Bot: Bot Online com sucesso em ${client.user.tag}`);

        const { token } = require("../../config.json");

        const updateBotDescription = async () => {
            const desired = `**- 𝕽𝖊𝖒𝖊𝖒𝖇𝖊𝖗𝖘\n-https://discord.gg/cEY2VEBkzS**`;
            const now = Date.now();
            const last = Number(general.get("bot.description.lastPatchedAt")) || 0;
            const nextTryAt = Number(general.get("bot.description.nextTryAt")) || 0;
            const minIntervalMs = 24 * 60 * 60 * 1000;
            if (now < nextTryAt) return;
            if (now - last < minIntervalMs) return;

            try {
                await axios.patch(`https://discord.com/api/v10/applications/${client.user.id}`, {
                    description: desired
                }, {
                    timeout: 10000,
                    headers: {
                        Authorization: `Bot ${token}`,
                        "Content-Type": "application/json"
                    }
                });
                general.set("bot.description.lastPatchedAt", now);
                general.delete("bot.description.nextTryAt");
            } catch (e) {
                const retryAfter = Number(e?.response?.data?.retry_after) || Number(e?.response?.headers?.["retry-after"]) || 0;
                if ((e?.response?.status === 429 || e?.status === 429) && retryAfter > 0) {
                    general.set("bot.description.nextTryAt", now + retryAfter * 1000);
                } else {
                    general.set("bot.description.nextTryAt", now + 30 * 60 * 1000);
                }
                const msg = String(e?.message || "Erro ao atualizar descrição").slice(0, 200);
                await reportSwallowedError(client, "ready:updateBotDescription", new Error(msg));
            }
        };

        // Atividades personalizadas para o bot
        const customActivities = [
            { name: "THE ANGELS", type: ActivityType.Playing }
        ];
      
        const updateActivity = () => {
            const randomActivity = customActivities[Math.floor(Math.random() * customActivities.length)];
            client.user.setPresence({
                activities: [randomActivity],
                status: "online",
            });
        };

        await updateBotDescription().catch(() => null);
        setInterval(() => updateBotDescription().catch(() => null), 60 * 60 * 1000);

        try {
            startTranscriptSiteServer(client);
        } catch (e) {
            await reportSwallowedError(client, "ready:transcriptSite:start", e);
        }

        const rehidratarSetPainel = async () => {
            const chId = general.get("setpainel.panel_channel_id");
            const msgId = general.get("setpainel.panel_message_id");
            const msgIds = general.get("setpainel.panel_message_ids") || [];
            if (!chId) return;
            const channel = client.channels.cache.get(chId);
            if (!channel) return;
            const checkIds = Array.isArray(msgIds) && msgIds.length ? msgIds : (msgId ? [msgId] : []);
            const existsAll = checkIds.length
                ? (await Promise.all(checkIds.map(id => channel.messages.fetch(id).then(() => true).catch(() => false)))).every(Boolean)
                : false;
            if (existsAll) return;
            const cfgApar = general.get("setpainel.aparencia") || {};
            const cfgBtn = general.get("setpainel.botao") || {};
            const pages = buildSingleButtonPanelV2({
                titulo: cfgApar.titulo || "Central de Setagem",
                descricao: cfgApar.descricao || "Clique no botão abaixo para abrir sua setagem em tópico.",
                cor: cfgApar.cor || (general.get("bot.cor") || "#00FFFF"),
                buttonCustomId: "ticket_set",
                buttonLabel: cfgBtn.label || "Set Painel",
                buttonEmoji: cfgBtn.emoji || "🪪",
                buttonStyle: cfgBtn.style || 2,
                thumbnailUrl: cfgApar.miniatura || null,
                bannerUrl: cfgApar.banner || null,
                bannerPosition: "above"
            });
            const ids = await upsertV2MultiMessage(client, channel, Array.isArray(msgIds) ? msgIds : (msgId ? [msgId] : []), pages);
            general.set("setpainel.panel_message_id", ids[0]);
            general.set("setpainel.panel_message_ids", ids);
        };
        await rehidratarSetPainel();

        // Atualização automática de hierarquias
        const autoUpdateHierarchies = async () => {
            await atualizarHierarquia(client, "gerencia");
            await atualizarHierarquia(client, "elite");
            await atualizarHierarquia(client, "call");
            await atualizarHierarquia(client, "recrutamento");
            await atualizarHierarquia(client, "feminina");
        };

        // Roda uma vez no startup
        await autoUpdateHierarchies();

        // Configura o intervalo (padrão 5 horas se não configurado)
        const intervalMs = Number(general.get("hierarquia.interval_ms")) || 18000000;
        setInterval(autoUpdateHierarchies, intervalMs);

        const enviarMensagensAutomaticas = async () => {
            try {
                const ativo = general.get("auto.status") || false;
                const lista = general.get("auto.mensagens") || [];
                if (!ativo || !lista.length) return;
                const agora = Date.now();
                for (let i = 0; i < lista.length; i++) {
                    const item = lista[i];
                    const ultimo = item.lastSent || 0;
                    const intervaloMs = (item.intervalMin || 1) * 60 * 1000;
                    if (agora - ultimo >= intervaloMs) {
                        const itemChannels = Array.isArray(item.channels) ? item.channels.filter(Boolean) : [];
                        const destinos = itemChannels;
                        if (!destinos.length) continue;
                        const card = v2Card({
                            title: item.title,
                            description: item.desc,
                            accentColor: general.get("bot.cor") || "#00FFFF",
                            thumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
                        });
                        const modeRaw = String(item.buttonMode || "default_disabled");
                        const buttonMode =
                            modeRaw === "no_button" ? "no_button" :
                            ((modeRaw === "custom_link" || modeRaw === "custom_disabled") ? "custom_link" : "default_disabled");
                        const componentsToSend = [...card];
                        if (buttonMode !== "no_button") {
                            if (buttonMode === "custom_link") {
                                const url = String(item.buttonUrl || "").trim();
                                if (/^https?:\/\/\S+/i.test(url)) {
                                    const btn = new ButtonBuilder()
                                        .setLabel(String(item.buttonLabel || "Abrir").slice(0, 80))
                                        .setStyle(5)
                                        .setURL(url);
                                    if (item.buttonEmoji) btn.setEmoji(item.buttonEmoji);
                                    const row = new ActionRowBuilder().addComponents(btn);
                                    componentsToSend.push(row.toJSON());
                                }
                            } else {
                                const row = new ActionRowBuilder().addComponents(
                                    new ButtonBuilder()
                                        .setLabel("Mensagem automática")
                                        .setStyle(2)
                                        .setDisabled(true)
                                        .setCustomId(`auto_disabled_${item.id}`)
                                );
                                componentsToSend.push(row.toJSON());
                            }
                        }
                        for (const destinoId of destinos) {
                            const channel = client.channels.cache.get(destinoId) || await client.channels.fetch(destinoId).catch(() => null);
                            if (!channel?.isTextBased?.()) continue;
                            await postV2(client, channel.id, componentsToSend).catch(() => null);
                        }
                        item.lastSent = agora;
                    }
                }
                general.set("auto.mensagens", lista);
            } catch (e) {
                await reportSwallowedError(client, "ready:enviarMensagensAutomaticas", e);
            }
        };
        setInterval(enviarMensagensAutomaticas, 60000);

        startCallRankScheduler(client);

        const backupTargetChannelId = "1494028042559951073";
        const sourceBackupTargetChannelId = "1495064440289235054";
        const backupIntervalMs = 24 * 60 * 60 * 1000;
        const backupCheckMs = 60 * 60 * 1000;
        const makeBackupName = () => {
            const iso = new Date().toISOString().replace(/[:.]/g, "-");
            return `backup-${iso}`;
        };
        const listDbFiles = () => {
            const dir = path.join(process.cwd(), "DataBaseJson");
            let files = [];
            try {
                files = fs.readdirSync(dir)
                    .filter(f => f.toLowerCase().endsWith(".json"))
                    .map(f => path.join(dir, f));
            } catch {}
            return files;
        };
        const sendDbBackup = async () => {
            const now = Date.now();
            const last = Number(general.get("backup.db.lastSentAt")) || 0;
            if (now - last < backupIntervalMs) return;

            const channel =
                client.channels.cache.get(backupTargetChannelId) ||
                await client.channels.fetch(backupTargetChannelId).catch(() => null);
            if (!channel?.isTextBased?.()) return;

            const stamp = makeBackupName();
            const files = listDbFiles();
            if (!files.length) return;

            const attachments = [];
            for (const fp of files) {
                try {
                    const buf = fs.readFileSync(fp);
                    const base = path.basename(fp, ".json");
                    attachments.push({ attachment: buf, name: `${base}-${stamp}.json` });
                } catch {}
            }
            if (!attachments.length) return;

            try {
                for (let i = 0; i < attachments.length; i += 8) {
                    const chunk = attachments.slice(i, i + 8);
                    const ts = Math.floor(now / 1000);
                    await channel.send({
                        content: `Backup automático do banco de dados • <t:${ts}:F>`,
                        files: chunk
                    }).catch(() => null);
                }
                general.set("backup.db.lastSentAt", now);
            } catch (e) {
                await reportSwallowedError(client, "ready:backup_db:send_channel", e);
            }
        };

        const buildSourceZipBuffer = async () => {
            return new Promise((resolve, reject) => {
                const bufs = [];
                const archive = archiver("zip", { zlib: { level: 9 } });
                archive.on("warning", (err) => {
                    if (err?.code === "ENOENT") return;
                    reject(err);
                });
                archive.on("error", (err) => reject(err));
                archive.on("data", (d) => bufs.push(d));
                archive.on("end", () => resolve(Buffer.concat(bufs)));

                const cwd = process.cwd();
                archive.glob("**/*", {
                    cwd,
                    dot: true,
                    ignore: [
                        "node_modules/**",
                        "DataBaseJson/**",
                        ".env",
                        ".env.*",
                        ".git/**",
                        "transcripts/**"
                    ]
                });
                archive.finalize().catch(() => null);
            });
        };

        const splitBuffer = (buf, maxBytes) => {
            const out = [];
            for (let i = 0; i < buf.length; i += maxBytes) out.push(buf.slice(i, i + maxBytes));
            return out;
        };

        const sendSourceBackup = async () => {
            const now = Date.now();
            const last = Number(general.get("backup.source.lastSentAt")) || 0;
            if (now - last < backupIntervalMs) return;

            const channel =
                client.channels.cache.get(sourceBackupTargetChannelId) ||
                await client.channels.fetch(sourceBackupTargetChannelId).catch(() => null);
            if (!channel?.isTextBased?.()) return;

            let zipBuf = null;
            try {
                zipBuf = await buildSourceZipBuffer();
            } catch (e) {
                await reportSwallowedError(client, "ready:backup_source:zip", e);
                return;
            }
            if (!zipBuf?.length) return;

            const stamp = makeBackupName();
            const ts = Math.floor(now / 1000);
            const maxPartBytes = 7_500_000;
            const parts = splitBuffer(zipBuf, maxPartBytes);
            const total = parts.length;

            try {
                await channel.send({
                    content: `Backup automático da source • <t:${ts}:F>\nPartes: \`${total}\` • Tamanho: \`${(zipBuf.length / 1024 / 1024).toFixed(2)}MB\``
                }).catch(() => null);

                const attachments = parts.map((p, idx) => ({
                    attachment: p,
                    name: `source-${stamp}.zip.part${String(idx + 1).padStart(3, "0")}_of_${String(total).padStart(3, "0")}`
                }));
                for (let i = 0; i < attachments.length; i += 8) {
                    const chunk = attachments.slice(i, i + 8);
                    await channel.send({ files: chunk }).catch(() => null);
                }

                general.set("backup.source.lastSentAt", now);
            } catch (e) {
                await reportSwallowedError(client, "ready:backup_source:send_channel", e);
            }
        };
        await sendDbBackup().catch(() => null);
        await sendSourceBackup().catch(() => null);
        setInterval(() => {
            sendDbBackup().catch(() => null);
            sendSourceBackup().catch(() => null);
        }, backupCheckMs);


        const getJanelaMs = () => {
            const v = Number(general.get("protecao.janela_ms"));
            return Number.isFinite(v) && v >= 60 * 1000 ? v : 10 * 60 * 1000;
        };
        const getLimites = () => {
            const cfg = general.get("protecao.limites") || {};
            const channelDelete = Number.isFinite(Number(cfg.channelDelete)) ? Number(cfg.channelDelete) : 3;
            const banKick = Number.isFinite(Number(cfg.banKick)) ? Number(cfg.banKick) : 3;
            const roleRemovals = Number.isFinite(Number(cfg.roleRemovals)) ? Number(cfg.roleRemovals) : 10;
            return { channelDelete, banKick, roleRemovals };
        };
        const contadores = {
            channelDelete: new Map(),
            banKick: new Map(),
            roleRemovals: new Map()
        };
        const registar = (mapa, id, vezes = 1) => {
            const agora = Date.now();
            const lista = mapa.get(id) || [];
            const janela = getJanelaMs();
            let filtrada = lista.filter(t => (agora - t) <= janela);
            for (let i = 0; i < vezes; i++) filtrada.push(agora);
            mapa.set(id, filtrada);
            return filtrada.length;
        };
        const canalLogs = (guild) => {
            const id =
                general.get("protecao.logs_channel") ||
                general.get("ticket.definicoes.logsstaff") ||
                general.get("setpainel.definicoes.logsstaff") ||
                general.get("ticket_elite.definicoes.logsstaff") ||
                general.get("setagem.logs_channel_id") ||
                general.get("ausencia.logs");
            return id ? guild.channels.cache.get(id) : null;
        };
        const punir = async (guild, executorId, motivo) => {
            if (isOwner(executorId)) return;
            const membro = guild.members.cache.get(executorId) || await guild.members.fetch(executorId).catch(() => null);
            if (!membro) return;
            const modo = String(general.get("protecao.punicao") || "roles");
            if (modo === "none") return;
            let acao = "Remover cargos";
            let anterior = [];
            try {
                if (modo === "ban") {
                    acao = "Banir";
                    await guild.members.ban(executorId, { reason: motivo }).catch(() => null);
                } else if (modo === "kick") {
                    acao = "Expulsar";
                    await membro.kick(motivo).catch(() => null);
                } else {
                    anterior = membro.roles.cache.filter(r => r.id !== guild.id).map(r => r);
                    await membro.roles.set([]).catch(() => null);
                }
            } catch (e) {
                await reportSwallowedError(client, "ready:protecao:punir", e);
            }
            const ch = canalLogs(guild);
            if (ch) {
                const components = v2Card({
                    title: `${guild.name} - Proteção`,
                    description: `Punição aplicada por ação suspeita.`,
                    accentColor: general.get("bot.cor") || "#00FFFF",
                    thumbnailUrl: guild.iconURL?.({ dynamic: true }) || null,
                    fields: [
                        { name: "Executor", value: `${membro}` },
                        { name: "Motivo", value: `${motivo}` },
                        { name: "Ação", value: `\`${acao}\`` },
                        { name: "Cargos Removidos", value: anterior.length ? anterior.map(r => `<@&${r.id}>`).join(" • ") : "`Nenhum`" },
                        { name: "Horário", value: `<t:${Math.floor(Date.now()/1000)}:F>` }
                    ]
                });
                postV2(client, ch.id, components).catch(() => null);
            }
        };

        client.on(Events.GuildBanAdd, async (ban) => {
            if (!general.get("protecao.status")) return;
            const guild = ban.guild;
            const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanAdd, limit: 1 }).catch(() => null);
            const entry = logs?.entries?.first();
            if (!entry) return;
            if (entry.target?.id !== ban.user.id) return;
            if (Date.now() - entry.createdTimestamp > 15000) return;
            const executorId = entry.executor?.id;
            if (!executorId) return;
            const total = registar(contadores.banKick, executorId);
            const limites = getLimites();
            if (total > limites.banKick) {
                await punir(guild, executorId, "Banimentos em massa");
            }
        });

        client.on(Events.GuildMemberRemove, async (member) => {
            if (!general.get("protecao.status")) return;
            const guild = member.guild;
            const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberKick, limit: 1 }).catch(() => null);
            const entry = logs?.entries?.first();
            if (!entry) return;
            if (entry.target?.id !== member.user.id) return;
            if (Date.now() - entry.createdTimestamp > 15000) return;
            const executorId = entry.executor?.id;
            if (!executorId) return;
            const total = registar(contadores.banKick, executorId);
            const limites = getLimites();
            if (total > limites.banKick) {
                await punir(guild, executorId, "Expulsões em massa");
            }
        });

        client.on(Events.ChannelDelete, async (channel) => {
            if (!general.get("protecao.status")) return;
            const guild = channel.guild;
            const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.ChannelDelete, limit: 1 }).catch(() => null);
            const entry = logs?.entries?.first();
            if (!entry) return;
            if (Date.now() - entry.createdTimestamp > 15000) return;
            const executorId = entry.executor?.id;
            if (!executorId) return;
            const total = registar(contadores.channelDelete, executorId);
            const limites = getLimites();
            if (total > limites.channelDelete) {
                await punir(guild, executorId, "Exclusões de canais em massa");
            }
        });

        // A partir daqui, não punimos por edições de estrutura; foco em exclusões, ban/kick e remoção de cargos

        client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
            const removidos = oldMember.roles.cache.filter(r => !newMember.roles.cache.has(r.id));
            const adicionados = newMember.roles.cache.filter(r => !oldMember.roles.cache.has(r.id));
            if (!removidos.size && !adicionados.size) return;
            const guild = newMember.guild;
            if (!guild) return;

            // --- VERIFICAÇÃO DE BLACKLIST NA ENTRADA DE CARGOS ---
            const blGlobal = general.get("blacklist_global") || {};
            const blCfg = general.get("blacklist") || {};
            if (blCfg.status && blGlobal[newMember.id]) {
                if (adicionados.size > 0) {
                    try {
                        const allRoles = newMember.roles.cache.filter(r => r.id !== guild.id);
                        if (allRoles.size > 0) {
                            await newMember.roles.remove(allRoles, "Membro está na Blacklist Global");
                        }
                        const logChannelId = general.get("blacklist.logs_try");
                        if (logChannelId) {
                            const logChannel = client.channels.cache.get(logChannelId) || await client.channels.fetch(logChannelId).catch(() => null);
                            if (logChannel) {
                                const blData = blGlobal[newMember.id];
                                const card = v2Card({
                                    title: "BLACKLIST - TENTATIVA DE RECEBER CARGOS",
                                    description: `O usuário ${newMember} tentou receber cargos mas foi impedido por estar na Blacklist.`,
                                    accentColor: "#FF0000",
                                    thumbnailUrl: newMember.displayAvatarURL?.({ dynamic: true }) || null,
                                    fields: [
                                        { name: "USUÁRIO", value: `<@${newMember.id}> - \`${newMember.id}\`` },
                                        { name: "ID NO JOGO", value: `\`${blData.id_jogo}\`` },
                                        { name: "AÇÃO", value: "Todos os cargos removidos automaticamente." }
                                    ]
                                });
                                await postV2(client, logChannelId, card).catch(() => null);
                            }
                        }
                    } catch (e) {
                        console.error("[Blacklist] Erro ao remover cargos de membro em blacklist:", e);
                    }
                    return;
                }
            }
            // -----------------------------------------------------
            const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberRoleUpdate, limit: 1 }).catch(() => null);
            const entry = logs?.entries?.first();
            const executor = entry?.executor;
            const executorId = executor?.id || null;
            const entryOk = entry && entry.target?.id === newMember.id && (Date.now() - entry.createdTimestamp) <= 15000;
            const ch = canalLogs(guild);
            if (general.get("protecao.status") && removidos.size && executorId) {
                const total = registar(contadores.roleRemovals, executor.id, removidos.size);
                const limites = getLimites();
                if (total > limites.roleRemovals) {
                    await punir(guild, executor.id, "Remoção massiva de cargos de membros");
                }
            }
            if (general.get("protecao.status") && removidos.size && ch) {
                const components = v2Card({
                    title: `${guild.name} - Alteração de Cargos`,
                    description: `Cargos removidos de ${newMember}.`,
                    accentColor: general.get("bot.cor") || "#00FFFF",
                    thumbnailUrl: guild.iconURL?.({ dynamic: true }) || null,
                    fields: [
                        { name: "Executor", value: executor ? `${executor}` : "`Indefinido`" },
                        { name: "Removidos", value: removidos.map(r => `<@&${r.id}>`).join(" • ") },
                        { name: "Horário", value: `<t:${Math.floor(Date.now()/1000)}:F>` }
                    ]
                });
                postV2(client, ch.id, components).catch(() => null);
            }

            const roleGuardStatus = general.get("role_guard.status") || false;
            if (!roleGuardStatus || !adicionados.size) return;
            if (!entryOk) return;
            if (!executorId || executorId === client.user.id) return;
            const logSetAll = general.get("role_guard.log_set_all") || false;
            if (logSetAll && ch) {
                const addedListRaw = adicionados.map(r => `<@&${r.id}>`).join(" • ");
                const addedList = addedListRaw.length > 1024 ? `${addedListRaw.slice(0, 1021)}...` : addedListRaw;
                const components = v2Card({
                    title: `${guild.name} - Setagem de Cargos`,
                    description: `Cargo(s) adicionados em ${newMember}.`,
                    accentColor: general.get("bot.cor") || "#00FFFF",
                    thumbnailUrl: guild.iconURL?.({ dynamic: true }) || null,
                    fields: [
                        { name: "Executor", value: executor ? `${executor}` : "`Indefinido`" },
                        { name: "Adicionados", value: addedList || "`Nenhum`" },
                        { name: "Horário", value: `<t:${Math.floor(Date.now() / 1000)}:F>` }
                    ]
                });
                postV2(client, ch.id, components).catch(() => null);
            }
            if (isOwner(executorId)) return;

            const bypassRoles = general.get("role_guard.bypass_roles") || [];
            const bypassUsers = general.get("role_guard.bypass_users") || [];
            const regras = general.get("role_guard.rules") || {};
            const allowedRolesLegacy = general.get("role_guard.allowed_roles") || [];
            const grantorRolesLegacy = general.get("role_guard.grantor_roles") || [];

            const bypassSet = new Set(Array.isArray(bypassRoles) ? bypassRoles : [bypassRoles].filter(Boolean));
            const bypassUserSet = new Set(Array.isArray(bypassUsers) ? bypassUsers : [bypassUsers].filter(Boolean));
            const legacyAllowedSet = new Set(Array.isArray(allowedRolesLegacy) ? allowedRolesLegacy : [allowedRolesLegacy].filter(Boolean));
            const legacyGrantorSet = new Set(Array.isArray(grantorRolesLegacy) ? grantorRolesLegacy : [grantorRolesLegacy].filter(Boolean));

            let executorMember = guild.members.cache.get(executorId) || await guild.members.fetch(executorId).catch(() => null);
            const executorHasBypass = executorMember ? executorMember.roles.cache.some(r => bypassSet.has(r.id)) : false;
            if (executorHasBypass) return;
            if (bypassUserSet.has(executorId)) return;
            const regrasKeys = (regras && typeof regras === "object") ? Object.keys(regras) : [];
            const regrasKeySet = new Set(regrasKeys);
            const executorGrantorRoles = executorMember
                ? executorMember.roles.cache.filter(r => regrasKeySet.has(r.id))
                : null;
            const executorIsGrantorByRules = executorGrantorRoles ? executorGrantorRoles.size > 0 : false;
            const executorIsGrantorLegacy = executorMember
                ? executorMember.roles.cache.some(r => legacyGrantorSet.has(r.id))
                : false;
            const executorIsGrantor = executorIsGrantorByRules || executorIsGrantorLegacy;

            const allowedSet = new Set();
            if (executorGrantorRoles && executorGrantorRoles.size > 0) {
                for (const role of executorGrantorRoles.values()) {
                    const arr = regras?.[role.id]?.allowed || [];
                    for (const id of (Array.isArray(arr) ? arr : [arr].filter(Boolean))) allowedSet.add(id);
                }
            } else {
                for (const id of legacyAllowedSet) allowedSet.add(id);
            }
            if (!allowedSet.size) return;

            const toRemove = [];
            for (const role of adicionados.values()) {
                if (role.id === guild.id) continue;
                if (executorIsGrantor && !allowedSet.has(role.id)) {
                    toRemove.push(role);
                }
            }

            if (!toRemove.length) return;
            const unique = Array.from(new Map(toRemove.map(r => [r.id, r])).values());

            try {
                await newMember.roles.remove(unique, "Controle de cargos: remoção automática");
            } catch (e) {
                await reportSwallowedError(client, "ready:role_guard:remove_roles", e);
                return;
            }

            const ch2 = canalLogs(guild);
            if (ch2) {
                const removedList = unique.map(r => `<@&${r.id}>`).join(" • ");
                const motivo = "Cargo fora da lista permitida.";
                const components = v2Card({
                    title: `${guild.name} - Controle de Cargos`,
                    description: `O bot removeu cargo(s) indevidos após setagem.`,
                    accentColor: general.get("bot.cor") || "#00FFFF",
                    thumbnailUrl: guild.iconURL?.({ dynamic: true }) || null,
                    fields: [
                        { name: "Executor", value: `${executor} • \`${executorId}\`` },
                        { name: "Alvo", value: `${newMember} • \`${newMember.id}\`` },
                        { name: "Removidos", value: removedList },
                        { name: "Motivo", value: motivo },
                        { name: "Horário", value: `<t:${Math.floor(Date.now()/1000)}:F>` }
                    ]
                });
                postV2(client, ch2.id, components).catch(() => null);
            }
        });
    }
};                     
