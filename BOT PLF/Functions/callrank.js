const { Routes } = require("discord.js");
const { general } = require("../DataBaseJson");
const { v2Card } = require("./uiV2");

const activeSessions = new Map();
const schedulerState = {
  started: false,
  interval: null
};

async function sendV2Message(client, channelId, components) {
  return client.rest.post(Routes.channelMessages(channelId), {
    body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components }
  });
}

async function editV2Message(client, channelId, messageId, components) {
  return client.rest.patch(Routes.channelMessage(channelId, messageId), {
    body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components }
  });
}

async function upsertRankMessages(client, channel, oldMessageIds, pages) {
  const channelId = channel.id;
  const oldIds = Array.isArray(oldMessageIds) ? oldMessageIds : [];
  const canEditExisting = oldIds.length === pages.length && oldIds.length > 0;

  if (canEditExisting) {
    const editedIds = [];
    let ok = true;
    for (let i = 0; i < pages.length; i++) {
      const mid = oldIds[i];
      try {
        const res = await editV2Message(client, channelId, mid, pages[i]);
        if (!res?.id) { ok = false; break; }
        editedIds.push(res.id);
      } catch {
        ok = false;
        break;
      }
    }
    if (ok) return editedIds;
  }

  const newIds = [];
  for (const page of pages) {
    const res = await sendV2Message(client, channelId, page).catch(() => null);
    if (res?.id) newIds.push(res.id);
  }
  return newIds;
}

function getGuildCfg(guildId) {
  const base = general.get(`callrank.${guildId}`) || {};
  const intervalMsRaw = Number(base.interval_ms);
  const interval_ms = Number.isFinite(intervalMsRaw) && intervalMsRaw >= 60 * 1000 ? intervalMsRaw : 10 * 60 * 1000;
  const ignored_voice_channel_ids = Array.isArray(base.ignored_voice_channel_ids) ? base.ignored_voice_channel_ids.filter(Boolean) : [];
  return {
    rank_channel_id: base.rank_channel_id || null,
    logs_channel_id: base.logs_channel_id || null,
    interval_ms,
    last_update: Number(base.last_update) || 0,
    period_start: Number(base.period_start) || 0,
    totals: (base.totals && typeof base.totals === "object") ? base.totals : {},
    sessions: (base.sessions && typeof base.sessions === "object") ? base.sessions : {},
    message_ids: Array.isArray(base.message_ids) ? base.message_ids : [],
    ignored_voice_channel_ids
  };
}

function setGuildCfg(guildId, patch) {
  const current = general.get(`callrank.${guildId}`) || {};
  general.set(`callrank.${guildId}`, { ...current, ...patch });
}

function getPeriodStart(now = Date.now()) {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0).getTime();
}

async function sendMonthlySummary(client, guildId, data, tipo, periodStart, periodEnd) {
  try {
    const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);
    if (!guild) return;

    const cfg = tipo === "HORAS" ? getGuildCfg(guildId) : getSetPainelRankCfg(guildId);
    const logChannelId = cfg.logs_channel_id || general.get("protecao.logs_channel");
    if (!logChannelId) return;

    const channel = client.channels.cache.get(logChannelId) || await client.channels.fetch(logChannelId).catch(() => null);
    if (!channel || !channel.isTextBased?.()) return;

    const entries = Object.entries(data || {})
      .map(([userId, value]) => ({ userId, value: Number(value) || 0 }))
      .filter(e => e.value > 0)
      .sort((a, b) => b.value - a.value);

    if (entries.length === 0) return;

    const dateObj = new Date(periodStart);
    const monthName = dateObj.toLocaleString("pt-BR", { month: "long" }).toUpperCase();
    const year = dateObj.getFullYear();

    let description = "";
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const member = guild.members.cache.get(e.userId) || await guild.members.fetch(e.userId).catch(() => null);
      const name = member ? `${member.displayName}` : `<@${e.userId}>`;
      const valFormatted = tipo === "HORAS" ? formatDuration(e.value) : `\`${e.value} recs\``;
      
      const line = `**${i + 1}.** ${name} (${e.userId}) - ${valFormatted}\n`;
      if ((description + line).length > 3900) {
        description += "... (mais membros)";
        break;
      }
      description += line;
    }

    const card = v2Card({
      title: `RESUMO DE ${tipo} - ${monthName} / ${year}`,
      description: description || "Nenhum registro encontrado.",
      accentColor: general.get("bot.cor") || "#00FFFF",
      thumbnailUrl: guild.iconURL({ dynamic: true }) || null,
      fields: [
        { name: "Período", value: `<t:${Math.floor(periodStart / 1000)}:d> até <t:${Math.floor(periodEnd / 1000)}:d>` },
        { name: "Total de Membros", value: `\`${entries.length}\`` }
      ]
    });

    await sendV2Message(client, channel.id, card).catch(() => null);
  } catch (e) {
    console.error("[sendMonthlySummary] Erro ao enviar resumo:", e);
  }
}

function getAccentColorInt() {
  const raw = String(general.get("bot.cor") || "").trim();
  const hex = raw.startsWith("#") ? raw.slice(1) : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return 0x8A2BE2;
  return parseInt(hex, 16);
}

async function ensurePeriod(client, guildId) {
  const cfg = getGuildCfg(guildId);
  const now = Date.now();
  const expected = getPeriodStart(now);
  if (cfg.period_start && cfg.period_start !== expected) {
    if (client) await sendMonthlySummary(client, guildId, cfg.totals, "HORAS", cfg.period_start, now);
    setGuildCfg(guildId, { period_start: expected, totals: {} });
    return { ...cfg, period_start: expected, totals: {} };
  }
  if (!cfg.period_start) {
    setGuildCfg(guildId, { period_start: expected, totals: {} });
    return { ...cfg, period_start: expected, totals: {} };
  }
  return cfg;
}

async function addTime(client, guildId, userId, deltaMs) {
  if (!guildId || !userId) return;
  const cfg = await ensurePeriod(client, guildId);
  const totals = { ...(cfg.totals || {}) };
  const prev = Number(totals[userId]) || 0;
  totals[userId] = prev + Math.max(0, Number(deltaMs) || 0);
  setGuildCfg(guildId, { totals });
}

async function adjustUserTime(client, guildId, userId, deltaMs) {
  if (!guildId || !userId) return 0;
  const cfg = await ensurePeriod(client, guildId);
  const totals = { ...(cfg.totals || {}) };
  const prev = Number(totals[userId]) || 0;
  const next = Math.max(0, prev + (Number(deltaMs) || 0));
  totals[userId] = next;
  setGuildCfg(guildId, { totals });
  return next;
}

function formatDuration(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  const hh = String(h).padStart(2, "0");
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return `${hh}h ${mm}m ${ss}s`;
}

function buildRankContainers({ guildName, periodStart, periodEnd, nextUpdateAt, top, users }) {
  const accent = getAccentColorInt();
  const bgUrl = "https://media.discordapp.net/attachments/1282972209379545100/1283132844302012476/padrao-bg.png?ex=69dfd995&is=69de8815&hm=2a835ab41a1bbe9fa1a272d40f6eb973658f5024f9e453c815a89f67d9429b77&=&format=webp&quality=lossless&width=1872&height=124";
  const startTs = Math.floor(Number(periodStart || 0) / 1000);
  const endTs = Math.floor(Number(periodEnd || 0) / 1000);
  const nextTs = Math.floor(Number(nextUpdateAt || 0) / 1000);
  const isWellFormedUrl = (url) => {
    const s = String(url || "").trim();
    if (!s) return false;
    if (!/^https?:\/\//i.test(s)) return false;
    try { new URL(s); return true; } catch { return false; }
  };

  const containers = [
    {
      type: 17,
      accent_color: accent,
      components: [
        { type: 10, content: "# TOP HORAS REMEMBERS" },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: `-# Cortado do dia <t:${startTs}:F> ao dia <t:${endTs}:F>` },
        { type: 10, content: "-# Bot de contabilidade de horas!" }
      ]
    }
  ];

  for (let i = 0; i < top.length; i++) {
    const it = top[i];
    const pos = i + 1;
    const u = users.get(it.userId) || {};
    const avatar = String(u.avatarUrl || "").trim();
    const name = String(u.name || it.userId);
    const dur = formatDuration(it.ms);
    const header = isWellFormedUrl(avatar)
      ? { type: 9, accessory: { type: 11, media: { url: avatar } }, components: [{ type: 10, content: `## #${pos} ${name}` }] }
      : { type: 10, content: `## #${pos} ${name}` };
    const bg = isWellFormedUrl(bgUrl) ? { type: 12, items: [{ media: { url: bgUrl } }] } : null;
    containers.push({
      type: 17,
      accent_color: accent,
      components: [
        header,
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: `⏱️ ${dur}` },
        { type: 14, divider: true, spacing: 1 },
        ...(bg ? [bg] : [])
      ]
    });
  }

  if (!top.length) {
    containers.push({
      type: 17,
      accent_color: accent,
      components: [{ type: 10, content: "`Ainda não há registros de call neste período.`" }]
    });
  }

  if (nextTs > 0) {
    containers.push({
      type: 17,
      accent_color: accent,
      components: [
        { type: 10, content: "# Próxima atualização" },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: `⏭️ Próxima atualização do rank: <t:${nextTs}:F> (<t:${nextTs}:R>)` }
      ]
    });
  }

  return containers;
}

function getSetPainelRankCfg(guildId) {
  const base = general.get(`setpainelrank.${guildId}`) || {};
  const intervalMsRaw = Number(base.interval_ms);
  const interval_ms = Number.isFinite(intervalMsRaw) && intervalMsRaw >= 60 * 1000 ? intervalMsRaw : 10 * 60 * 1000;
  return {
    rank_channel_id: base.rank_channel_id || null,
    interval_ms,
    last_update: Number(base.last_update) || 0,
    period_start: Number(base.period_start) || 0,
    counts: (base.counts && typeof base.counts === "object") ? base.counts : {},
    message_ids: Array.isArray(base.message_ids) ? base.message_ids : []
  };
}

function setSetPainelRankCfg(guildId, patch) {
  const current = general.get(`setpainelrank.${guildId}`) || {};
  general.set(`setpainelrank.${guildId}`, { ...current, ...patch });
}

async function ensureSetPainelRankPeriod(client, guildId) {
  const cfg = getSetPainelRankCfg(guildId);
  const now = Date.now();
  const expected = getPeriodStart(now);
  if (cfg.period_start && cfg.period_start !== expected) {
    if (client) await sendMonthlySummary(client, guildId, cfg.counts, "RECRUTAMENTO", cfg.period_start, now);
    setSetPainelRankCfg(guildId, { period_start: expected, counts: {} });
    return { ...cfg, period_start: expected, counts: {} };
  }
  if (!cfg.period_start) {
    setSetPainelRankCfg(guildId, { period_start: expected, counts: {} });
    return { ...cfg, period_start: expected, counts: {} };
  }
  return cfg;
}

async function incrementSetPainelCloseCount(client, guildId, staffId) {
  if (!guildId || !staffId) return;
  const cfg = await ensureSetPainelRankPeriod(client, guildId);
  const counts = { ...(cfg.counts || {}) };
  const prev = Number(counts[staffId]) || 0;
  counts[staffId] = prev + 1;
  setSetPainelRankCfg(guildId, { counts });
}

function buildSetPainelRankContainers({ guildName, periodStart, periodEnd, nextUpdateAt, top, users }) {
  const accent = getAccentColorInt();
  const bgUrl = "https://media.discordapp.net/attachments/1282972209379545100/1283132844302012476/padrao-bg.png?ex=69dfd995&is=69de8815&hm=2a835ab41a1bbe9fa1a272d40f6eb973658f5024f9e453c815a89f67d9429b77&=&format=webp&quality=lossless&width=1872&height=124";
  const startTs = Math.floor(Number(periodStart || 0) / 1000);
  const endTs = Math.floor(Number(periodEnd || 0) / 1000);
  const nextTs = Math.floor(Number(nextUpdateAt || 0) / 1000);
  const isWellFormedUrl = (url) => {
    const s = String(url || "").trim();
    if (!s) return false;
    if (!/^https?:\/\//i.test(s)) return false;
    try { new URL(s); return true; } catch { return false; }
  };

  const containers = [
    {
      type: 17,
      accent_color: accent,
      components: [
        { type: 10, content: "# TOP SETAGENS (PAINEL)" },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: `-# Cortado do dia <t:${startTs}:F> ao dia <t:${endTs}:F>` },
        { type: 10, content: "-# Rank de quem finalizou tickets de setagem no painel." }
      ]
    }
  ];

  for (let i = 0; i < top.length; i++) {
    const it = top[i];
    const pos = i + 1;
    const u = users.get(it.userId) || {};
    const avatar = String(u.avatarUrl || "").trim();
    const name = String(u.name || it.userId);
    const qtd = Number(it.count) || 0;
    const header = isWellFormedUrl(avatar)
      ? { type: 9, accessory: { type: 11, media: { url: avatar } }, components: [{ type: 10, content: `## #${pos} ${name}` }] }
      : { type: 10, content: `## #${pos} ${name}` };
    const bg = isWellFormedUrl(bgUrl) ? { type: 12, items: [{ media: { url: bgUrl } }] } : null;
    containers.push({
      type: 17,
      accent_color: accent,
      components: [
        header,
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: `<:8005spotifyqueueadd:1514439892183158926> ${qtd} SETAGEM NO PAINEL` },
        { type: 14, divider: true, spacing: 1 },
        ...(bg ? [bg] : [])
      ]
    });
  }

  if (!top.length) {
    containers.push({
      type: 17,
      accent_color: accent,
      components: [{ type: 10, content: "`Ainda não há finalizações neste período.`" }]
    });
  }

  if (nextTs > 0) {
    containers.push({
      type: 17,
      accent_color: accent,
      components: [
        { type: 10, content: "# Próxima atualização" },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: `⏭️ Próxima atualização do rank: <t:${nextTs}:F> (<t:${nextTs}:R>)` }
      ]
    });
  }

  return containers;
}

async function updateSetPainelRankForGuild(client, guildId) {
  const cfg = await ensureSetPainelRankPeriod(client, guildId);
  const rankChannelId = cfg.rank_channel_id;
  if (!rankChannelId) return;

  const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);
  if (!guild) return;

  const channel = client.channels.cache.get(rankChannelId) || await client.channels.fetch(rankChannelId).catch(() => null);
  if (!channel || !channel.isTextBased?.()) return;

  const oldIds = Array.isArray(cfg.message_ids) ? cfg.message_ids : [];
  if (oldIds.length) {
    for (const mid of oldIds) {
      await client.rest.delete(Routes.channelMessage(channel.id, mid)).catch(() => null);
    }
    setSetPainelRankCfg(guildId, { message_ids: [] });
  }

  const counts = { ...(cfg.counts || {}) };
  const now = Date.now();

  const entries = Object.entries(counts)
    .map(([userId, count]) => ({ userId, count: Number(count) || 0 }))
    .filter(e => e.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const users = new Map();
  for (const e of entries) {
    const member = guild.members.cache.get(e.userId) || await guild.members.fetch(e.userId).catch(() => null);
    const user = member?.user || await client.users.fetch(e.userId).catch(() => null);
    users.set(e.userId, {
      name: member?.displayName || user?.username || e.userId,
      avatarUrl: (user?.displayAvatarURL?.({ dynamic: true, size: 256 }) || null)
    });
  }

  const periodStart = cfg.period_start || getPeriodStart(Date.now());
  const periodEnd = now;
  const intervalMs = Number(cfg.interval_ms) || (10 * 60 * 1000);
  const nextUpdateAt = now + Math.max(60 * 1000, intervalMs);

  const containers = buildSetPainelRankContainers({
    guildName: guild.name,
    periodStart,
    periodEnd,
    nextUpdateAt,
    top: entries,
    users
  });

  const pages = containers.map(c => [c]);
  const ids = await upsertRankMessages(client, channel, [], pages);
  if (ids.length) {
    setSetPainelRankCfg(guildId, { message_ids: ids, last_update: Date.now() });
  } else {
    setSetPainelRankCfg(guildId, { message_ids: [], last_update: Date.now() });
  }
}

async function resetSetPainelRank(client, guildId) {
  if (!guildId) return;
  const cfg = getSetPainelRankCfg(guildId);
  if (client && cfg.counts && Object.keys(cfg.counts).length > 0) {
    await sendMonthlySummary(client, guildId, cfg.counts, "RECRUTAMENTO", cfg.period_start || getPeriodStart(), Date.now());
  }
  setSetPainelRankCfg(guildId, { counts: {}, last_update: 0, message_ids: [] });
}

async function updateRankForGuild(client, guildId) {
  const cfg = await ensurePeriod(client, guildId);
  const rankChannelId = cfg.rank_channel_id;
  if (!rankChannelId) return;

  const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);
  if (!guild) return;

  const channel = client.channels.cache.get(rankChannelId) || await client.channels.fetch(rankChannelId).catch(() => null);
  if (!channel || !channel.isTextBased?.()) return;

  const oldIds = Array.isArray(cfg.message_ids) ? cfg.message_ids : [];
  if (oldIds.length) {
    for (const mid of oldIds) {
      await client.rest.delete(Routes.channelMessage(channel.id, mid)).catch(() => null);
    }
    setGuildCfg(guildId, { message_ids: [] });
  }

  const totals = { ...(cfg.totals || {}) };
  const now = Date.now();

  const entries = Object.entries(totals)
    .map(([userId, ms]) => ({ userId, ms: Number(ms) || 0 }))
    .filter(e => e.ms > 0)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 10);

  const users = new Map();
  for (const e of entries) {
    const member = guild.members.cache.get(e.userId) || await guild.members.fetch(e.userId).catch(() => null);
    const user = member?.user || await client.users.fetch(e.userId).catch(() => null);
    users.set(e.userId, {
      name: member?.displayName || user?.username || e.userId,
      avatarUrl: (user?.displayAvatarURL?.({ dynamic: true, size: 256 }) || null)
    });
  }

  const periodStart = cfg.period_start || getPeriodStart(Date.now());
  const periodEnd = now;
  const intervalMs = Number(cfg.interval_ms) || (10 * 60 * 1000);
  const nextUpdateAt = now + Math.max(60 * 1000, intervalMs);
  const containers = buildRankContainers({
    guildName: guild.name,
    periodStart,
    periodEnd,
    nextUpdateAt,
    top: entries,
    users
  });

  const pages = containers.map(c => [c]);

  const ids = await upsertRankMessages(client, channel, [], pages);
  if (ids.length) {
    setGuildCfg(guildId, { message_ids: ids, last_update: Date.now() });
  } else {
    setGuildCfg(guildId, { message_ids: [], last_update: Date.now() });
  }
}

async function postCallLogV2(client, guildId, components) {
  const cfg = getGuildCfg(guildId);
  const logsChannelId = cfg.logs_channel_id;
  if (!logsChannelId) return;
  const ch = client.channels.cache.get(logsChannelId) || await client.channels.fetch(logsChannelId).catch(() => null);
  if (!ch || !ch.isTextBased?.()) return;
  await client.rest.post(Routes.channelMessages(ch.id), {
    body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components }
  }).catch(() => null);
}

function buildLogContainers({ title, userId, channelId, joinedAt, leftAt, durationMs }) {
  const accent = (() => {
    const raw = String(general.get("bot.cor") || "").trim();
    const hex = raw.startsWith("#") ? raw.slice(1) : raw;
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return 0x8A2BE2;
    return parseInt(hex, 16);
  })();

  const ts = Math.floor(((leftAt || joinedAt) || Date.now()) / 1000);
  const upper = String(title || "").toUpperCase();
  const isLeave = upper.includes("SAIU");
  const line = channelId
    ? (isLeave
        ? `> O **usuario** <@${userId}> saiu da call <#${channelId}>`
        : `> O **usuario** <@${userId}> entrou em <#${channelId}>`)
    : (isLeave
        ? `> O **usuario** <@${userId}> saiu da call`
        : `> O **usuario** <@${userId}> entrou em call`);

  return [
    {
      type: 17,
      accent_color: accent,
      components: [
        { type: 10, content: `# ${title}` },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: line },
        ...(Number.isFinite(durationMs) && durationMs > 0
          ? [{ type: 10, content: `quantidade de tempo em call: \`${formatDuration(durationMs)}\`` }]
          : []),
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: `<t:${ts}:F>` }
      ]
    }
  ];
}

async function handleVoiceStateUpdate(oldState, newState, client) {
  const guildId = newState?.guild?.id || oldState?.guild?.id;
  const userId = newState?.id || oldState?.id;
  if (!guildId || !userId) return;
  if (newState?.member?.user?.bot) return;

  const oldChannelId = oldState?.channelId || null;
  const newChannelId = newState?.channelId || null;
  const key = `${guildId}:${userId}`;
  const now = Date.now();
  const sessionKey = `callrank.${guildId}.sessions.${userId}`;
  const ignoredSet = new Set(getGuildCfg(guildId).ignored_voice_channel_ids || []);
  const isIgnored = (channelId) => !!(channelId && ignoredSet.has(channelId));

  if (!oldChannelId && newChannelId) {
    if (isIgnored(newChannelId)) return;
    activeSessions.set(key, { channelId: newChannelId, joinedAt: now });
    general.set(sessionKey, { channelId: newChannelId, joinedAt: now });
    const logs = buildLogContainers({ title: "ENTROU NA CALL", userId, channelId: newChannelId, joinedAt: now });
    await postCallLogV2(client, guildId, logs);
    return;
  }

  if (oldChannelId && !newChannelId) {
    const sess = activeSessions.get(key) || general.get(sessionKey) || null;
    const joinedAt = Number(sess?.joinedAt) || 0;
    if (joinedAt) {
      const delta = now - joinedAt;
      if (!isIgnored(oldChannelId)) {
        await addTime(client, guildId, userId, delta);
        const logs = buildLogContainers({ title: "SAIU DA CALL", userId, channelId: oldChannelId, joinedAt, leftAt: now, durationMs: delta });
        await postCallLogV2(client, guildId, logs);
      }
    }
    activeSessions.delete(key);
    try { general.delete(sessionKey); } catch {}
    return;
  }

  if (oldChannelId && newChannelId && oldChannelId !== newChannelId) {
    const oldIgnored = isIgnored(oldChannelId);
    const newIgnored = isIgnored(newChannelId);
    const sess = activeSessions.get(key) || general.get(sessionKey) || null;
    const joinedAt = Number(sess?.joinedAt) || 0;
    if (!oldIgnored && newIgnored) {
      if (joinedAt) {
        const delta = now - joinedAt;
        await addTime(client, guildId, userId, delta);
        const logs = buildLogContainers({ title: "SAIU DA CALL", userId, channelId: oldChannelId, joinedAt, leftAt: now, durationMs: delta });
        await postCallLogV2(client, guildId, logs);
      }
      activeSessions.delete(key);
      try { general.delete(sessionKey); } catch {}
      return;
    }
    if (oldIgnored && !newIgnored) {
      activeSessions.set(key, { channelId: newChannelId, joinedAt: now });
      general.set(sessionKey, { channelId: newChannelId, joinedAt: now });
      const logs = buildLogContainers({ title: "ENTROU NA CALL", userId, channelId: newChannelId, joinedAt: now });
      await postCallLogV2(client, guildId, logs);
      return;
    }
    if (oldIgnored && newIgnored) {
      activeSessions.delete(key);
      try { general.delete(sessionKey); } catch {}
      return;
    }
    if (joinedAt) {
      activeSessions.set(key, { channelId: newChannelId, joinedAt });
      general.set(sessionKey, { channelId: newChannelId, joinedAt });
    } else {
      activeSessions.set(key, { channelId: newChannelId, joinedAt: now });
      general.set(sessionKey, { channelId: newChannelId, joinedAt: now });
    }
  }
}

async function tickScheduler(client) {
  for (const guild of client.guilds.cache.values()) {
    const cfg = getGuildCfg(guild.id);
    if (!cfg.rank_channel_id) continue;
    const now = Date.now();
    if (!cfg.last_update || (now - cfg.last_update) >= cfg.interval_ms) {
      await updateRankForGuild(client, guild.id).catch(() => null);
    }
  }

  for (const guild of client.guilds.cache.values()) {
    const cfg = getSetPainelRankCfg(guild.id);
    if (!cfg.rank_channel_id) continue;
    const now = Date.now();
    if (!cfg.last_update || (now - cfg.last_update) >= cfg.interval_ms) {
      await updateSetPainelRankForGuild(client, guild.id).catch(() => null);
    }
  }
}

function startCallRankScheduler(client) {
  if (schedulerState.started) return;
  schedulerState.started = true;
  tickScheduler(client).catch(() => null);
  schedulerState.interval = setInterval(() => {
    tickScheduler(client).catch(() => null);
  }, 60000);
}

async function resetGuildRank(client, guildId) {
  if (!guildId) return;
  const cfg = getGuildCfg(guildId);
  if (client && cfg.totals && Object.keys(cfg.totals).length > 0) {
    await sendMonthlySummary(client, guildId, cfg.totals, "HORAS", cfg.period_start || getPeriodStart(), Date.now());
  }

  setGuildCfg(guildId, { totals: {}, last_update: 0, message_ids: [] });
  for (const key of Array.from(activeSessions.keys())) {
    if (key.startsWith(`${guildId}:`)) activeSessions.delete(key);
  }
}

module.exports = {
  startCallRankScheduler,
  updateRankForGuild,
  updateSetPainelRankForGuild,
  handleVoiceStateUpdate,
  formatDuration,
  resetGuildRank,
  adjustUserTime,
  ensureSetPainelRankPeriod,
  incrementSetPainelCloseCount,
  resetSetPainelRank
};
