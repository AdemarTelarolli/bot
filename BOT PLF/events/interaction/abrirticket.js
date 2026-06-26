const {
    ChannelType,
    ButtonBuilder,
    ActionRowBuilder,
    Routes,
    ThreadAutoArchiveDuration,
    StringSelectMenuBuilder,
    UserSelectMenuBuilder,
    ChannelSelectMenuBuilder,
    RoleSelectMenuBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle
} = require("discord.js");
const discordTranscripts = require("discord-html-transcripts");

const { general, tickets } = require("../../DataBaseJson");
const { trackStat } = require("../../Functions/stats");
const { incrementSetPainelCloseCount } = require("../../Functions/callrank");
const { owner } = require("../../config.json");
const { v2Card, v2MessageFlags, respondInteractionV2, sendDMV2 } = require("../../Functions/uiV2");
const fs = require('fs');
const path = require('path');
const crypto = require("crypto");

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

function parseAccentColorInt(color) {
    const raw = String(color || "").trim();
    const hex = raw.startsWith("#") ? raw.slice(1) : raw;
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
    return parseInt(hex, 16);
}

function transcriptStoreKey(channelId) {
    return `ticket.transcripts.${channelId}`;
}

function saveTranscriptStore(channelId, { ownerId, base64, createdAt } = {}) {
    if (!channelId || !ownerId || !base64) return false;
    general.set(transcriptStoreKey(channelId), {
        ownerId: String(ownerId),
        base64: String(base64),
        createdAt: Number(createdAt) || Date.now()
    });
    return true;
}

function normalizeTranscriptToken(raw) {
    return String(raw || "").trim().replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

function generateTranscriptToken() {
    return crypto.randomBytes(4).toString("hex").slice(0, 7);
}

function hashTranscriptToken(token) {
    return crypto.createHash("sha256").update(String(token || ""), "utf8").digest("hex");
}

function storeTranscriptToken({ channelId, ownerId, ttlMs = 24 * 60 * 60 * 1000 } = {}) {
    if (!channelId || !ownerId) return null;
    const token = generateTranscriptToken();
    const norm = normalizeTranscriptToken(token);
    const hash = hashTranscriptToken(norm);
    const createdAt = Date.now();
    const expiresAt = createdAt + (Number(ttlMs) || 0);
    general.set(`ticket.transcriptTokens.${hash}`, {
        channelId: String(channelId),
        ownerId: String(ownerId),
        createdAt,
        expiresAt
    });
    return { token, hash, createdAt, expiresAt };
}

function getTranscriptSiteUrl() {
    const envUrl = String(process.env.TRANSCRIPT_SITE_URL || "").trim();
    if (envUrl) {
        const cleaned = envUrl
            .replace(/[`"'"]/g, "")
            .replace(/\s+/g, "")
            .replace(/\/(?:transcript|stats)\/?$/i, "");
        const normalized = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
        return normalized.replace(/\/+$/, "");
    }
    const port = Number(process.env.PORT || process.env.TRANSCRIPT_PORT || 3000);
    return `http://localhost:${port}`;
}

function buildTranscriptButtonRow({ siteUrl }) {
    const url = String(siteUrl || "").trim().replace(/\/+$/, "");
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setLabel("Visualizar Transcript")
            .setStyle(5)
            .setURL(`${url}/transcript`)
            .setEmoji("📄")
    ).toJSON();
}

async function safeDeferReplyEphemeral(interaction) {
    try {
        if (interaction.deferred || interaction.replied) return true;
        await interaction.deferReply({ flags: 64 });
        return true;
    } catch (e) {
        if (e?.code === 10062) return false;
        const msg = String(e?.message || "");
        if (msg.includes("Unknown interaction")) return false;
        throw e;
    }
}

async function safeEditReply(interaction, payload) {
    try {
        if (interaction.deferred || interaction.replied) {
            await interaction.editReply(payload).catch(() => null);
            return;
        }
        await interaction.reply({ ...(payload || {}), flags: 64 }).catch(() => null);
    } catch {}
}

function stripMessageComponentsForTranscript(messages) {
    const list = Array.isArray(messages) ? messages : [];
    for (const m of list) {
        try {
            Object.defineProperty(m, "components", { value: [], configurable: true });
        } catch {}
        try {
            m.components = [];
        } catch {}
    }
    return list;
}

function extractReadableTextFromComponents(components) {
    const out = [];
    const visit = (node) => {
        if (!node || typeof node !== "object") return;
        if (typeof node.toJSON === "function") {
            try { visit(node.toJSON()); } catch {}
        }
        if (node.type === 10 && typeof node.content === "string") {
            const t = node.content.replace(/\u200b/g, "").trim();
            if (t) out.push(t);
        }
        if (node.type === 2 && typeof node.label === "string") {
            const t = String(node.label).trim();
            if (t) out.push(`[Botão] ${t}`);
        }
        if (typeof node.content === "string" && node.type !== 10) {
            const t = node.content.replace(/\u200b/g, "").trim();
            if (t) out.push(t);
        }
        if (typeof node.label === "string" && node.type !== 2) {
            const t = String(node.label).trim();
            if (t) out.push(`[Botão] ${t}`);
        }
        if (node.media?.url) {
            const t = String(node.media.url).trim();
            if (t) out.push(t);
        }
        if (Array.isArray(node.components)) node.components.forEach(visit);
        if (Array.isArray(node.items)) node.items.forEach(visit);
        if (node.accessory) visit(node.accessory);
    };
    (Array.isArray(components) ? components : []).forEach(visit);
    return out;
}

function injectComponentsTextForTranscript(messages) {
    const list = Array.isArray(messages) ? messages : [];
    for (const m of list) {
        const comps = Array.isArray(m?.components) ? m.components : [];
        if (!comps.length) continue;
        const texts = extractReadableTextFromComponents(comps);
        if (!texts.length) continue;
        const block = ["📎 Componentes (V2):", ...texts].join("\n");
        try {
            const prev = String(m.content || "").trim();
            m.content = prev ? `${prev}\n\n${block}` : block;
        } catch {}
    }
    return list;
}

function escapeHtml(s) {
    return String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatTextToHtml(s) {
    const raw = escapeHtml(s);
    return raw
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\n/g, "<br/>");
}

function renderV2ComponentsToHtml(components) {
    const parts = [];
    const renderNode = (node) => {
        if (!node || typeof node !== "object") return;
        if (typeof node.toJSON === "function") {
            try { renderNode(node.toJSON()); } catch {}
        }
        if (node.type === 10 && typeof node.content === "string") {
            const t = node.content.replace(/\u200b/g, "").trim();
            if (!t) return;
            const isH1 = t.startsWith("# ");
            const isH2 = t.startsWith("## ");
            const isH3 = t.startsWith("### ");
            const tag = isH1 ? "h1" : isH2 ? "h2" : isH3 ? "h3" : "p";
            const clean = isH1 ? t.slice(2) : isH2 ? t.slice(3) : isH3 ? t.slice(4) : t;
            parts.push(`<${tag} class="v2t">${formatTextToHtml(clean)}</${tag}>`);
            return;
        }
        if (node.type === 14) {
            parts.push(`<hr class="v2d"/>`);
            return;
        }
        if (node.type === 2 && typeof node.label === "string") {
            const label = String(node.label || "").trim();
            if (!label) return;
            const url = node.url ? String(node.url) : "";
            if (url) parts.push(`<a class="v2btn" href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>`);
            else parts.push(`<span class="v2btn">${escapeHtml(label)}</span>`);
            return;
        }
        if (node.type === 9 && Array.isArray(node.components)) {
            node.components.forEach(renderNode);
            if (node.accessory) renderNode(node.accessory);
            return;
        }
        if (Array.isArray(node.components)) node.components.forEach(renderNode);
        if (Array.isArray(node.items)) node.items.forEach(renderNode);
        if (node.accessory) renderNode(node.accessory);
    };
    (Array.isArray(components) ? components : []).forEach(renderNode);
    const btns = parts.filter(p => p.includes('class="v2btn"'));
    const text = parts.filter(p => !p.includes('class="v2btn"'));
    const out = [];
    out.push(...text);
    if (btns.length) out.push(`<div class="v2btns">${btns.join("")}</div>`);
    return out.join("");
}

function generateTicketStyleTranscriptHtml({ guildName, guildId, channelName, channelId, generatedAt, messages }) {
    const title = `${guildName || "Servidor"} ⬢ ${channelName || "ticket"}`;
    const safeGuildId = guildId ? String(guildId).match(/\d{17,20}/)?.[0] : "";
    const safeChannelId = channelId ? String(channelId).match(/\d{17,20}/)?.[0] : "";
    const gen = generatedAt ? new Date(generatedAt) : new Date();
    const tz = "America/Sao_Paulo";
    const genDate = gen.toLocaleDateString("pt-BR", { timeZone: tz });
    const genTime = gen.toLocaleTimeString("pt-BR", { timeZone: tz, hour12: false });
    const bgUrlRaw = String(process.env.TRANSCRIPT_BG_URL || "").trim();
    const bgUrl = /^https?:\/\/\S+/i.test(bgUrlRaw) ? bgUrlRaw.replace(/'/g, "%27") : "";
    const bgLayer = bgUrl ? `url('${bgUrl}') center/cover fixed no-repeat,` : "";
    const brandUrlRaw = String(process.env.TRANSCRIPT_BRAND_URL || process.env.TRANSCRIPT_BRAND_UR || process.env.TRANSCRIPT_LOGO_URL || "").trim();
    const brandUrl = /^https?:\/\/\S+/i.test(brandUrlRaw) ? brandUrlRaw.replace(/"/g, "%22").replace(/'/g, "%27") : "";
    const poweredLogo = brandUrl ? `<img class="pimg" src="${brandUrl}" alt="logo" />` : "";
    const formatWhen = (d) => {
        try {
            const dt = d instanceof Date ? d : new Date(d);
            if (!dt || Number.isNaN(dt.getTime())) return "";
            const date = dt.toLocaleDateString("pt-BR", { timeZone: tz });
            const time = dt.toLocaleTimeString("pt-BR", { timeZone: tz, hour12: false });
            return `${date} - ${time}`;
        } catch {
            return "";
        }
    };
    const items = [];
    for (const m of (Array.isArray(messages) ? messages : [])) {
        const authorName = m?.author?.username || m?.author?.tag || "Usuário";
        const authorBot = !!m?.author?.bot;
        const when = m?.createdAt ? formatWhen(m.createdAt) : (m?.createdTimestamp ? formatWhen(m.createdTimestamp) : "");
        const avatar = m?.author?.displayAvatarURL?.({ dynamic: true, size: 64 }) || m?.author?.avatarURL?.() || "";
        const content = String(m?.content || "").trim();
        const comps = Array.isArray(m?.components) ? m.components : [];
        const embeds = Array.isArray(m?.embeds) ? m.embeds : [];
        const attachments = m?.attachments?.size ? [...m.attachments.values()] : [];

        const blocks = [];
        if (comps.length) {
            const html = renderV2ComponentsToHtml(comps);
            if (html.trim()) blocks.push(`<div class="card">${html}</div>`);
        }
        if (embeds.length) {
            for (const e of embeds) {
                const et = e?.title ? `<h2 class="v2t">${formatTextToHtml(e.title)}</h2>` : "";
                const ed = e?.description ? `<p class="v2t">${formatTextToHtml(e.description)}</p>` : "";
                const ef = Array.isArray(e?.fields) && e.fields.length
                    ? `<div class="fields">${e.fields.map(f => {
                        const n = f?.name ? `<div class="fname">${formatTextToHtml(f.name)}</div>` : "";
                        const v = f?.value ? `<div class="fval">${formatTextToHtml(f.value)}</div>` : "";
                        return `<div class="field">${n}${v}</div>`;
                    }).join("")}</div>`
                    : "";
                const piece = `${et}${ed}${ef}`.trim();
                if (piece) blocks.push(`<div class="card">${piece}</div>`);
            }
        }
        if (content) blocks.push(`<div class="card"><p class="v2t">${formatTextToHtml(content)}</p></div>`);
        if (attachments.length) {
            const a = attachments.map(att => {
                const url = String(att?.url || "");
                const name = String(att?.name || "arquivo");
                const isImg = /\.(png|jpe?g|gif|webp)$/i.test(url);
                if (isImg) return `<a class="alink" href="${escapeHtml(url)}" target="_blank" rel="noreferrer"><img class="img" src="${escapeHtml(url)}" alt="${escapeHtml(name)}"/></a>`;
                return `<a class="alink" href="${escapeHtml(url)}" target="_blank" rel="noreferrer">📎 ${escapeHtml(name)}</a>`;
            }).join("");
            blocks.push(`<div class="card">${a}</div>`);
        }
        if (!blocks.length) continue;

        items.push(`
        <div class="msg ${authorBot ? "bot" : ""}">
          <div class="mhead">
            ${avatar ? `<img class="av" src="${escapeHtml(avatar)}" alt="avatar"/>` : `<div class="av ph"></div>`}
            <div class="mmeta">
              <div class="an">${escapeHtml(authorName)}${authorBot ? `<span class="badge">BOT</span>` : ""}</div>
              ${when ? `<div class="ts">${escapeHtml(when)}</div>` : ""}
            </div>
          </div>
          <div class="mbody">
            ${blocks.join("")}
          </div>
        </div>`);
    }

    return `<!doctype html>
<html lang="pt-br">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="tlx_transcript_v2" content="1"/>
  <title>${escapeHtml(title)}</title>
  ${brandUrl ? `<link rel="icon" href="${brandUrl}" />` : ""}
  <style>
    :root{--bg:#0f111a;--panel:#12121a;--panel2:#0f0f16;--txt:#ffffff;--muted:#c9c9d6;--line:rgba(154,106,255,.22);--acc:rgba(154,106,255,.55)}
    body{margin:0;min-height:100vh;background:
      radial-gradient(900px circle at 20% 0%, rgba(154,106,255,.20), transparent 45%),
      radial-gradient(700px circle at 80% 10%, rgba(88,101,242,.16), transparent 45%),
      ${bgLayer}
      var(--bg);color:var(--txt);font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial;padding:22px}
    .wrap{max-width:980px;margin:0 auto}
    .shell{border:2px solid var(--acc);border-radius:12px;box-shadow:0 0 0 1px rgba(0,0,0,.4),0 0 30px rgba(154,106,255,.18);overflow:hidden}
    .top{background:rgba(18,18,26,.9);padding:14px 16px;border-bottom:1px solid var(--line)}
    .grid{display:grid;grid-template-columns:1.2fr 1.2fr .8fr;gap:16px}
    .hcol{display:flex;flex-direction:column;gap:6px;min-width:0}
    .hv{font-weight:800;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .hid{color:var(--muted);font-size:12px;word-break:break-all}
    .list{background:rgba(18,18,26,.76);padding:14px}
    .msg{padding:10px 0;border-bottom:1px solid rgba(255,255,255,.06)}
    .msg:last-child{border-bottom:0}
    .mhead{display:flex;gap:10px;align-items:center}
    .av{width:36px;height:36px;border-radius:10px;object-fit:cover;background:#23233a}
    .av.ph{background:#2a2a44}
    .an{font-weight:700}
    .badge{margin-left:8px;font-size:11px;padding:2px 6px;border-radius:8px;background:rgba(88,101,242,.18);border:1px solid rgba(88,101,242,.35);color:#cdd2ff}
    .ts{color:var(--muted);font-size:11px}
    .mbody{margin-left:46px;margin-top:8px;display:flex;flex-direction:column;gap:10px}
    .card{background:rgba(15,15,22,.9);border:1px solid rgba(255,255,255,.08);border-left:4px solid rgba(154,106,255,.35);border-radius:10px;padding:12px}
    .v2t{margin:0;color:var(--txt);line-height:1.35}
    h1.v2t{font-size:16px;margin:0 0 8px}
    h2.v2t{font-size:14px;margin:0 0 8px}
    h3.v2t{font-size:13px;margin:0 0 8px}
    p.v2t{font-size:13px;color:var(--muted)}
    code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:rgba(255,255,255,.08);padding:2px 6px;border-radius:8px}
    .v2d{border:0;height:1px;background:rgba(255,255,255,.09);margin:10px 0}
    .v2btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
    .v2btn{display:inline-block;padding:8px 10px;border-radius:10px;background:#2b2d3a;border:1px solid rgba(255,255,255,.12);color:#fff;text-decoration:none;font-weight:700;font-size:12px}
    .fields{display:grid;grid-template-columns:1fr;gap:10px}
    .field{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07);border-radius:10px;padding:10px}
    .fname{font-weight:800;margin-bottom:6px}
    .fval{color:var(--muted);font-size:13px;line-height:1.35}
    .alink{color:#79c0ff;text-decoration:none}
    .img{max-width:100%;border-radius:10px;border:1px solid rgba(255,255,255,.08)}
    .powered{position:fixed;left:0;right:0;bottom:18px;display:flex;justify-content:center;pointer-events:none}
    .pbar{pointer-events:auto;display:flex;align-items:center;gap:8px;color:var(--muted);font-size:12px;font-weight:800;
      background:rgba(18,18,26,.72);border:1px solid rgba(255,255,255,.08);border-radius:999px;
      padding:8px 12px;backdrop-filter: blur(8px);box-shadow:0 0 0 1px rgba(0,0,0,.35)}
    .pimg{width:18px;height:18px;border-radius:6px;object-fit:cover;border:1px solid rgba(255,255,255,.10)}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="shell">
      <div class="top">
        <div class="grid">
          <div class="hcol">
            <div class="hv">${escapeHtml(String(guildName || "Servidor"))}</div>
            <div class="hid">${escapeHtml(safeGuildId || "N/A")}</div>
          </div>
          <div class="hcol">
            <div class="hv">${escapeHtml(String(channelName || "ticket"))}</div>
            <div class="hid">${escapeHtml(safeChannelId || "N/A")}</div>
          </div>
          <div class="hcol">
            <div class="hv">${escapeHtml(genDate)}</div>
            <div class="hid">${escapeHtml(genTime)}</div>
          </div>
        </div>
      </div>
      <div class="list">
        ${items.join("") || `<div class="msg"><div class="mbody" style="margin-left:0"><div class="card"><p class="v2t">Sem mensagens.</p></div></div></div>`}
      </div>
    </div>
  </div>
  <div class="powered">
    <div class="pbar">${poweredLogo} Powered by Tlzinx</div>
  </div>
</body>
</html>`;
}

async function createTranscriptSafe(channel, options) {
    if (!channel || (typeof channel.isTextBased === 'function' && !channel.isTextBased())) return null;
    const allMessages = [];
    let lastMessageId;
    const limit = options?.limit;
    const resolvedLimit = typeof limit === "undefined" || limit === -1 ? Infinity : limit;
    try {
        while (true) {
            const fetchLimitOptions = { limit: 100, before: lastMessageId };
            if (!lastMessageId) delete fetchLimitOptions.before;
            const messages = await channel.messages.fetch(fetchLimitOptions);
            allMessages.push(...messages.values());
            lastMessageId = messages.lastKey();
            if (messages.size < 100) break;
            if (allMessages.length >= resolvedLimit) break;
        }
    } catch (fetchErr) {
        if (String(fetchErr.message).includes("Unknown Channel") || String(fetchErr.message).includes("Missing Permissions")) return null;
        throw fetchErr;
    }
    if (resolvedLimit < allMessages.length) allMessages.splice(resolvedLimit);

    try {
        let fetched = 0;
        for (const m of allMessages) {
            if (fetched >= 25) break;
            const isBotMsg = !!m?.author?.bot;
            const hasContent = !!String(m?.content || "").trim();
            const hasEmbeds = Array.isArray(m?.embeds) && m.embeds.length;
            const hasAttachments = m?.attachments?.size > 0;
            const hasComponents = Array.isArray(m?.components) && m.components.length;
            if (!isBotMsg || hasContent || hasEmbeds || hasAttachments || hasComponents) continue;
            const raw = await fetchMessageRaw(channel.client, channel.id, m.id);
            if (raw?.components?.length) {
                try { m.components = raw.components; } catch {}
                fetched++;
            }
        }
    } catch {}

    const ordered = allMessages.reverse();
    const guildName = channel?.guild?.name || null;
    const guildId = channel?.guild?.id || null;
    const channelName = channel?.name || null;
    const channelId = channel?.id || null;
    const html = generateTicketStyleTranscriptHtml({ guildName, guildId, channelName, channelId, generatedAt: Date.now(), messages: ordered });
    return Buffer.from(html, "utf8");
}

async function postV2(client, channelId, components, content = null) {
    if (content && String(content).trim().length) {
        await client.rest.post(Routes.channelMessages(channelId), {
            body: { content: String(content) }
        }).catch(() => null);
    }
    return client.rest.post(Routes.channelMessages(channelId), {
        body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components }
    }).catch(() => null);
}

async function fetchMessageRaw(client, channelId, messageId) {
    try {
        return await client.rest.get(Routes.channelMessage(channelId, messageId));
    } catch {
        return null;
    }
}

async function replaceAssumirButtonInV2Message(client, channelId, messageId, display) {
    const msg = await fetchMessageRaw(client, channelId, messageId);
    if (!msg || !Array.isArray(msg.components) || !msg.components.length) return false;
    const comps = JSON.parse(JSON.stringify(msg.components));
    let changed = false;
    for (const top of comps) {
        if (top?.type !== 17 || !Array.isArray(top.components)) continue;
        for (const child of top.components) {
            if (child?.type !== 1 || !Array.isArray(child.components)) continue;
            for (let i = 0; i < child.components.length; i++) {
                const btn = child.components[i];
                if (btn?.type === 2 && btn?.custom_id === 'assumirticket') {
                    child.components[i] = {
                        type: 2,
                        style: 2,
                        label: `Assumido por: ${display}`,
                        custom_id: 'assumido_por',
                        emoji: { name: "✅" },
                        disabled: true
                    };
                    changed = true;
                    break;
                }
            }
        }
    }
    if (!changed) return false;
    try {
        await client.rest.patch(Routes.channelMessage(channelId, messageId), {
            body: { components: comps }
        });
        return true;
    } catch {
        return false;
    }
}

async function replyOrEditInteractionV2(interaction, { components, ephemeral = false }) {
    const data = {
        flags: v2MessageFlags({ ephemeral }),
        content: null,
        embeds: null,
        attachments: null,
        poll: null,
        stickers: null,
        components
    };

    try {
        if (!interaction.deferred && !interaction.replied) {
            await interaction.client.rest.post(Routes.interactionCallback(interaction.id, interaction.token), {
                body: { type: 4, data },
                auth: false
            });
            return;
        }

        await interaction.client.rest.patch(Routes.webhookMessage(interaction.applicationId, interaction.token, "@original"), {
            body: data,
            auth: false
        });
    } catch (e) {
        if (Number(e?.code) === 10062) return;
        throw e;
    }
}

function buildTicketLogV2Components({ title, accentColor, thumbnailUrl, blocks, transcriptCustomId, transcriptUrl }) {
    const thumb = String(thumbnailUrl || "").trim();
    const isWellFormedUrl = (url) => {
        const s = String(url || "").trim();
        if (!s) return false;
        if (!/^https?:\/\//i.test(s)) return false;
        try { new URL(s); return true; } catch { return false; }
    };
    const section = isWellFormedUrl(thumb)
        ? { type: 9, accessory: { type: 11, media: { url: thumb } }, components: [{ type: 10, content: `# ${title}` }] }
        : { type: 10, content: `# ${title}` };
    const transcriptHref = isWellFormedUrl(transcriptUrl) ? String(transcriptUrl).trim() : null;
    const transcriptButton = transcriptHref
        ? {
            type: 2,
            style: 5,
            label: "Visualizar Transcript",
            url: transcriptHref,
            emoji: { id: "1303147982375485521" }
        }
        : {
            type: 2,
            style: 3,
            label: "Ver Transcript",
            custom_id: String(transcriptCustomId || ""),
            emoji: { id: "1303147982375485521" }
        };
    const row = {
        type: 1,
        components: [transcriptButton]
    };
    const components = [section];
    for (const b of (Array.isArray(blocks) ? blocks : [])) {
        if (!b) continue;
        components.push({ type: 14, divider: true, spacing: 1 }, { type: 10, content: String(b) });
    }
    components.push({ type: 14, divider: true, spacing: 1 }, row);
    return [{ type: 17, accent_color: accentColor ?? 0, components }];
}

function buildTicketOpenLogV2Components({ title, accentColor, thumbnailUrl, blocks }) {
    const thumb = String(thumbnailUrl || "").trim();
    const isWellFormedUrl = (url) => {
        const s = String(url || "").trim();
        if (!s) return false;
        if (!/^https?:\/\//i.test(s)) return false;
        try { new URL(s); return true; } catch { return false; }
    };
    const header = isWellFormedUrl(thumb)
        ? { type: 9, accessory: { type: 11, media: { url: thumb } }, components: [{ type: 10, content: `# ${title}` }] }
        : { type: 10, content: `# ${title}` };
    const components = [header];
    for (const b of (Array.isArray(blocks) ? blocks : [])) {
        if (!b) continue;
        if (components.length > 1) components.push({ type: 14, divider: true, spacing: 1 });
        components.push({ type: 10, content: String(b) });
    }
    return [
        {
            type: 17,
            accent_color: accentColor ?? 0,
            components
        }
    ];
}

const __swallowLogLimiter = new Map();
async function reportSwallowedError(client, interaction, where, error) {
    try {
        const now = Date.now();
        const msg = error?.stack || error?.message || String(error);
        const key = `${where}|${error?.code || ""}|${String(error?.message || error || "").slice(0, 80)}`;
        const last = __swallowLogLimiter.get(key) || 0;
        if (now - last < 15000) return;
        __swallowLogLimiter.set(key, now);
        console.error(`[${new Date(now).toISOString()}] ${where}`, error);
        const guild = interaction?.guild || (interaction?.guildId ? client.guilds.cache.get(interaction.guildId) : null);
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
                { name: "Usuário", value: interaction?.user ? `${interaction.user} | \`${interaction.user.id}\`` : "`N/A`" },
                { name: "Canal", value: interaction?.channel ? `<#${interaction.channel.id}> | \`${interaction.channel.id}\`` : "`N/A`" },
                { name: "Erro", value: `\`\`\`\n${errShort}\n\`\`\`` }
            ]
        });
        await postV2(client, ch.id, components).catch(() => null);
    } catch (e) {
        console.error(`[${new Date().toISOString()}] reportSwallowedError falhou`, e);
    }
}

module.exports = {
    name: "interactionCreate",
    run: async (interaction, client) => {
        if (!(
            (typeof interaction.isButton === 'function' && interaction.isButton()) ||
            (typeof interaction.isStringSelectMenu === 'function' && interaction.isStringSelectMenu()) ||
            (typeof interaction.isModalSubmit === 'function' && interaction.isModalSubmit())
        )) return;

        const { customId, values } = interaction;
        if (interaction.isButton() && (customId === 'setagem_iniciar')) return;
        if (interaction.isModalSubmit() && interaction.customId === 'modal_setagem') return;
        
        // Código do botão "sairticket"
        if (interaction.isButton() && customId === 'sairticket') {
            const idCanalTicket = interaction.channel.id;
            const donoTicket = tickets.get(`${idCanalTicket}.dono`);

            if (donoTicket !== interaction.user.id) {
                return interaction.reply({
                    content: "❌ | Apenas o user que abriu o ticket pode utilizar esse comando.",
                    flags: 64
                });
            }

            try { await interaction.deferUpdate().catch(() => null); } catch {}

            if (interaction.channel.type === ChannelType.PrivateThread || interaction.channel.type === ChannelType.PublicThread) {
                await interaction.channel.members.remove(interaction.user.id);
                const linhaAcoes = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId('fecharticket')
                        .setStyle(4)
                        .setEmoji("1246953338541441036")
                );
                const mention = `${general.get("ticket.definicoes.cargostaff") ? `<@&${general.get("ticket.definicoes.cargostaff")}>` : `${owner}`}`;
                const components = v2Card({
                    title: `${interaction.user.username} - Atendimento Abandonado`,
                    description: `${mention}\n\n-# O Membro ${interaction.user}, finalizou seu atendimento.\n\n**Observação:** Confira o histórico de mensagens do atendimento acima, e caso precise arquivar ou remover este canal/tópico, utilize o botão abaixo.`,
                    accentColor: general.get("bot.cor") || "#00FFFF",
                    thumbnailUrl: interaction.user.displayAvatarURL?.({ dynamic: true }) || null
                });
                await postV2(client, interaction.channel.id, [...components, linhaAcoes.toJSON()]).catch(() => null);

            } else {
                await interaction.channel.permissionOverwrites.edit(interaction.user.id, {
                    ViewChannel: false
                });

                const linhaAcoes = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId('fecharticket')
                        .setStyle(4)
                        .setEmoji("1246953338541441036")
                );
                const cfgStaff = general.get("ticket.definicoes.cargostaff");
                const mention = Array.isArray(cfgStaff)
                    ? cfgStaff.filter(id => interaction.guild.roles.cache.has(id)).map(id => `<@&${id}>`).join(' ')
                    : (cfgStaff ? `<@&${cfgStaff}>` : `${ownerIds[0] || owner}`);
                const components = v2Card({
                    title: `${interaction.user.username} - Atendimento Abandonado`,
                    description: `${mention}\n\n-# O Membro ${interaction.user}, abandonou seu atendimento.\n\n**Observação:** Confira o histórico de mensagens do atendimento acima. Caso precise deletar permanentemente este canal/tópico, clique no botão de lixeira abaixo.`,
                    accentColor: general.get("bot.cor") || "#00FFFF",
                    thumbnailUrl: interaction.user.displayAvatarURL?.({ dynamic: true }) || null
                });
                await postV2(client, interaction.channel.id, [...components, linhaAcoes.toJSON()]).catch(() => null);

            }
        }

        // Código do botão "fecharticket" -> abre modal para Considerações Finais
        if (interaction.isButton() && customId === "fecharticket") {
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            const isEliteTicket = tickets.get(`${interaction.channel.id}.elite`) === true;
            const idCargoStaff = isSetTicket
                ? general.get("setpainel.definicoes.cargostaff")
                : (isEliteTicket ? general.get("ticket_elite.definicoes.cargostaff") : general.get("ticket.definicoes.cargostaff"));
            const hasStaffRole = Array.isArray(idCargoStaff)
                ? idCargoStaff.some(id => interaction.member.roles.cache.has(id))
                : interaction.member.roles.cache.has(idCargoStaff);
            if (!(isOwner(interaction.user.id) || hasStaffRole)) {
                try {
                    await interaction.reply({ content: "❌ | Somente membros da equipe (staff) podem fechar esse ticket.", flags: 64 });
                } catch (e) {
                    if (!String(e.message).includes("Unknown Channel") && !String(e.message).includes("Interaction has already been acknowledged")) {
                        await reportSwallowedError(client, interaction, "abrirticket:fecharticket:reply_sem_permissao", e);
                    }
                }
                return;
            }
            const usarConsideracoes = general.get("ticket.functions.consideracoes") || false;
            if (usarConsideracoes) {
                const modal = new ModalBuilder()
                    .setCustomId('finalizarTicketModal')
                    .setTitle('Finalizar Ticket');
                const obsInput = new TextInputBuilder()
                    .setCustomId('obsInterna')
                    .setLabel('Observações (interno) (opcional)')
                    .setStyle(TextInputStyle.Paragraph)
                    .setMaxLength(1000)
                    .setRequired(false);
                const input = new TextInputBuilder()
                    .setCustomId('consideracoesFinais')
                    .setLabel('Considerações Finais (opcional)')
                    .setStyle(TextInputStyle.Paragraph)
                    .setMaxLength(1000)
                    .setRequired(false);
                const ar1 = new ActionRowBuilder().addComponents(obsInput);
                const ar2 = new ActionRowBuilder().addComponents(input);
                modal.addComponents(ar1, ar2);
                await interaction.showModal(modal);
            } else {
                const idCanalTicket = interaction.channel.id;
                const channel = interaction.channel;
                const donoTicket = tickets.get(`${idCanalTicket}.dono`);
                const yyy24 = interaction.guild.members.cache.get(donoTicket);
                const nomeFuncao = tickets.get(`${interaction.channel.id}.nmfunc`) || "Não Definido";
                const consideracoes = "Atendimento Finalizado";
                try {
                    const acked = await safeDeferReplyEphemeral(interaction);
                    const transcript = await createTranscriptSafe(interaction.channel, {
                        limit: -1,
                        returnType: 'buffer',
                        saveImages: true,
                        footerText: `https://discord.gg/E2SRYkY5VA`,
                        poweredBy: false
                    });
                    const tokenInfo = transcript && yyy24?.user?.id
                        ? (storeTranscriptToken({ channelId: idCanalTicket, ownerId: yyy24.user.id }) || null)
                        : null;
                    if (transcript && yyy24?.user?.id) {
                        saveTranscriptStore(idCanalTicket, {
                            ownerId: yyy24.user.id,
                            base64: Buffer.from(transcript).toString("base64"),
                            createdAt: Date.now()
                        });
                    }
                    if (transcript) {
                        const filePath = path.join(process.cwd(), "transcripts", `downloadTranscript-${idCanalTicket}.html`);
                        const filePathAlt = path.join(process.cwd(), "transcriptss", `downloadTranscript-${idCanalTicket}.html`);
                        try {
                            const dir = path.dirname(filePath);
                            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
                        } catch (e) {
                            await reportSwallowedError(client, interaction, "abrirticket:finalizar:mkdir_transcripts", e);
                        }
                        fs.writeFileSync(filePath, transcript);
                        try {
                            const dir2 = path.dirname(filePathAlt);
                            if (!fs.existsSync(dir2)) fs.mkdirSync(dir2, { recursive: true });
                            fs.writeFileSync(filePathAlt, transcript);
                        } catch (e) {
                            await reportSwallowedError(client, interaction, "abrirticket:finalizar:mkdir_transcriptss", e);
                        }
                    }
                    const agora = Math.floor(Date.now() / 1000);
                    const criado = Math.floor((channel.createdTimestamp || Date.now()) / 1000);
                    const isSetTicket = tickets.get(`${idCanalTicket}.isset`) === true;
                    const obsSalva = tickets.get(`${idCanalTicket}.obs_interna`) || null;
                    const obsTextoSalvo = typeof obsSalva === "string" ? obsSalva : (obsSalva && typeof obsSalva.texto === "string" ? obsSalva.texto : "");
                    const obsTexto = String(obsTextoSalvo || "").trim();
                    const canalNome = channel.name;
                    const canalFmt = canalNome.startsWith('🎫') ? canalNome : `🎫 ・ ${canalNome}`;
                    const infoSet = {
                        name: `**Informações da setagem:**`,
                        value: [
                            `• Canal: ${canalFmt}`,
                            `• Aberto: <t:${criado}:R>`,
                            `• Autor: ${yyy24 ? `${yyy24}` : "\`Não encontrado\`"}`
                        ].join('\n'),
                        inline: false
                    };
                    const infoStaff = {
                        name: isSetTicket ? `Informações staff:` : `Informações do ticket:`,
                        value: [
                            `• Staff que Finalizou: ${interaction.member} | \`${interaction.user.id}\``,
                            `• Categoria: \`${nomeFuncao}\``,
                            `• Horário Finalizado: <t:${agora}:F>`
                        ].join('\n'),
                        inline: false
                    };
                    const infoTicket = {
                        name: `** Informações do ticket**:`,
                        value: [
                            `• Canal: ${canalFmt}`,
                            `• Aberto: <t:${criado}:R>`,
                            `• Autor: ${yyy24 ? `${yyy24}` : "\`Não encontrado\`"}`
                        ].join('\n'),
                        inline: false
                    };
                    const consider = {
                        name: `Considerações Finais:`,
                        value: `• ${consideracoes}`,
                        inline: false
                    };
                    const infoBlock = [
                        isSetTicket ? "## <:pasta26:1514438985655652362>Informações da Setagem" : "## <:pasta26:1514438985655652362>Informações do Ticket",
                        "",
                        `• 🎫 Canal: ${canalFmt}`,
                        `• <:addMembro:1514439029041397860> Autor: ${yyy24 ? `${yyy24}` : "\`Não encontrado\`"}`,
                        `• <:horadeatendimento:1514439474271223938> Aberto há: <t:${criado}:R>`
                    ].join('\n');
                    const detailsBlock = [
                        "## <:fechar:1514439102563487894>Detalhes do Encerramento",
                        "",
                        `• <:staffteam:1514439364468543619> Staff Responsável: ${interaction.member} | ${interaction.user.id}`,
                        `• <:ticketbot:1514439365886087198> Categoria: ${isSetTicket ? "Setagem" : nomeFuncao}`,
                        `• <:horadeatendimento:1514439474271223938> Finalizado em: <t:${agora}:F>`
                    ].join('\n');
                    const obsBlock = obsTexto ? ["## <:renomearTicket:1391510356597149716> Observações", "", obsTexto].join('\n') : null;
                    const considerBlock = [
                        "## <a:fixa_ai:1514439369505640560> Considerações Finais",
                        "",
                        `• ${consideracoes}`
                    ].join('\n');
                    const siteUrl = getTranscriptSiteUrl();
                    const transcriptUrl = `${String(siteUrl || "").trim().replace(/\/+$/, "")}/transcript`;
                    const siteBlock = tokenInfo?.token
                        ? [
                            "## 🔐 Senha do Site",
                            `# ||\`${tokenInfo.token}\`||`
                        ].join("\n")
                        : null;
                    const isElite = tickets.get(`${idCanalTicket}.elite`) === true;
                    const logsRaw = isSetTicket
                        ? (general.get("setpainel.definicoes.logsstaff") || general.get("ticket.definicoes.logsstaff"))
                        : (isElite ? general.get("ticket_elite.definicoes.logsstaff") : general.get("ticket.definicoes.logsstaff"));
                    const logsId = typeof logsRaw === "string" ? (logsRaw.match(/\d{17,20}/)?.[0] || null) : logsRaw;
                    let canallogs24 = logsId ? client.channels.cache.get(logsId) : null;
                    if (!canallogs24 && logsId) {
                        canallogs24 = await client.channels.fetch(logsId).catch(() => null);
                    }
                    if (canallogs24?.isTextBased?.() || canallogs24?.type) {
                        try {
                            const thumb =
                                (isElite ? general.get("ticket_elite.aparencia.miniatura") : general.get("ticket.aparencia.miniatura")) ||
                                interaction.guild.iconURL() ||
                                "";
                            const componentsV2 = buildTicketLogV2Components({
                                title: isSetTicket ? "<a:megafone:1514438943733452850>SETAGEM FINALIZADA COM SUCESSO!" : "<a:megafone:1514438943733452850>TICKET FINALIZADO COM SUCESSO!",
                                accentColor: parseAccentColorInt(general.get("bot.cor")) ?? 0,
                                thumbnailUrl: thumb,
                                blocks: [infoBlock, detailsBlock, ...(obsBlock ? [obsBlock] : []), considerBlock, ...(siteBlock ? [siteBlock] : [])],
                                transcriptCustomId: `downloadTranscript-${idCanalTicket}`,
                                transcriptUrl
                            });
                            const resLog = await client.rest.post(Routes.channelMessages(canallogs24.id), {
                                body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components: componentsV2 }
                            }).catch(() => null);
                        } catch (e) {
                            await reportSwallowedError(client, interaction, "abrirticket:finalizar:enviar_logs", e);
                            try {
                                const fallback = [
                                    isSetTicket ? "<a:megafone:1514438943733452850>SETAGEM FINALIZADA COM SUCESSO!" : "<a:megafone:1514438943733452850>TICKET FINALIZADO COM SUCESSO!",
                                    `Canal: ${canalFmt}`,
                                    `Autor: ${yyy24 ? `${yyy24}` : "Não encontrado"}`,
                                    `Staff: ${interaction.user.id}`,
                                    `Categoria: ${isSetTicket ? "Setagem" : nomeFuncao}`,
                                    `Finalizado em: <t:${agora}:F>`
                                ].join("\n");
                                await client.rest.post(Routes.channelMessages(canallogs24.id), { body: { content: fallback } }).catch(() => null);
                            } catch {}
                        }
                    }
                    try {
                        try { tickets.delete(`${idCanalTicket}.obs_interna`); } catch {}
                        if (!isSetTicket && yyy24?.user) {
                            const siteUrl = getTranscriptSiteUrl();
                            const transcriptUrl = `${String(siteUrl || "").trim().replace(/\/+$/, "")}/transcript`;
                            const cardUser = v2Card({
                                title: "Ticket Finalizado! 📌",
                                accentColor: general.get("bot.cor") || "#00FFFF",
                                thumbnailUrl: null,
                                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                                bodyDivider: false,
                                fields: [
                                    { name: "Seu Ticket", value: `\`[ ${channel.name} ]\`` },
                                    { name: "Categoria", value: `\`${nomeFuncao}\`` },
                                    { name: "Aberto em", value: `<t:${criado}:F>` },
                                    { name: "Finalizado em", value: `<t:${agora}:F>` },
                                    { name: "Staff que Finalizou", value: `${interaction.member}` },
                                    { name: "Considerações Finais", value: `⬢ ${consideracoes}` },
                                    ...(tokenInfo?.token ? [{ name: "Senha do Site", value: `# ||**\`${tokenInfo.token}\`**||` }] : [])
                                ]
                            });
                            try {
                                const transcriptButtonRow = {
                                    type: 1,
                                    components: [
                                        {
                                            type: 2,
                                            style: 5,
                                            label: "Visualizar Transcript",
                                            url: transcriptUrl,
                                            emoji: { id: "1303147982375485521" }
                                        }
                                    ]
                                };
                                cardUser?.[0]?.components?.push({ type: 14, divider: true, spacing: 1 }, transcriptButtonRow);
                            } catch {}
                            await sendDMV2(client, yyy24.user, {
                                components: [...cardUser]
                            }).catch(() => null);
                        }
                    } catch (e) {
                        await reportSwallowedError(client, interaction, "abrirticket:finalizar:enviar_dm_transcript", e);
                    }
                    if (acked) await safeEditReply(interaction, { content: '<:certob:1492079602338762853> Ticket finalizado.' });
                } catch (e) {
                    await reportSwallowedError(client, interaction, "abrirticket:finalizar:main", e);
                    try {
                        await safeEditReply(interaction, { content: '`⚠️ Ticket finalizado, porém houve um erro ao gerar/enviar a transcript/log.`' });
                    } catch (e2) {
                        await reportSwallowedError(client, interaction, "abrirticket:finalizar:editReply_erro_log", e2);
                    }
                }
                try {
                    const donoTicket = tickets.get(`${idCanalTicket}.dono`);
                    const isSetTicket = tickets.get(`${idCanalTicket}.isset`) === true;
                    if (isSetTicket) {
                        await incrementSetPainelCloseCount(client, interaction.guild.id, interaction.user.id);
                    }
                    tickets.delete(`${idCanalTicket}`);
                    if (isSetTicket && donoTicket) {
                        try { general.delete(`setpainel.userOpen.${donoTicket}`); } catch (e) { await reportSwallowedError(client, interaction, "abrirticket:finalizar:delete_setpainel_userOpen", e); }
                    }
                    if (channel && !channel.deleted) {
                        await channel.delete().catch(() => null);
                    }
                } catch (e) {
                    if (!String(e.message).includes("Unknown Channel")) {
                        await reportSwallowedError(client, interaction, "abrirticket:finalizar:delete_channel", e);
                    }
                }
            }
        }

        // Submissão do modal de finalização: gera transcript e envia log com Considerações Finais (sem senha)
        if (interaction.isModalSubmit() && interaction.customId === 'finalizarTicketModal') {
            const idCanalTicket = interaction.channel.id;
            const channel = interaction.channel;
            const donoTicket = tickets.get(`${idCanalTicket}.dono`);
            const yyy24 = interaction.guild.members.cache.get(donoTicket);
            const nomeFuncao = tickets.get(`${interaction.channel.id}.nmfunc`) || "Não Definido";
            const consideracoes = interaction.fields.getTextInputValue('consideracoesFinais') || "Atendimento Finalizado";
            let obsInterna = "";
            try {
                obsInterna = interaction.fields.getTextInputValue('obsInterna') || "";
            } catch {}
            obsInterna = String(obsInterna || "").trim();
            const obsSalva = tickets.get(`${idCanalTicket}.obs_interna`) || null;
            const obsTextoSalvo = typeof obsSalva === "string" ? obsSalva : (obsSalva && typeof obsSalva.texto === "string" ? obsSalva.texto : "");
            if (!obsInterna) obsInterna = String(obsTextoSalvo || "").trim();

            try {
                const acked = await safeDeferReplyEphemeral(interaction);

                const transcript = await createTranscriptSafe(interaction.channel, {
                    limit: -1,
                    returnType: 'buffer',
                    saveImages: true,
                    footerText: `https://discord.gg/E2SRYkY5VA`,
                    poweredBy: false
                });
                const tokenInfo = transcript && yyy24?.user?.id
                    ? (storeTranscriptToken({ channelId: idCanalTicket, ownerId: yyy24.user.id }) || null)
                    : null;
                if (transcript && yyy24?.user?.id) {
                    saveTranscriptStore(idCanalTicket, {
                        ownerId: yyy24.user.id,
                        base64: Buffer.from(transcript).toString("base64"),
                        createdAt: Date.now()
                    });
                }

                if (transcript) {
                    const filePath = path.join(process.cwd(), "transcripts", `downloadTranscript-${idCanalTicket}.html`);
                    const filePathAlt = path.join(process.cwd(), "transcriptss", `downloadTranscript-${idCanalTicket}.html`);
                    try {
                        const dir = path.dirname(filePath);
                        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
                    } catch (e) {
                        await reportSwallowedError(client, interaction, "abrirticket:finalizarModal:mkdir_transcripts", e);
                    }
                    fs.writeFileSync(filePath, transcript);
                    try {
                        const dir2 = path.dirname(filePathAlt);
                        if (!fs.existsSync(dir2)) fs.mkdirSync(dir2, { recursive: true });
                        fs.writeFileSync(filePathAlt, transcript);
                    } catch (e) {
                        await reportSwallowedError(client, interaction, "abrirticket:finalizarModal:mkdir_transcriptss", e);
                    }
                }

                const agora = Math.floor(Date.now() / 1000);
                const criado = Math.floor((channel.createdTimestamp || Date.now()) / 1000);

                const isSetTicket = tickets.get(`${idCanalTicket}.isset`) === true;
                const canalNome = channel.name;
                    const canalFmt = canalNome.startsWith('🎫') ? canalNome : `🎫 ・ ${canalNome}`;
                const infoSet = {
                    name: `Informações da setagem:`,
                    value: [
                        `• Canal: ${canalFmt}`,
                        `• Aberto: <t:${criado}:R>`,
                        `• Autor: ${yyy24 ? `${yyy24}` : "\`Não encontrado\`"}`
                    ].join('\n'),
                    inline: false
                };
                const infoStaff = {
                    name: isSetTicket ? `Informações staff:` : `Informações do ticket:`,
                    value: [
                        `• Staff que Finalizou: ${interaction.member} | \`${interaction.user.id}\``,
                        `• Categoria: \`${nomeFuncao}\``,
                        `• Horário Finalizado: <t:${agora}:F>`
                    ].join('\n'),
                    inline: false
                };
                const infoTicket = {
                    name: `Informações do ticket:`,
                    value: [
                        `• Canal: ${canalFmt}`,
                        `• Aberto: <t:${criado}:R>`,
                        `• Autor: ${yyy24 ? `${yyy24}` : "\`Não encontrado\`"}`
                    ].join('\n'),
                    inline: false
                };
                const consider = {
                    name: `Considerações Finais:`,
                    value: `• ${consideracoes}`,
                    inline: false
                };
                const infoBlock = [
                    isSetTicket ? "## <:pasta26:1514438985655652362>Informações da Setagem" : "## <:pasta26:1514438985655652362>Informações do Ticket",
                    "",
                    `• 🎫 Canal: ${canalFmt}`,
                    `• <:addMembro:1514439029041397860> Autor: ${yyy24 ? `${yyy24}` : "\`Não encontrado\`"}`,
                    `• <:horadeatendimento:1514439474271223938> Aberto há: <t:${criado}:R>`
                ].join('\n');
                const detailsBlock = [
                    "## <:fechar:1514439102563487894>Detalhes do Encerramento",
                    "",
                    `• <:staffteam:1514439364468543619> Staff Responsável: ${interaction.member} | ${interaction.user.id}`,
                    `• <:ticketbot:1514439365886087198> Categoria: ${isSetTicket ? "Setagem" : nomeFuncao}`,
                    `• <:horadeatendimento:1514439474271223938>Finalizado em: <t:${agora}:F>`
                ].join('\n');
                const obsBlock = obsInterna
                    ? ["## <:renomearTicket:1391510356597149716> Observações", "", obsInterna].join('\n')
                    : null;
                const considerBlock = [
                    "## <a:fixa_ai:1514439369505640560> Considerações Finais",
                    "",
                    `• ${consideracoes}`
                ].join('\n');
                const siteUrl = getTranscriptSiteUrl();
                const transcriptUrl = `${String(siteUrl || "").trim().replace(/\/+$/, "")}/transcript`;
                const siteBlock = tokenInfo?.token
                    ? [
                        "## 🔐 Senha do Site",
                        `# ||\`${tokenInfo.token}\`||`
                    ].join("\n")
                    : null;
                const isElite = tickets.get(`${idCanalTicket}.elite`) === true;
                const logsRaw = isElite ? general.get("ticket_elite.definicoes.logsstaff") : general.get("ticket.definicoes.logsstaff");
                const logsId = typeof logsRaw === "string" ? (logsRaw.match(/\d{17,20}/)?.[0] || null) : logsRaw;
                let canallogs24 = logsId ? client.channels.cache.get(logsId) : null;
                if (!canallogs24 && logsId) {
                    canallogs24 = await client.channels.fetch(logsId).catch(() => null);
                }
                if (canallogs24?.isTextBased?.() || canallogs24?.type) {
                    try {
                        const thumb =
                            (isElite ? general.get("ticket_elite.aparencia.miniatura") : general.get("ticket.aparencia.miniatura")) ||
                            interaction.guild.iconURL() ||
                            "";
                        const componentsV2 = buildTicketLogV2Components({
                            title: isSetTicket ? "<a:megafone:1514438943733452850>SETAGEM FINALIZADA COM SUCESSO!" : "<a:megafone:1514438943733452850>TICKET FINALIZADO COM SUCESSO!",
                            accentColor: parseAccentColorInt(general.get("bot.cor")) ?? 0,
                            thumbnailUrl: thumb,
                            blocks: [infoBlock, detailsBlock, ...(obsBlock ? [obsBlock] : []), considerBlock, ...(siteBlock ? [siteBlock] : [])],
                            transcriptCustomId: `downloadTranscript-${idCanalTicket}`,
                            transcriptUrl
                        });
                        const resLog = await client.rest.post(Routes.channelMessages(canallogs24.id), {
                            body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components: componentsV2 }
                        }).catch(() => null);
                    } catch (e) {
                        await reportSwallowedError(client, interaction, "abrirticket:finalizarModal:enviar_logs", e);
                        try {
                            const fallback = [
                                isSetTicket ? "<a:megafone:1514438943733452850>SETAGEM FINALIZADA COM SUCESSO!" : "<a:megafone:1514438943733452850>TICKET FINALIZADO COM SUCESSO!",
                                `Canal: ${canalFmt}`,
                                `Autor: ${yyy24 ? `${yyy24}` : "Não encontrado"}`,
                                `Staff: ${interaction.user.id}`,
                                `Categoria: ${isSetTicket ? "Setagem" : nomeFuncao}`,
                                `Finalizado em: <t:${agora}:F>`
                            ].join("\n");
                            await client.rest.post(Routes.channelMessages(canallogs24.id), { body: { content: fallback } }).catch(() => null);
                        } catch {}
                    }
                }
                try {
                    try { tickets.delete(`${idCanalTicket}.obs_interna`); } catch {}
                    if (!isSetTicket && yyy24?.user) {
                        const siteUrl = getTranscriptSiteUrl();
                        const transcriptUrl = `${String(siteUrl || "").trim().replace(/\/+$/, "")}/transcript`;
                        const cardUser = v2Card({
                            title: "Ticket Finalizado! 📌",
                            accentColor: general.get("bot.cor") || "#00FFFF",
                            thumbnailUrl: null,
                            defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                            bodyDivider: false,
                            fields: [
                                { name: "Seu Ticket", value: `\`[ ${channel.name} ]\`` },
                                { name: "Categoria", value: `\`${nomeFuncao}\`` },
                                { name: "Aberto em", value: `<t:${criado}:F>` },
                                { name: "Finalizado em", value: `<t:${agora}:F>` },
                                { name: "Staff que Finalizou", value: `${interaction.member}` },
                                { name: "Considerações Finais", value: `⬢ ${consideracoes}` },
                                ...(tokenInfo?.token ? [{ name: "Senha do Site", value: `# ||**\`${tokenInfo.token}\`**||` }] : [])
                            ]
                        });
                        try {
                            const transcriptButtonRow = {
                                type: 1,
                                components: [
                                    {
                                        type: 2,
                                        style: 5,
                                        label: "Visualizar Transcript",
                                        url: transcriptUrl,
                                        emoji: { id: "1303147982375485521" }
                                    }
                                ]
                            };
                            cardUser?.[0]?.components?.push({ type: 14, divider: true, spacing: 1 }, transcriptButtonRow);
                        } catch {}
                        await sendDMV2(client, yyy24.user, {
                            components: [...cardUser]
                        }).catch(() => null);
                    }
                } catch (e) {
                    await reportSwallowedError(client, interaction, "abrirticket:finalizarModal:enviar_dm_transcript", e);
                }

                if (acked) await safeEditReply(interaction, { content: '<:certob:1492079602338762853> Ticket finalizado.' });
            } catch (e) {
                await reportSwallowedError(client, interaction, "abrirticket:finalizarModal:main", e);
                try {
                    await safeEditReply(interaction, { content: '`⚠️ Ticket finalizado, porém houve um erro ao gerar/enviar a transcript/log.`' });
                } catch (e2) {
                    await reportSwallowedError(client, interaction, "abrirticket:finalizarModal:editReply_erro_log", e2);
                }
            }

            try {
                const isSetTicket2 = tickets.get(`${idCanalTicket}.isset`) === true;
                if (isSetTicket2) {
                    await incrementSetPainelCloseCount(client, interaction.guild.id, interaction.user.id);
                }
                tickets.delete(`${idCanalTicket}`);
                if (channel && !channel.deleted) {
                    await channel.delete().catch(() => null);
                }
            } catch (e) {
                if (!String(e.message).includes("Unknown Channel")) {
                    await reportSwallowedError(client, interaction, "abrirticket:finalizarModal:delete_channel", e);
                }
            }

        return;
        }

        // Código para download do transcript
if (interaction.isButton() && interaction.customId.startsWith("downloadTranscript-")) {
    const idCanalTicket = interaction.customId.split("downloadTranscript-")[1];
    const rolesTicket = general.get("ticket.definicoes.cargostaff");
    const rolesElite = general.get("ticket_elite.definicoes.cargostaff");
    const rolesSet = general.get("setpainel.definicoes.cargostaff");
    const allRoles = [
        ...(Array.isArray(rolesTicket) ? rolesTicket : (rolesTicket ? [rolesTicket] : [])),
        ...(Array.isArray(rolesElite) ? rolesElite : (rolesElite ? [rolesElite] : [])),
        ...(Array.isArray(rolesSet) ? rolesSet : (rolesSet ? [rolesSet] : []))
    ].filter(Boolean);
    const isBotOwner = isOwner(interaction.user.id);
    const hasStaffRole = allRoles.length
        ? allRoles.some(rid => interaction.member?.roles?.cache?.has?.(rid))
        : false;
    if (!isBotOwner && !hasStaffRole) {
        return interaction.reply({ content: "`❌` Somente a equipe pode ver o transcript.", flags: 64 });
    }
    const p1 = path.join(process.cwd(), "transcripts", `downloadTranscript-${idCanalTicket}.html`);
    const p2 = path.join(process.cwd(), "transcriptss", `downloadTranscript-${idCanalTicket}.html`);
    const finalPath = fs.existsSync(p1) ? p1 : (fs.existsSync(p2) ? p2 : null);
    try {
        if (finalPath) {
            await interaction.reply({
                content: `Faça o download do transcript abaixo.`,
                embeds: [],
                files: [{ attachment: finalPath, name: `transcript-${idCanalTicket}.html` }],
                flags: 64
            });
        }
        else {
            await interaction.reply({ content: '`❌ O transcript não foi encontrado.`', flags: 64 });
        }
    } catch {
        await interaction.reply({ content: '`❌ Erro ao enviar o transcript.`', flags: 64 });
    }
}

if (interaction.isButton() && interaction.customId.startsWith("downloadTranscriptUser-")) {
    const parts = interaction.customId.split("downloadTranscriptUser-")[1].split("-");
    const idCanalTicket = parts[0];
    const ownerId = parts[1];
    if (!idCanalTicket || !ownerId || interaction.user.id !== ownerId) {
        return interaction.reply({ content: "`❌` Você não tem permissão para ver este transcript.", flags: 64 }).catch(() => null);
    }
    const p1 = path.join(process.cwd(), "transcripts", `downloadTranscript-${idCanalTicket}.html`);
    const p2 = path.join(process.cwd(), "transcriptss", `downloadTranscript-${idCanalTicket}.html`);
    const finalPath = fs.existsSync(p1) ? p1 : (fs.existsSync(p2) ? p2 : null);
    if (!finalPath) {
        return interaction.reply({ content: "`❌` O transcript não foi encontrado.", flags: 64 }).catch(() => null);
    }
    try {
        await interaction.reply({
            content: "Aqui está a transcript do seu ticket:",
            files: [{ attachment: finalPath, name: `transcript-${idCanalTicket}.html` }]
        });
    } catch {
        await interaction.reply({ content: "`❌` Erro ao enviar o transcript.", flags: 64 }).catch(() => null);
    }
}

        if (interaction.isButton() && customId === "painelstaff") {
            const idCanalTicket = interaction.channel.id;
            const donoTicket = tickets.get(`${idCanalTicket}.dono`);
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            const isEliteTicket = tickets.get(`${interaction.channel.id}.elite`) === true;
            const idCargoStaff = isSetTicket
                ? general.get("setpainel.definicoes.cargostaff")
                : (isEliteTicket ? general.get("ticket_elite.definicoes.cargostaff") : general.get("ticket.definicoes.cargostaff"));

            const hasStaffRole = Array.isArray(idCargoStaff)
                ? idCargoStaff.some(id => interaction.member.roles.cache.has(id))
                : interaction.member.roles.cache.has(idCargoStaff);
            if (isOwner(interaction.user.id) || hasStaffRole) {

                const functions = general.get("ticket.functions");

                const options = [];
                if (!isSetTicket) {
                    options.push(
                        {
                            label: 'Criar Call',
                            value: 'criar_call',
                            emoji: '1302021790599479356'
                        },
                        {
                            label: 'Gerenciar Call',
                            value: 'gerenciarcall',
                            emoji: '1302020493779402872'
                        }
                    );
                }

                if (functions.poker) {
                    options.push({
                        label: 'Notificar Membro',
                        value: 'painelstaffpoker',
                        emoji: '1302020863339663370'
                    });
                }

                if (functions.renomear) {
                    options.push({
                        label: 'Renomear Ticket',
                        value: 'renomear_342345ticket432',
                        emoji: '1246953149009367173'
                    });
                }

                if (functions.adicionar_usuario) {
                    options.push({
                        label: 'Adicionar Usuário',
                        value: 'adicionar_usuario',
                        emoji: '1246953350067388487'
                    });
                }


                if (functions.remover_usuario) {
                    options.push({
                        label: 'Remover Usuário',
                        value: 'remover_usuario',
                        emoji: '1218967523349889057'
                    });
                }



                const row = new ActionRowBuilder().addComponents(
                    new StringSelectMenuBuilder()
                        .setCustomId('painelstaff2024')
                        .setPlaceholder('Opções Disponíveis')
                        .addOptions(options)
                );

                await interaction.reply({ embeds: [], components: [row], flags: 64 });
            } else {
                return interaction.reply({
                    content: "`❌ | Somente membros da equipe (staff) podem acessar esse painel.`",
                    flags: 64
                });
            }
        }

        if (interaction.isStringSelectMenu() && interaction.values[0] === "criar_call") {
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            if (isSetTicket) {
                return interaction.reply({ content: "`❌ | Opção indisponível no Set Painel.`", flags: 64 });
            }
            const selectMenu = new ChannelSelectMenuBuilder()
                .setCustomId('selecionarcategoriacriarcall2024')
                .setPlaceholder('Selecione uma categoria')
                .setChannelTypes([4])

            const row = new ActionRowBuilder()
                .addComponents(selectMenu);

            await interaction.reply({
                content: '\`🎫 Selecione a categoria que a call será criada\`',
                components: [row],
                flags: 64
            });
        }

        if (interaction.isStringSelectMenu() && interaction.values[0] === "gerenciarcall") {
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            if (isSetTicket) {
                return interaction.reply({ content: "`❌ | Opção indisponível no Set Painel.`", flags: 64 });
            }
            const donoTicket = tickets.get(`${interaction.channel.id}.dono`);
            const yyy = interaction.guild.members.cache.get(donoTicket);

            const existecall = interaction.guild.channels.cache.find(channel =>
                channel.name === `📞・${yyy.user.username}・${interaction.channel.id}`
            );

            if (existecall) {
                const card = v2Card({
                    title: `${interaction.user.username} - Gerenciamento da Call`,
                    description: `-# \`📌\` Gerenciando a \`${existecall.name}\`.`,
                    accentColor: general.get("bot.cor") || "#00FFFF",
                    thumbnailUrl: interaction.user.displayAvatarURL({ dynamic: true })
                });
                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId(`${existecall.id}_addusuario`)
                        .setLabel("Adicionar Usuario")
                        .setStyle(3)
                        .setEmoji("1246953350067388487"),
                    new ButtonBuilder()
                        .setCustomId(`${existecall.id}_remusuario`)
                        .setLabel("Retirar Usuario")
                        .setStyle(4)
                        .setEmoji("1246953338541441036"),
                    new ButtonBuilder()
                        .setCustomId(`${existecall.id}_apagar`)
                        .setLabel(`Deletação`)
                        .setStyle(2)
                        .setEmoji("1302020774709952572")
                )

                await respondInteractionV2(interaction, { components: [...card, row.toJSON()], mode: "update" });
                return;
            } else {
                return interaction.reply({ content: '`❌ Crie uma call para começar a gerenciar ela...`', flags: 64 });
            }
        }

        if (interaction.isButton() && interaction.customId === "poker_notify") {
            const channel = interaction.channel;
            const ticketOwnerId = tickets.get(`${channel.id}.dono`);
            const ticketOwner = interaction.guild.members.cache.get(ticketOwnerId);
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            const isEliteTicket = tickets.get(`${interaction.channel.id}.elite`) === true;
            const idCargoStaff = isSetTicket
                ? general.get("setpainel.definicoes.cargostaff")
                : (isEliteTicket ? general.get("ticket_elite.definicoes.cargostaff") : general.get("ticket.definicoes.cargostaff"));
            const hasStaffRole = Array.isArray(idCargoStaff)
                ? idCargoStaff.some(id => interaction.member.roles.cache.has(id))
                : interaction.member.roles.cache.has(idCargoStaff);
            if (!(isOwner(interaction.user.id) || hasStaffRole)) {
                return interaction.reply({ content: "`❌ | Somente membros da equipe (staff).`", flags: 64 });
            }
            await interaction.reply({ content: "🔔 Acionando membro... aguarde", flags: 64 });
            const pub = v2Card({
                title: "🔔 MEMBRO CHAMADO",
                description: `Atenção solicitada por ${interaction.member}.`,
                accentColor: general.get("bot.cor") || "#00FFFF",
                thumbnailUrl: null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
            });
            await postV2(client, channel.id, pub).catch(() => null);
            const dm = v2Card({
                title: "🔔 Você foi acionado em um ticket",
                description: `Olá, ${ticketOwner}\n\nInformamos que você foi mencionado em um ticket aberto e há um usuário aguardando seu retorno.\n\nPedimos, por gentileza, que verifique o atendimento assim que possível.`,
                accentColor: general.get("bot.cor") || "#00FFFF",
                thumbnailUrl: null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
            });
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setURL(`https://discord.com/channels/${interaction.guild.id}/${channel.id}`)
                    .setLabel("Ir ao Ticket")
                    .setEmoji("1246953471111069786")
                    .setStyle(5)
            );
            if (!isSetTicket) {
                sendDMV2(client, ticketOwner.user, { components: [...dm, row.toJSON()] })
                .catch(error => {
                    if (error.code === 50007) {
                        interaction.followUp({ content: "⚠️ O usuário desativou mensagens privadas.", flags: 64 });
                    }
                });
            }
        }

        if (interaction.isButton() && interaction.customId === "adicionar_usuario_btn") {
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            const isEliteTicket = tickets.get(`${interaction.channel.id}.elite`) === true;
            const idCargoStaff = isSetTicket
                ? general.get("setpainel.definicoes.cargostaff")
                : (isEliteTicket ? general.get("ticket_elite.definicoes.cargostaff") : general.get("ticket.definicoes.cargostaff"));
            const hasStaffRole = Array.isArray(idCargoStaff)
                ? idCargoStaff.some(id => interaction.member.roles.cache.has(id))
                : interaction.member.roles.cache.has(idCargoStaff);
            if (!(isOwner(interaction.user.id) || hasStaffRole)) {
                return interaction.reply({ content: "`❌ | Somente membros da equipe (staff).`", flags: 64 });
            }
            const userselectmenu2024 = new UserSelectMenuBuilder()
                .setCustomId('userSelectMenu2443434')
                .setPlaceholder('Selecione até 8 usuários')
                .setMinValues(1)
                .setMaxValues(8)
                .setDisabled(false);
            const row24 = new ActionRowBuilder().addComponents(userselectmenu2024);
            await interaction.reply({
                content: "`👥 Selecione até 8 usuários para serem adicionados no ticket:`",
                components: [row24],
                flags: 64
            });
        }

        if (interaction.isButton() && interaction.customId === "remover_usuario_btn") {
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            const isEliteTicket = tickets.get(`${interaction.channel.id}.elite`) === true;
            const idCargoStaff = isSetTicket
                ? general.get("setpainel.definicoes.cargostaff")
                : (isEliteTicket ? general.get("ticket_elite.definicoes.cargostaff") : general.get("ticket.definicoes.cargostaff"));
            const hasStaffRole = Array.isArray(idCargoStaff)
                ? idCargoStaff.some(id => interaction.member.roles.cache.has(id))
                : interaction.member.roles.cache.has(idCargoStaff);
            if (!(isOwner(interaction.user.id) || hasStaffRole)) {
                return interaction.reply({ content: "`❌ | Somente membros da equipe (staff).`", flags: 64 });
            }
            const modal = new ModalBuilder()
                .setCustomId('removerUsuarioModal')
                .setTitle('Remover Usuário do Ticket');
            const userIdInput = new TextInputBuilder()
                .setCustomId('userIdInput')
                .setLabel('Insira o ID do usuário a ser removido')
                .setStyle(TextInputStyle.Short)
                .setPlaceholder('ID do usuário')
                .setRequired(true);
            const actionRow = new ActionRowBuilder().addComponents(userIdInput);
            modal.addComponents(actionRow);
            await interaction.showModal(modal);
        }

        if (interaction.isButton() && interaction.customId === "renomear_ticket_btn") {
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            const isEliteTicket = tickets.get(`${interaction.channel.id}.elite`) === true;
            const idCargoStaff = isSetTicket
                ? general.get("setpainel.definicoes.cargostaff")
                : (isEliteTicket ? general.get("ticket_elite.definicoes.cargostaff") : general.get("ticket.definicoes.cargostaff"));
            const hasStaffRole = Array.isArray(idCargoStaff)
                ? idCargoStaff.some(id => interaction.member.roles.cache.has(id))
                : interaction.member.roles.cache.has(idCargoStaff);
            if (!(isOwner(interaction.user.id) || hasStaffRole)) {
                return interaction.reply({ content: "`❌ | Somente membros da equipe (staff).`", flags: 64 });
            }
            const modal = new ModalBuilder()
                .setCustomId('renomearTicketModal')
                .setTitle('Renomear Ticket');
            const ticketNameInput = new TextInputBuilder()
                .setCustomId('ticketNameInput')
                .setLabel('Novo nome do ticket')
                .setStyle(TextInputStyle.Short)
                .setPlaceholder('Digite o novo nome')
                .setRequired(true);
            const actionRow = new ActionRowBuilder().addComponents(ticketNameInput);
            modal.addComponents(actionRow);
            await interaction.showModal(modal);
        }

        if (interaction.isButton() && interaction.customId === "criar_call_btn") {
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            if (isSetTicket) {
                return interaction.reply({ content: "`❌ | Opção indisponível no Set Painel.`", flags: 64 });
            }
            const isEliteTicket = tickets.get(`${interaction.channel.id}.elite`) === true;
            const idCargoStaff = isSetTicket
                ? general.get("setpainel.definicoes.cargostaff")
                : (isEliteTicket ? general.get("ticket_elite.definicoes.cargostaff") : general.get("ticket.definicoes.cargostaff"));
            const hasStaffRole = Array.isArray(idCargoStaff)
                ? idCargoStaff.some(id => interaction.member.roles.cache.has(id))
                : interaction.member.roles.cache.has(idCargoStaff);
            if (!(isOwner(interaction.user.id) || hasStaffRole)) {
                return interaction.reply({ content: "`❌ | Somente membros da equipe (staff).`", flags: 64 });
            }
            const selectMenu = new ChannelSelectMenuBuilder()
                .setCustomId('selecionarcategoriacriarcall2024')
                .setPlaceholder('Selecione uma categoria')
                .setChannelTypes([4]);
            const row = new ActionRowBuilder().addComponents(selectMenu);
            await interaction.reply({
                content: '`🎫 Selecione a categoria que a call será criada`',
                components: [row],
                flags: 64
            });
        }

        if (interaction.isButton() && interaction.customId === "mover_ticket") {
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            const isEliteTicket = tickets.get(`${interaction.channel.id}.elite`) === true;
            const idCargoStaff = isSetTicket
                ? general.get("setpainel.definicoes.cargostaff")
                : (isEliteTicket ? general.get("ticket_elite.definicoes.cargostaff") : general.get("ticket.definicoes.cargostaff"));
            const hasStaffRole = Array.isArray(idCargoStaff)
                ? idCargoStaff.some(id => interaction.member.roles.cache.has(id))
                : interaction.member.roles.cache.has(idCargoStaff);
            if (!(isOwner(interaction.user.id) || hasStaffRole)) {
                return interaction.reply({ content: "`❌ | Somente membros da equipe (staff).`", flags: 64 });
            }
            const select = new ChannelSelectMenuBuilder()
                .setCustomId('mover_ticket_select')
                .setPlaceholder('Selecione a nova categoria')
                .setChannelTypes([4])
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            await interaction.reply({ content: '`📌 Selecione a nova categoria para este ticket`', components: [row], flags: 64 });
        }

        if (interaction.isStringSelectMenu() && interaction.customId === "mover_ticket_select") {
            const novaCategoria = interaction.values[0];
            await interaction.channel.setParent(novaCategoria).catch(() => {});
            await interaction.update({ content: '<:certob:1492079602338762853> Ticket movido com êxito.', components: [] });
        }

        if (interaction.isButton() && interaction.customId === "saudar_atendimento") {
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            const isEliteTicket = tickets.get(`${interaction.channel.id}.elite`) === true;
            const idCargoStaff = isSetTicket
                ? general.get("setpainel.definicoes.cargostaff")
                : (isEliteTicket ? general.get("ticket_elite.definicoes.cargostaff") : general.get("ticket.definicoes.cargostaff"));
            const hasStaffRole = Array.isArray(idCargoStaff)
                ? idCargoStaff.some(id => interaction.member.roles.cache.has(id))
                : interaction.member.roles.cache.has(idCargoStaff);
            if (!(isOwner(interaction.user.id) || hasStaffRole)) {
                return interaction.reply({ content: "`❌ | Somente membros da equipe (staff).`", flags: 64 });
            }
            const donoTicket = tickets.get(`${interaction.channel.id}.dono`);
            const yyy = interaction.guild.members.cache.get(donoTicket);
            const card = v2Card({
                title: null,
                description: `👋 Olá! Seja bem-vindo ao atendimento.\n\n${yyy ? `${yyy}` : "Membro"}, pode detalhar o motivo do contato?`,
                accentColor: general.get("bot.cor") || "#00FFFF",
                thumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
            });
            await respondInteractionV2(interaction, { components: card, ephemeral: false, mode: "reply" });
        }

        if (interaction.isButton() && interaction.customId === "howtoopendm") {
            const texto = "Abra Configurações → Privacidade e Segurança → Mensagens diretas do servidor → Ative. Depois envie uma mensagem no ticket para atualizar.";
            await interaction.reply({ content: texto, flags: 64 });
        }

        if (interaction.isButton() && interaction.customId === "obs_interna_btn") {
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            const isEliteTicket = tickets.get(`${interaction.channel.id}.elite`) === true;
            const idCargoStaff = isSetTicket
                ? general.get("setpainel.definicoes.cargostaff")
                : (isEliteTicket ? general.get("ticket_elite.definicoes.cargostaff") : general.get("ticket.definicoes.cargostaff"));
            const hasStaffRole = Array.isArray(idCargoStaff)
                ? idCargoStaff.some(id => interaction.member.roles.cache.has(id))
                : interaction.member.roles.cache.has(idCargoStaff);
            if (!(isOwner(interaction.user.id) || hasStaffRole)) {
                return interaction.reply({ content: "`❌ | Somente membros da equipe (staff).`", flags: 64 });
            }
            const modal = new ModalBuilder()
                .setCustomId('obsInternaModal')
                .setTitle('Adicionar Observação Interna');
            const input = new TextInputBuilder()
                .setCustomId('obsTexto')
                .setLabel('Descreva a observação')
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(true)
                .setMaxLength(1000);
            const row = new ActionRowBuilder().addComponents(input);
            modal.addComponents(row);
            await interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === "obsInternaModal") {
            const texto = interaction.fields.getTextInputValue('obsTexto');
            const idCanal = interaction.channel.id;
            tickets.set(`${idCanal}.obs_interna`, { texto: String(texto || "").trim(), por: interaction.user.id, em: Date.now() });
            await interaction.reply({ content: "<:certob:1492079602338762853> Observação interna salva. Ela vai aparecer no log de encerramento (acima de Considerações Finais).", flags: 64 });
        }
        if (interaction.isStringSelectMenu() && interaction.values[0] === "remover_usuario") {
            const modal = new ModalBuilder()
                .setCustomId('removerUsuarioModal')
                .setTitle('Remover Usuário do Ticket');

            const userIdInput = new TextInputBuilder()
                .setCustomId('userIdInput')
                .setLabel('Insira o ID do usuário a ser removido')
                .setStyle(TextInputStyle.Short)
                .setPlaceholder('ID do usuário')
                .setRequired(true);

            const actionRow = new ActionRowBuilder().addComponents(userIdInput);
            modal.addComponents(actionRow);

            await interaction.showModal(modal);
        }

        if (interaction.isStringSelectMenu() && interaction.values[0] === "adicionar_usuario") {
            const userselectmenu2024 = new UserSelectMenuBuilder()
                .setCustomId('userSelectMenu2443434')
                .setPlaceholder('Selecione até 8 usuários')
                .setMinValues(1)
                .setMaxValues(8)
                .setDisabled(false);

            const row24 = new ActionRowBuilder().addComponents(userselectmenu2024);

            await interaction.reply({
                content: "`👥 Selecione até 8 usuários para serem adicionados no ticket:`",
                components: [row24],
                flags: 64
            });
        }

        if (interaction.isStringSelectMenu() && interaction.values[0] === "renomear_342345ticket432") {
            const modal = new ModalBuilder()
                .setCustomId('renomearTicketModal')
                .setTitle('Renomear Ticket');

            const ticketNameInput = new TextInputBuilder()
                .setCustomId('ticketNameInput')
                .setLabel('Novo nome do ticket')
                .setStyle(TextInputStyle.Short)
                .setPlaceholder('Digite o novo nome')
                .setRequired(true);

            const actionRow = new ActionRowBuilder().addComponents(ticketNameInput);

            modal.addComponents(actionRow);

            await interaction.showModal(modal);
        }


        if (interaction.isStringSelectMenu() && interaction.values[0] === "painelstaffpoker") {
            const channel = interaction.channel;
            const ticketOwnerId = tickets.get(`${channel.id}.dono`);
            const ticketOwner = interaction.guild.members.cache.get(ticketOwnerId);

            await interaction.reply({ content: "🔔 Acionando membro... aguarde", flags: 64 });

            const pub = v2Card({
                title: "🔔 Membro Chamado",
                description: `Atenção solicitada por ${interaction.member}.`,
                accentColor: general.get("bot.cor") || "#5865F2",
                thumbnailUrl: null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
            });
            await postV2(client, channel.id, pub).catch(() => null);

            const dm = v2Card({
                title: "🔔 Você foi acionado em um ticket",
                description: `Olá, ${ticketOwner}\n\nInformamos que você foi mencionado em um ticket aberto e há um usuário aguardando seu retorno.\n\nPedimos, por gentileza, que verifique o atendimento assim que possível.`,
                accentColor: general.get("bot.cor") || "#00FFFF",
                thumbnailUrl: null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
            });
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setURL(`https://discord.com/channels/${interaction.guild.id}/${channel.id}`)
                    .setLabel("Ir ao Ticket")
                    .setEmoji("1246953471111069786")
                    .setStyle(5)
            );

            const isSetTicket2 = tickets.get(`${channel.id}.isset`) === true;
            if (!isSetTicket2) {
                sendDMV2(client, ticketOwner.user, { components: [...dm, row.toJSON()] }).catch(() => {
                    interaction.followUp({ content: "⚠️ O usuário desativou mensagens privadas.", flags: 64 });
                });
            }
        }

        

        if (interaction.isButton() && customId === "assumirticket") {
            const channelIdSafe = interaction.channelId || interaction.channel?.id || null;
            if (!interaction.guild || !channelIdSafe) return;
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            const isEliteTicket = tickets.get(`${interaction.channel.id}.elite`) === true;
            const idCargoStaff = isSetTicket
                ? general.get("setpainel.definicoes.cargostaff")
                : (isEliteTicket ? general.get("ticket_elite.definicoes.cargostaff") : general.get("ticket.definicoes.cargostaff"));
            const hasStaffRoleAssumir = Array.isArray(idCargoStaff)
                ? idCargoStaff.some(id => interaction.member.roles.cache.has(id))
                : interaction.member.roles.cache.has(idCargoStaff);
            if (!(isOwner(interaction.user.id) || hasStaffRoleAssumir)) {
                return interaction.reply({ content: "\`❌ Somente membros da equipe (staff) podem assumir esse ticket.\`", flags: 64 });
            }
            const display = interaction.member?.displayName || interaction.user.username;
            tickets.set(`${interaction.channel.id}.assumido`, display);
            tickets.set(`${interaction.channel.id}.assumidostatus`, true);
            try { if (!interaction.deferred && !interaction.replied) await interaction.deferUpdate(); } catch {}
            const messageIdSafe = interaction.message?.id || null;
            const ok = messageIdSafe
                ? await replaceAssumirButtonInV2Message(interaction.client, channelIdSafe, messageIdSafe, display)
                : false;
            try {
                await interaction.followUp({ content: `<:certob:1492079602338762853> Atendimento assumido por ${display}.`, flags: 64 });
            } catch {}
            if (!ok) { /* message patch falhou, mas interação já foi reconhecida */ }

            const seq = tickets.get(`${interaction.channel.id}.seq`) || 1;
            const emoji = tickets.get(`${interaction.channel.id}.emoji`) || "🎫";
            const slug = (display || 'staff')
                .toLowerCase()
                .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '');
            const numeroStr = String(seq).padStart(3, '0');
            const novoNome = `${emoji}・${slug}-${numeroStr}`;
            try {
                await interaction.channel.setName(novoNome);
            } catch (e) { /* ignore rename errors */ }

            const donoTicketId = tickets.get(`${channelIdSafe}.dono`) || null;
            const donoTicketMember = donoTicketId
                ? (interaction.guild.members.cache.get(donoTicketId) || await interaction.guild.members.fetch(donoTicketId).catch(() => null))
                : null;
            const card = v2Card({
                title: `Atendimento Assumido`,
                description:
                    `Olá, ${donoTicketMember ? `${donoTicketMember}` : "Membro"}! Seja muito bem-vindo(a). 👋\n\n` +
                    `É um prazer ter você conosco! Informamos que seu atendimento já foi assumido por ${interaction.member}, ` +
                    `que dará todo o suporte necessário com a máxima atenção e profissionalismo.\n\n` +
                    `Fique à vontade para detalhar sua solicitação e aguarde neste canal para continuidade do atendimento.\n` +
                    `Estamos à disposição!`,
                accentColor: general.get("bot.cor") || "#00FFFF",
                thumbnailUrl: null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
            });
            await postV2(client, channelIdSafe, card).catch(() => null);
            return;
        }

        // Garantir que a lógica de abrir ticket só roda para botões/selects
        if (!interaction.isButton() && !interaction.isStringSelectMenu()) {
            return;
        }
        const isEliteClick = interaction.isStringSelectMenu()
            ? values[0].startsWith("elite_ticket_")
            : customId.startsWith("elite_ticket_");
        if (interaction.isButton() && !(customId.startsWith("ticket_") || customId.startsWith("elite_ticket_"))) return;
        if (interaction.isStringSelectMenu() && !(values[0].startsWith("ticket_") || values[0].startsWith("elite_ticket_"))) return;

        const nomeFuncao = interaction.isStringSelectMenu()
            ? values[0].replace(isEliteClick ? "elite_ticket_" : "ticket_", "")
            : customId.replace(isEliteClick ? "elite_ticket_" : "ticket_", "");

        const usuario = interaction.user;
        const idUsuario = usuario.id;
        const nomeTicket = `🎫・${usuario.username}・${nomeFuncao}`;
        const configuracaoTicket = general.get("ticket");

        if (!configuracaoTicket?.status) {
            return interaction.reply({
                content: "❌ O sistema de ticket está desativado no momento.",
                flags: 64
            });
        }

        const normalTicketExistente = interaction.guild.channels.cache.find(
            (c) => tickets.get(`${c.id}.dono`) === idUsuario && tickets.get(`${c.id}.elite`) !== true && tickets.get(`${c.id}.isset`) !== true
        ) || interaction.guild.channels.cache.find(
            (c) => c.name.startsWith(`🎫・${usuario.username}`)
        );
        const eliteTicketExistente = interaction.guild.channels.cache.find(
            (c) => tickets.get(`${c.id}.dono`) === idUsuario && tickets.get(`${c.id}.elite`) === true
        );

        if (isEliteClick ? eliteTicketExistente : normalTicketExistente) {
            const botao = new ButtonBuilder()
                .setLabel("Ir para o Ticket")
                .setStyle(5)
                .setURL(`https://discord.com/channels/${interaction.guild.id}/${(isEliteClick ? eliteTicketExistente.id : normalTicketExistente.id)}`);

            const linhaAcoes = new ActionRowBuilder().addComponents(botao);

            return interaction.reply({
                content: `👋 | Olá ${interaction.user.username}, você já possui um ticket aberto.`,
                components: [linhaAcoes],
                flags: 64
            });
        }

        const funcoesCfg = isEliteClick ? (general.get("ticket_elite.funcoes") || []) : (general.get("ticket.funcoes") || []);
        const infoFunc = funcoesCfg.find(f => (f.nome || "").toLowerCase() === (nomeFuncao || "").toLowerCase());
        const categoriaTicket = infoFunc?.categoriaId || (isEliteClick ? general.get("ticket_elite.definicoes.categoriaticket") : general.get("ticket.definicoes.categoriaticket"));
        const isSetClick = interaction.isButton() && customId === "ticket_set";
        const cargoStaff = isSetClick
            ? (general.get("setpainel.definicoes.cargostaff") || general.get("ticket.definicoes.cargostaff"))
            : ((isEliteClick ? general.get("ticket_elite.definicoes.cargostaff") : general.get("ticket.definicoes.cargostaff")) || general.get("ticket.definicoes.cargostaff"));
        let statusAberturaTopico = (isEliteClick ? (general.get("ticket_elite.statusabertura") || false) : (general.get("ticket.statusabertura") || false));
        if (isSetClick) {
            statusAberturaTopico = true;
        }

        if (isSetClick) {
            const existenteId = general.get(`setpainel.userOpen.${idUsuario}`);
            const existenteCh = existenteId ? interaction.guild.channels.cache.get(existenteId) : null;
            if (existenteCh) {
                const botao = new ButtonBuilder()
                    .setLabel("Ir para Setagem")
                    .setStyle(5)
                    .setURL(`https://discord.com/channels/${interaction.guild.id}/${existenteCh.id}`);
                const linha = new ActionRowBuilder().addComponents(botao);
                return interaction.reply({
                    content: `\`⚠️\` Você já possui uma setagem em andamento.`,
                    components: [linha],
                    flags: 64
                });
            }
        }

        if ((!cargoStaff) || (!categoriaTicket && !statusAberturaTopico)) {
            return interaction.reply({
                content: "\`❌ A categoria ou cargo de staff não estão configurados corretamente.\`",
                flags: 64
            });
        }

        await criarTicket(interaction, client, usuario, nomeFuncao, categoriaTicket, cargoStaff, statusAberturaTopico, isEliteClick, isSetClick);
    }
};

async function criarTicket(interaction, client, usuario, nomeFuncao, categoriaTicket, cargoStaff, statusAberturaTopico, isEliteClick, isSetClick) {
    let canal;

    if (!interaction.deferred && !interaction.replied && typeof interaction.deferReply === "function") {
        await interaction.deferReply({ flags: 64 }).catch(() => null);
    }

    // Definir emoji e sequência por categoria para composição do nome do ticket
    const cfgBase = isEliteClick ? "ticket_elite" : "ticket";
    const funcoesCfg = isEliteClick ? (general.get("ticket_elite.funcoes") || []) : (general.get("ticket.funcoes") || []);
    const funcaoInfo = funcoesCfg.find(f => (f.nome || "").toLowerCase() === (nomeFuncao || "").toLowerCase());
    const emojiFunc = funcaoInfo?.emojiNome || funcaoInfo?.emoji || "🎫";
    const countersKey = isEliteClick ? "ticket_elite.counters" : "ticket.counters";
    const counters = general.get(countersKey) || {};
    const keyCategoria = String(nomeFuncao).toLowerCase();
    const proximo = (counters[keyCategoria] || 0) + 1;
    counters[keyCategoria] = proximo;
    general.set(countersKey, counters);
    const numeroStr = String(proximo).padStart(3, '0');
    const slugify = (txt) => String(txt || '')
        .toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    const nomeBase = slugify(nomeFuncao);
    const nomeCanal = `${emojiFunc}・${nomeBase}-${numeroStr}`;

    // --- VERIFICAÇÃO DE BLACKLIST ---
    const blGlobal = general.get("blacklist_global") || {};
    const blCfg = general.get("blacklist") || {};
    if (blCfg.status && blGlobal[usuario.id]) {
        const blData = blGlobal[usuario.id];
        
        // Log de tentativa de abertura
        const logTryId = general.get("blacklist.logs_try");
        if (logTryId) {
            const logChannel = client.channels.cache.get(logTryId) || await client.channels.fetch(logTryId).catch(() => null);
            if (logChannel) {
                const card = v2Card({
                    title: "BLACKLIST - TENTATIVA DE ABRIR TICKET",
                    description: `O usuário ${usuario} tentou abrir um ticket mas foi impedido por estar na Blacklist.`,
                    accentColor: "#FF0000",
                    fields: [
                        { name: "USUÁRIO", value: `<@${usuario.id}> - \`${usuario.id}\`` },
                        { name: "ID NO JOGO", value: `\`${blData.id_jogo}\`` }
                    ]
                });
                await postV2(client, logTryId, card).catch(() => null);
            }
        }

        return interaction.reply({
            content: `\`❌\` **VOCÊ ESTÁ NA BLACKLIST!**\n\nID no Jogo: \`${blData.id_jogo}\`\nMotivo/Provas: ${blData.provas}\n\nPara resolver sua situação, procure alguém da **Liderança**.`,
            flags: 64
        }).catch(() => null);
    }
    // --------------------------------

    if (isSetClick) {
        const canal24 = interaction.channel.id;
        const canalBase = await client.channels.cache.get(canal24);
        if (!canalBase) {
            return interaction.reply({
                content: "\`❌ Ocorreu um erro, contacte o dono.\`",
                flags: 64
            });
        }
        try {
            canal = await interaction.channel.threads.create({
                name: nomeCanal,
                type: ChannelType.PrivateThread,
                autoArchiveDuration: ThreadAutoArchiveDuration.OneDay,
                invitable: false,
                reason: `Set criado por ${usuario.username}`
            });
            try {
                await canal.members.add(usuario.id).catch(() => {});
                try {
                    await interaction.channel.permissionOverwrites.edit(client.user.id, { SendMessagesInThreads: true, ViewChannel: true }).catch(() => {});
                    await interaction.channel.permissionOverwrites.edit(usuario.id, { SendMessagesInThreads: true, ViewChannel: true }).catch(() => {});
                    if (Array.isArray(cargoStaff)) {
                        for (const rid of cargoStaff) {
                            await interaction.channel.permissionOverwrites.edit(rid, { SendMessagesInThreads: true }).catch(() => {});
                        }
                    } else if (cargoStaff) {
                        await interaction.channel.permissionOverwrites.edit(cargoStaff, { SendMessagesInThreads: true }).catch(() => {});
                    }
                } catch (e) {
                    await reportSwallowedError(client, interaction, "abrirticket:criarTicket:set:permissionOverwrites", e);
                }
                const mentionRoles = Array.isArray(cargoStaff)
                    ? cargoStaff.filter(id => interaction.guild.roles.cache.has(id)).map(id => `<@&${id}>`).join(' ')
                    : (cargoStaff ? `<@&${cargoStaff}>` : null);
                if (mentionRoles) {
                    // menção será enviada junto ao primeiro embed do ticket
                }
            } catch (e) {
                await reportSwallowedError(client, interaction, "abrirticket:criarTicket:set:thread_members_add", e);
            }
        } catch (e) {
            await interaction.followUp({
                content: "\`❌ Não foi possível criar um tópico para esta setagem.\`",
                flags: 64
            });
            return;
        }
    } else if (statusAberturaTopico) {
        const canal24 = interaction.channel.id;
        const canalBase = await client.channels.cache.get(canal24);

        if (!canalBase) {
            return interaction.reply({
                content: "\`❌ Ocorreu um erro, contacte o dono.\`",
                flags: 64
            });
        }

        try {
            canal = await interaction.channel.threads.create({
                name: nomeCanal,
                type: ChannelType.PrivateThread,
                autoArchiveDuration: ThreadAutoArchiveDuration.OneDay,
                reason: `Ticket criado por ${usuario.username}`,
                invitable: false,
            });
            try {
                await canal.members.add(usuario.id).catch(() => {});
                try {
                    await interaction.channel.permissionOverwrites.edit(client.user.id, { SendMessagesInThreads: true, ViewChannel: true }).catch(() => {});
                    await interaction.channel.permissionOverwrites.edit(usuario.id, { SendMessagesInThreads: true, ViewChannel: true }).catch(() => {});
                    if (Array.isArray(cargoStaff)) {
                        for (const rid of cargoStaff) {
                            await interaction.channel.permissionOverwrites.edit(rid, { SendMessagesInThreads: true }).catch(() => {});
                        }
                    } else if (cargoStaff) {
                        await interaction.channel.permissionOverwrites.edit(cargoStaff, { SendMessagesInThreads: true }).catch(() => {});
                    }
                } catch (e) {
                    await reportSwallowedError(client, interaction, "abrirticket:criarTicket:thread:permissionOverwrites", e);
                }
                const mentionRoles = Array.isArray(cargoStaff)
                    ? cargoStaff.filter(id => interaction.guild.roles.cache.has(id)).map(id => `<@&${id}>`).join(' ')
                    : (cargoStaff ? `<@&${cargoStaff}>` : null);
                if (mentionRoles) {
                    // menção será enviada junto ao primeiro embed do ticket
                }
            } catch (e) {
                await reportSwallowedError(client, interaction, "abrirticket:criarTicket:thread:thread_members_add", e);
            }
        } catch (e) {
            await interaction.followUp({
                content: "\`❌ Não foi possível criar um tópico para este ticket. Verifique se o canal suporta tópicos e se as permissões estão corretas.\`",
                flags: 64
            });
            return;
        }
    } else {
        const candidates = [categoriaTicket, interaction.channel.parentId].filter(Boolean);
        let parentId = undefined;
        for (const cand of candidates) {
            const ch = cand ? client.channels.cache.get(cand) : null;
            if (ch && ch.type === ChannelType.GuildCategory) { parentId = ch.id; break; }
        }
        canal = await interaction.guild.channels.create({
            name: nomeCanal,
            type: ChannelType.GuildText,
            parent: parentId,
            permissionOverwrites: [
                {
                    id: interaction.guild.roles.everyone,
                    deny: ["ViewChannel"]
                },
                {
                    id: usuario.id,
                    allow: ["ViewChannel", "SendMessages", "AttachFiles"]
                },
                ...(Array.isArray(cargoStaff)
                    ? cargoStaff.map(rid => ({ id: rid, allow: ["ViewChannel", "SendMessages"] }))
                    : (cargoStaff ? [{ id: cargoStaff, allow: ["ViewChannel", "SendMessages"] }] : []))
            ]
        });
        const mentionRoles = Array.isArray(cargoStaff)
            ? cargoStaff.filter(id => interaction.guild.roles.cache.has(id)).map(id => `<@&${id}>`).join(' ')
            : (cargoStaff ? `<@&${cargoStaff}>` : null);
        if (mentionRoles) {
            // menção será enviada junto ao primeiro embed do ticket
        }
    }

    tickets.set(`${canal.id}.nmfunc`, nomeFuncao)
    tickets.set(`${canal.id}.seq`, proximo)
    tickets.set(`${canal.id}.emoji`, emojiFunc)
    tickets.set(`${canal.id}.elite`, !!isEliteClick)
    tickets.set(`${canal.id}.isset`, !!isSetClick)

    if (isSetClick) {
        trackStat('setpainel');
    } else if (isEliteClick) {
        trackStat('elite');
    } else {
        trackStat('ticket');
    }

    const logsRaw = isSetClick
        ? (general.get("setpainel.definicoes.logsstaff") || general.get("ticket.definicoes.logsstaff"))
        : (isEliteClick ? general.get("ticket_elite.definicoes.logsstaff") : general.get("ticket.definicoes.logsstaff"));
    const logsId = typeof logsRaw === "string" ? (logsRaw.match(/\d{17,20}/)?.[0] || null) : logsRaw;
    let canallogs24 = logsId ? client.channels.cache.get(logsId) : null;
    if (!canallogs24 && logsId) {
        canallogs24 = await client.channels.fetch(logsId).catch(() => null);
    }

    // Protocolo sequencial por categoria
    // Protocolo sequencial por categoria (exibição)
    const protocoloStr = `${keyCategoria}-${String(proximo).padStart(3, '0')}`;


    if (canallogs24?.isTextBased?.() || canallogs24?.type) {
        try {
            const thumb =
                ((isEliteClick ? general.get("ticket_elite.aparencia.miniatura") : general.get("ticket.aparencia.miniatura")) || "").trim();
            const openedAt = Math.floor(((canal?.createdTimestamp) || Date.now()) / 1000);
            const categoriaTxt = isSetClick ? "Setagem" : String(nomeFuncao || (isEliteClick ? "Elite" : "Normal"));
            const infoBlock = [
                `• <:ticketpass:1514439477022560306> Categoria: \`${categoriaTxt}\``,
                `• <:43565member:1514490006075342918> Membro: <@${interaction.user.id}> • \`${interaction.user.id}\``,
                `• <:descricao:1514439479899979826> Protocolo: \`${protocoloStr}\``
            ].join("\n");
            const dateBlock = `Data da abertura: <t:${openedAt}:F>`;
            const componentsV2 = buildTicketOpenLogV2Components({
                title: `:mailbox: Logs de Abertura`,
                accentColor: parseAccentColorInt(general.get("bot.cor")) ?? 0,
                thumbnailUrl: thumb,
                blocks: [infoBlock, dateBlock]
            });
            const res = await client.rest.post(Routes.channelMessages(canallogs24.id), {
                body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components: componentsV2 }
            });
            if (res?.id) tickets.set(`${canal.id}.idmsglogs`, res.id);
        } catch (e) {
            await reportSwallowedError(client, interaction, "abrirticket:criarTicket:enviar_logs_abertura", e);
            try {
                const openedAt = Math.floor(((canal?.createdTimestamp) || Date.now()) / 1000);
                const tipoAtendimento = isSetClick ? "setagem" : (isEliteClick ? "elite" : "normal");
                const fallback = [
                    `:mailbox: Logs de Abertura`,
                    `• Atendimento: ${tipoAtendimento}`,
                    `• Membro: <@${interaction.user.id}> • ${interaction.user.id}`,
                    `• Protocolo: ${protocoloStr}`,
                    `Data da abertura: <t:${openedAt}:F>`
                ].join("\n");
                await client.rest.post(Routes.channelMessages(canallogs24.id), { body: { content: fallback } }).catch(() => null);
            } catch {}
        }
    } else if (logsId) {
        await reportSwallowedError(client, interaction, "abrirticket:criarTicket:canal_logs_nao_texto", new Error(`Canal de logs inválido: ${logsId}`));
    }

    const userMention = `<@${usuario.id}>`;


    const botaoTicket = new ButtonBuilder()
        .setLabel(isSetClick ? "Ir para Setagem" : "Ir para o Ticket")
        .setStyle(5)
        .setURL(`https://discord.com/channels/${interaction.guild.id}/${canal.id}`);

    const linhaUser = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('sairticket')
            .setLabel("Desejo sair ou cancelar esse ticket")
            .setStyle(4)
            .setEmoji("1302020774709952572"),
        new ButtonBuilder()
            .setCustomId('howtoopendm')
            .setLabel("Como libero minha DM?")
            .setStyle(4)
            .setEmoji("❓")
    );

    const fPoker = general.get("ticket.functions.poker") || false;
    const fAdd = general.get("ticket.functions.adicionar_usuario") || false;
    const fRem = general.get("ticket.functions.remover_usuario") || false;
    const fMover = general.get("ticket.functions.mover_ticket") || false;
    const fRenomear = general.get("ticket.functions.renomear") || false;
    const fObs = general.get("ticket.functions.obs_interna") || false;
    const fCall = !isSetClick && (general.get("ticket.functions.criar_call") || false);
    const fAssumir = general.get("ticket.functions.assumir") || false;
    const fSaudar = general.get("ticket.functions.saudar") || false;
    const fFinalizar = general.get("ticket.functions.finalizar") || false;

    const rowsStaff = [];

    const linhaStaff1 = new ActionRowBuilder();
    if (fPoker) {
        linhaStaff1.addComponents(
            new ButtonBuilder()
                .setCustomId('poker_notify')
                .setLabel("Chamar Membro")
                .setStyle(1)
                .setEmoji("1302020863339663370")
        );
    }
    if (fAdd) {
        linhaStaff1.addComponents(
            new ButtonBuilder()
                .setCustomId('adicionar_usuario_btn')
                .setLabel("Adicionar Membro")
                .setStyle(3)
                .setEmoji("1246953350067388487")
        );
    }
    if (fRem) {
        linhaStaff1.addComponents(
            new ButtonBuilder()
                .setCustomId('remover_usuario_btn')
                .setLabel("Remover Membro")
                .setStyle(4)
                .setEmoji("1246953338541441036")
        );
    }
    if (linhaStaff1.components.length > 0) rowsStaff.push(linhaStaff1);

    const linhaStaff2 = new ActionRowBuilder();
    if (fMover) {
        linhaStaff2.addComponents(
            new ButtonBuilder()
                .setCustomId('mover_ticket')
                .setLabel("Mover Ticket")
                .setStyle(1)
                .setEmoji("1302020493779402872")
        );
    }
    if (fRenomear) {
        linhaStaff2.addComponents(
            new ButtonBuilder()
                .setCustomId('renomear_ticket_btn')
                .setLabel("Trocar Nome do Canal")
                .setStyle(2)
                .setEmoji("1246953149009367173")
        );
    }
    if (fObs) {
        linhaStaff2.addComponents(
            new ButtonBuilder()
                .setCustomId('obs_interna_btn')
                .setLabel("Adicionar Observação Interna")
                .setStyle(2)
                    .setEmoji("📝")
        );
    }
    if (linhaStaff2.components.length > 0) rowsStaff.push(linhaStaff2);

    const linhaStaff3 = new ActionRowBuilder();
    if (fCall) {
        linhaStaff3.addComponents(
            new ButtonBuilder()
                .setCustomId('criar_call_btn')
                .setLabel("Criar Call de Atendimento/Teleagem")
                .setStyle(1)
                .setEmoji("1302021790599479356")
        );
    }
    if (linhaStaff3.components.length > 0) rowsStaff.push(linhaStaff3);

    const linhaStaff4 = new ActionRowBuilder();
    if (fAssumir) {
        linhaStaff4.addComponents(
            new ButtonBuilder()
                .setCustomId('assumirticket')
                .setLabel("Assumir Atendimento")
                .setStyle(3)
                .setEmoji("1302020615192187031")
        );
    }
    if (fSaudar) {
        linhaStaff4.addComponents(
            new ButtonBuilder()
                .setCustomId('saudar_atendimento')
                .setLabel("Saudar Atendimento")
                .setStyle(2)
                    .setEmoji("👋")
        );
    }
    if (fFinalizar) {
        linhaStaff4.addComponents(
            new ButtonBuilder()
                .setCustomId('fecharticket')
                .setLabel(`Finalizar Ticket`)
                .setStyle(3)
                .setEmoji("<:certob:1492079602338762853>")
        );
    }
    if (linhaStaff4.components.length > 0) rowsStaff.push(linhaStaff4);

    try {
        const mentionRolesTop = Array.isArray(cargoStaff)
            ? cargoStaff.filter(id => interaction.guild.roles.cache.has(id)).map(id => `<@&${id}>`).join(' ')
            : (cargoStaff ? `<@&${cargoStaff}>` : "");
        const topo = v2Card({
            title: `Ticket Criado com Sucesso! 📌`,
            description: [
                "Todos os responsáveis pelo ticket já estão cientes da abertura.",
                `${userMention} Evite chamar alguém via DM, basta aguardar que um responsável irá lhe atender.`,
                "",
                "*Lembrando que os botões são exclusivos para staffs!*"
            ].join("\n"),
            accentColor: general.get("bot.cor") || "#00FFFF",
            thumbnailUrl: interaction.user.displayAvatarURL({ dynamic: true }) || null,
            fields: [
                { name: "Categoria Escolhida", value: `📂 ${nomeFuncao}` },
                { name: "Instruções", value: "DESCREVA O MOTIVO DO CONTATO COM O MÁXIMO DE DETALHES POSSÍVEIS QUE ALGUM RESPONSÁVEL JÁ IRÁ LHE ATENDER!" }
            ]
        });
        const mentionOutside = `${mentionRolesTop ? `${mentionRolesTop} ` : ""}${interaction.user}`.trim();
        await postV2(client, canal.id, topo, mentionOutside || null);
    } catch (e) {
        await reportSwallowedError(client, interaction, "abrirticket:criarTicket:send_embedTopo", e);
    }

    try {
        const aviso = v2Card({
            title: null,
            description: `**OBS: Procure manter sua DM aberta para receber uma cópia deste ticket e a opção de avaliar seu atendimento.**`,
            accentColor: "#ED4245",
            thumbnailUrl: null
        });
        aviso[0].components.push(linhaUser.toJSON());
        await postV2(client, canal.id, aviso);
    } catch (e) {
        await reportSwallowedError(client, interaction, "abrirticket:criarTicket:send_embedAviso", e);
    }

    try {
        const staff = v2Card({
            title: null,
            description: `Opções exclusivas para o uso dos responsáveis pelo atendimento!`,
            accentColor: general.get("bot.cor") || "#00FFFF",
            thumbnailUrl: null
        });
        staff[0].components.push(...rowsStaff.map(r => r.toJSON()));
        await postV2(client, canal.id, staff);
    } catch (e) {
        await reportSwallowedError(client, interaction, "abrirticket:criarTicket:send_embedStaff", e);
    }

    if (isSetClick) {
        const info = general.get(`setagem.users.${usuario.id}`) || {};
        const nomeSet = info.nome || "Não cadastrado";
        const idSet = info.id || "Não cadastrado no banco de dados";
        try {
            const textoInfo = [
                "**INFORMAÇÕES DO MEMBRO**",
                "",
                `NOME: ${nomeSet}`,
                `ID: ${idSet}`
            ].join("\n");
            await canal.send({ content: textoInfo }).catch(() => null);
        } catch (e) {
            await reportSwallowedError(client, interaction, "abrirticket:criarTicket:set:send_textoInfo", e);
        }
    }

    tickets.set(`${canal.id}.dono`, usuario.id);
    tickets.set(`${canal.id}.assumidostatus`, false);
    if (isSetClick) {
        try { general.set(`setpainel.userOpen.${usuario.id}`, canal.id); } catch (e) { await reportSwallowedError(client, interaction, "abrirticket:criarTicket:setpainel_userOpen_set", e); }
    }

    const linhaAcoesFinal = new ActionRowBuilder().addComponents(botaoTicket);

    const payloadCard = v2Card({
        title: null,
        description: isSetClick ? `<:certob:1492079602338762853> Sua categoria de setagem foi criada com sucesso.` : `<:certob:1492079602338762853> Seu ticket foi criado com sucesso.`,
        accentColor: general.get("bot.cor") || "#00FFFF",
        thumbnailUrl: null,
        defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
    });
    const payload = {
        content: null,
        embeds: [],
        components: [
            {
                type: 17,
                accent_color: parseAccentColorInt(general.get("bot.cor")) ?? 0,
                components: [
                    { type: 10, content: isSetClick ? ":white_check_mark: Sua setagem foi aberta com sucesso" : ":white_check_mark: Seu ticket foi aberto com sucesso" },
                    { type: 10, content: "Clique no botão abaixo para ser direcionado." },
                    { type: 14, divider: true, spacing: 1 },
                    linhaAcoesFinal.toJSON()
                ]
            }
        ],
        flags: v2MessageFlags({ ephemeral: true })
    };
    try {
        await replyOrEditInteractionV2(interaction, { components: payload.components, ephemeral: true });
    } catch (e) {
        await reportSwallowedError(client, interaction, "abrirticket:criarTicket:replyOrEditInteractionV2", e);
    }
}
