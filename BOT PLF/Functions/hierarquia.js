const { Routes, PermissionsBitField } = require("discord.js");
const { general } = require("../DataBaseJson");

function parseAccentColorInt(color) {
    const raw = String(color || "").trim();
    const hex = raw.startsWith("#") ? raw.slice(1) : raw;
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
    return parseInt(hex, 16);
}

function chunk(arr, size) {
    const out = [];
    for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
    return out;
}

function buildRoleMemberContainers(roleId, memberIds) {
    const ids = Array.isArray(memberIds) ? memberIds : [];
    if (ids.length === 0) {
        return [{
            type: 17,
            accent_color: null,
            components: [
                { type: 10, content: `## <@&${roleId}> (0)` },
                { type: 14, divider: true, spacing: 1 },
                { type: 10, content: "> • *Nenhum membro*" }
            ]
        }];
    }
    const groups = chunk(ids, 30);
    const containers = [];
    for (let i = 0; i < groups.length; i++) {
        const lines = groups[i].map(id => `> • <@${id}>`).join("\n");
        containers.push({
            type: 17,
            accent_color: null,
            components: [
                { type: 10, content: i === 0 ? `## <@&${roleId}> (${ids.length})` : `## <@&${roleId}> (cont.)` },
                { type: 14, divider: true, spacing: 1 },
                { type: 10, content: lines }
            ]
        });
    }
    return containers;
}

function estimateDisplayLen(container) {
    try {
        const comps = Array.isArray(container?.components) ? container.components : [];
        let total = 0;
        for (const c of comps) {
            if (c?.type === 10 && typeof c?.content === "string") total += c.content.length;
            if (c?.type === 9 && Array.isArray(c.components)) {
                for (const sub of c.components) {
                    if (sub?.type === 10 && typeof sub?.content === "string") total += sub.content.length;
                }
            }
        }
        return total;
    } catch {
        return 0;
    }
}

function containersToPages(containers, charLimit = 3600, maxPerMessage = 10) {
    const pages = [];
    let current = [];
    let used = 0;
    for (const cont of containers) {
        const need = estimateDisplayLen(cont);
        const willExceed = current.length >= maxPerMessage || (used + need > charLimit && current.length > 0);
        if (willExceed) {
            pages.push(current);
            current = [];
            used = 0;
        }
        current.push(cont);
        used += need;
        if (current.length >= maxPerMessage) {
            pages.push(current);
            current = [];
            used = 0;
        }
    }
    if (current.length) pages.push(current);
    return pages;
}

function normalizeDescricao(descricao) {
    const s = String(descricao || "").trim();
    if (!s) return s;
    return s.replace(/:userprotection:/g, "<:userprotection:1423045424125575329>");
}

function ensureRestToken(client) {
    try {
        if (!client?.rest?.setToken) return;
        if (client?.rest?.token) return;
        const t = client?.token || require("../config.json")?.token || process.env.TOKEN || process.env.DISCORD_TOKEN || null;
        if (t) client.rest.setToken(t);
    } catch { }
}

function buildMissingPermsError(missingNames) {
    const list = Array.isArray(missingNames) ? missingNames.filter(Boolean) : [];
    const msg = list.length
        ? `Sem permissão: ${list.join(", ")}`
        : "Sem permissão para enviar mensagens nesse canal.";
    return { code: 50013, message: msg, rawError: { code: 50013, message: msg } };
}

async function fetchAllGuildMembersViaRest(client, guildId) {
    ensureRestToken(client);
    const all = [];
    let after = "0";
    const limit = 1000;
    while (true) {
        const query = new URLSearchParams();
        query.set("limit", String(limit));
        if (after && after !== "0") query.set("after", String(after));
        const chunk = await client.rest.get(Routes.guildMembers(guildId), { query }).catch((e) => {
            throw e;
        });
        const list = Array.isArray(chunk) ? chunk : [];
        if (!list.length) break;
        all.push(...list);
        const last = list[list.length - 1];
        const lastId = last?.user?.id;
        if (!lastId) break;
        after = String(lastId);
        if (list.length < limit) break;
    }
    return all;
}

async function atualizarHierarquia(client, tipo) {
    const cfg = general.get(`hierarquia.${tipo}`) || {};
    const channelId = cfg.post_channel_id;
    const messageIds = Array.isArray(cfg.post_message_ids)
        ? cfg.post_message_ids
        : (cfg.post_message_id ? [cfg.post_message_id] : []);

    if (!channelId) return { ok: false, reason: "no_channel_id", error: { message: "Nenhum canal configurado para postar." } };

    const channel = client.channels.cache.get(channelId) || await client.channels.fetch(channelId).catch(() => null);
    if (!channel) return { ok: false, reason: "channel_not_found", error: { code: 10003, message: "Canal não encontrado." } };
    const guildId = channel.guildId || cfg.guild_id;
    const guild = (guildId ? (client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null)) : null);
    if (!guild) return { ok: false, reason: "guild_not_found", error: { message: "Servidor não encontrado." } };

    try {
        const me = guild.members.me || await guild.members.fetchMe().catch(() => null);
        if (!me) return { ok: false, reason: "bot_member_not_found", error: { message: "Não consegui localizar o bot no servidor." } };
        const perms = channel.permissionsFor?.(me) || null;
        const missing = [];
        if (!perms?.has?.(PermissionsBitField.Flags.ViewChannel)) missing.push("ViewChannel");
        if (!perms?.has?.(PermissionsBitField.Flags.SendMessages)) missing.push("SendMessages");
        if (typeof channel.isThread === "function" && channel.isThread()) {
            if (!perms?.has?.(PermissionsBitField.Flags.SendMessagesInThreads)) missing.push("SendMessagesInThreads");
        }
        if (messageIds.length) {
            if (!perms?.has?.(PermissionsBitField.Flags.ReadMessageHistory)) missing.push("ReadMessageHistory");
            if (!perms?.has?.(PermissionsBitField.Flags.ManageMessages)) missing.push("ManageMessages");
        }
        if (missing.length) return { ok: false, reason: "missing_perms", error: buildMissingPermsError(missing) };
    } catch { }

    let roles = Array.isArray(cfg.roles) ? cfg.roles : [];
    roles = roles
        .filter(id => guild.roles.cache.has(id))
        .sort((a, b) => guild.roles.cache.get(b).position - guild.roles.cache.get(a).position);

    let titulo = cfg.titulo;
    if (!titulo) {
        if (tipo === "gerencia") titulo = "HIERARQUIA GERÊNCIA";
        else if (tipo === "elite") titulo = "HIERARQUIA ELITE";
        else if (tipo === "call") titulo = "HIERARQUIA CALL";
        else if (tipo === "recrutamento") titulo = "HIERARQUIA RECRUTAMENTO";
        else if (tipo === "feminina") titulo = "HIERARQUIA FEMININA";
        else titulo = "HIERARQUIA";
    }

    const descricao = normalizeDescricao(cfg.descricao || "Lista gerada automaticamente.");
    const agora = Math.floor(Date.now() / 1000);
    const accentColor = parseAccentColorInt(general.get("bot.cor")) ?? 0;

    const resultado = {};
    for (const roleId of roles) resultado[roleId] = [];
    const blacklistRaw = general.get(`hierarquia.blacklist.${tipo}`) || [];
    const blacklist = new Set((Array.isArray(blacklistRaw) ? blacklistRaw : [blacklistRaw])
        .map(v => String(v).match(/\d{17,20}/)?.[0])
        .filter(Boolean));

    let members = [];
    try {
        members = await fetchAllGuildMembersViaRest(client, guild.id);
    } catch (e) {
        return { ok: false, reason: "members_fetch_failed", error: e };
    }

    for (const m of members) {
        const userId = m?.user?.id;
        if (!userId) continue;
        if (blacklist.has(userId)) continue;
        const memberRoles = Array.isArray(m?.roles) ? m.roles : [];
        for (const cargoId of roles) {
            if (memberRoles.includes(cargoId)) {
                resultado[cargoId].push(userId);
                break;
            }
        }
    }

    const containers = [];
    containers.push({
        type: 17,
        accent_color: accentColor,
        components: [
            { type: 10, content: `# ${titulo}` },
            { type: 14, divider: true, spacing: 1 },
            { type: 10, content: `${descricao}` }
        ]
    });

    for (const roleId of roles) {
        const membros = resultado[roleId] || [];
        const conts = buildRoleMemberContainers(roleId, membros);
        containers.push(...conts);
    }

    const endContainer = {
        type: 17,
        accent_color: null,
        components: [
            { type: 14, divider: true, spacing: 1 },
            {
                type: 9,
                accessory: { type: 2, style: 2, label: "Atualizar Hierarquia", custom_id: `hierarquia_refresh_${tipo}` },
                components: [{ type: 10, content: `*Atualizado em: <t:${agora}:f>*` }]
            }
        ]
    };

    const all = [...containers, endContainer];
    const pages = containersToPages(all, 3600, 8);

    const patchBody = (components) => ({
        flags: 32768,
        content: null,
        embeds: null,
        poll: null,
        stickers: null,
        components
    });

    try {
        ensureRestToken(client);
        const mismatch = messageIds.length !== pages.length;
        let needsRepost = mismatch;
        if (!needsRepost) {
            for (const mid of messageIds) {
                const exists = await channel.messages.fetch(mid).catch(() => null);
                if (!exists) { needsRepost = true; break; }
            }
        }

        if (needsRepost) {
            for (const mid of messageIds) {
                const msg = await channel.messages.fetch(mid).catch(() => null);
                if (msg && msg.deletable) await msg.delete().catch(() => null);
            }

            const newIds = [];
            let lastError = null;
            for (const components of pages) {
                const res = await client.rest.post(Routes.channelMessages(channelId), { body: patchBody(components) }).catch((e) => {
                    lastError = e;
                    return null;
                });
                if (res?.id) newIds.push(res.id);
                else if (!lastError) lastError = new Error("Falha ao postar: resposta sem ID.");
            }
            if (!newIds.length) return { ok: false, reason: "post_failed", error: lastError };
            cfg.post_message_ids = newIds;
            cfg.post_message_id = newIds[0] || null;
        } else {
            let lastError = null;
            for (let i = 0; i < pages.length; i++) {
                const mid = messageIds[i];
                await client.rest.patch(Routes.channelMessage(channelId, mid), { body: patchBody(pages[i]) }).catch((e) => {
                    lastError = e;
                    return null;
                });
            }
            if (lastError) return { ok: false, reason: "update_failed", error: lastError };
        }

        cfg.guild_id = guild.id;
        cfg.last_updated = Date.now();
        general.set(`hierarquia.${tipo}`, cfg);
        const finalIds = cfg.post_message_ids || (cfg.post_message_id ? [cfg.post_message_id] : []);
        const firstId = finalIds?.[0] || null;
        const url = firstId ? `https://discord.com/channels/${guild.id}/${channelId}/${firstId}` : null;
        return { ok: true, channelId, messageIds: finalIds, pages: pages.length, url };
    } catch (e) {
        console.error(`Erro ao atualizar hierarquia ${tipo}:`, e);
        return { ok: false, reason: "exception", error: e };
    }
}

module.exports = { atualizarHierarquia };
