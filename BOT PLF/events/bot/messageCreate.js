const { Routes, EmbedBuilder } = require("discord.js");
const { general } = require("../../DataBaseJson");
const { formatDuration, ensureSetPainelRankPeriod } = require("../../Functions/callrank");
const { owner } = require("../../config.json");
const { trackStat } = require("../../Functions/stats");
const { v2Card } = require("../../Functions/uiV2");

const ownerIds = String(owner || "")
  .split(/[,;\s]+/)
  .map(s => s.trim())
  .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

function isValidImageUrl(url) {
  const u = String(url || "").trim();
  if (!u) return false;
  const urlWithoutParams = u.split("?")[0];
  const validExtensions = [".jpg", ".jpeg", ".png", ".gif", ".webp"];
  return validExtensions.some(ext => urlWithoutParams.toLowerCase().endsWith(ext));
}

function pickUserIdFromArg(arg) {
  const s = String(arg || "").trim();
  if (!s) return null;
  const mentionMatch = s.match(/^<@!?(?<id>\d{17,20})>$/);
  if (mentionMatch?.groups?.id) return mentionMatch.groups.id;
  const idMatch = s.match(/^\d{17,20}$/);
  return idMatch ? idMatch[0] : null;
}

function pickChannelIdFromArg(arg) {
  const s = String(arg || "").trim();
  if (!s) return null;
  const mentionMatch = s.match(/^<#(?<id>\d{17,20})>$/);
  if (mentionMatch?.groups?.id) return mentionMatch.groups.id;
  const idMatch = s.match(/^\d{17,20}$/);
  return idMatch ? idMatch[0] : null;
}

function getProfilePrefs(guildId, userId) {
  const base = general.get(`profile.custom.${guildId}.${userId}`) || {};
  return {
    bg: base.bg || null,
    accent: base.accent || (general.get("bot.cor") || "#00FFFF"),
    text: base.text || "#FFFFFF",
    panel: base.panel || "#141414",
    titulo: base.titulo || null,
    subtitulo: base.subtitulo || "Melhorzinho(a) do momento!"
  };
}

async function postV2(client, channelId, components) {
  await client.rest.post(Routes.channelMessages(channelId), {
    body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components }
  }).catch(() => null);
}

async function askUserInChannel(channel, authorId, prompt, timeoutMs = 60000, opts = {}) {
  const sent = await channel.send({ content: prompt }).catch(() => null);
  if (!sent) return null;
  const collected = await channel
    .awaitMessages({
      filter: (m) => m?.author?.id === authorId && !m.author.bot,
      max: 1,
      time: timeoutMs,
      errors: []
    })
    .catch(() => null);
  const msg = collected?.first?.() || null;
  if (opts?.deletePrompt) sent.delete().catch(() => null);
  if (opts?.deleteAnswer && msg) msg.delete().catch(() => null);
  return msg ? String(msg.content || "").trim() : null;
}

function buildNick(desiredName, cityId) {
  const name = String(desiredName || "").replace(/\|/g, "").trim();
  const cid = String(cityId || "").trim();
  const basePrefix = "[ M ] ";
  const suffix = ` | ${cid}`;
  const maxLen = 32;
  const available = Math.max(0, maxLen - basePrefix.length - suffix.length);
  const safeName = available > 0 ? name.slice(0, available).trim() : "";
  const finalName = safeName || "Membro";
  return `${basePrefix}${finalName}${suffix}`.slice(0, maxLen);
}

async function replyAndDeleteAfter(message, content, delayMs = 60000) {
  let replyMsg = null;
  try {
    replyMsg = await message.reply({ content });
  } catch (e) {
    try {
      replyMsg = await message.channel.send({ content: `${message.author} ${content}` });
    } catch (e2) {
    }
  }
  setTimeout(() => {
    message.delete().catch(() => null);
    replyMsg?.delete?.().catch(() => null);
  }, Math.max(1000, Number(delayMs) || 60000));
}

function getMonthStartMs(now = Date.now()) {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0).getTime();
}

module.exports = {
  name: "messageCreate",
  run: async (message, client) => {
    try {
      if (!message?.guild) return;
      if (!message?.content) return;
      if (message.author?.bot) return;

      const raw = String(message.content || "").trim();
      const lower = raw.toLowerCase();

      if (lower.startsWith("!addblack")) {
        const blCfg = general.get("blacklist") || {};
        const allowedRoles = Array.isArray(blCfg.roles_add) ? blCfg.roles_add : [];
        const hasPermission = isOwner(message.author.id) || message.member.roles.cache.some(r => allowedRoles.includes(r.id));

        if (!hasPermission) {
          return message.reply("`❌` Você não tem permissão para adicionar membros à Blacklist.").catch(() => null);
        }

        const { ActionRowBuilder, ButtonBuilder } = require("discord.js");
        // Remove a mensagem do staff para manter o chat limpo
        await message.delete().catch(() => null);

        // Enviamos um botão efêmero (que só o staff vê) para abrir o modal.
        // Como message.reply não suporta ephemeral, usamos um canal de interação 
        // ou apenas enviamos a mensagem e deletamos após um tempo, 
        // mas o ideal é que o staff use um comando de barra ou o bot responda com algo que possa ser ocultado.
        // No caso de comandos de prefixo, o bot enviará uma mensagem que o staff clica.
        
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("abrir_modal_blacklist")
            .setLabel("Abrir Formulário de Blacklist")
            .setStyle(1)
        );

        const reply = await message.channel.send({ 
          content: `${message.author}, clique no botão abaixo para preencher os dados da Blacklist:`,
          components: [row] 
        });

        // Opcional: deletar a mensagem do botão após 1 minuto para não poluir
        setTimeout(() => reply.delete().catch(() => null), 60000);
        return;
      }

      if (lower.startsWith("!remblack")) {
        const blCfg = general.get("blacklist") || {};
        const allowedRoles = Array.isArray(blCfg.roles_rem) ? blCfg.roles_rem : [];
        const hasPermission = isOwner(message.author.id) || message.member.roles.cache.some(r => allowedRoles.includes(r.id));

        if (!hasPermission) {
          return message.reply("`❌` Você não tem permissão para remover membros da Blacklist.").catch(() => null);
        }

        // Remove a mensagem do staff
        await message.delete().catch(() => null);

        const parts = raw.split(/\s+/).filter(Boolean);
        const id = parts[1];
        if (!id) {
          const reply = await message.channel.send("`❌` Informe o ID do Discord ou ID do Jogo para remover.");
          setTimeout(() => reply.delete().catch(() => null), 10000);
          return;
        }

        const bl = general.get("blacklist_global") || {};
        let removed = false;
        let targetDcId = null;

        if (bl[id]) {
          targetDcId = id;
          delete bl[id];
          removed = true;
        } else {
          for (const dcId in bl) {
            if (bl[dcId].id_jogo === id) {
              targetDcId = dcId;
              delete bl[dcId];
              removed = true;
              break;
            }
          }
        }

        if (removed) {
          general.set("blacklist_global", bl);

          // Enviar Log de Remoção
          const logTryId = general.get("blacklist.logs_try");
          if (logTryId) {
            const logChannel = client.channels.cache.get(logTryId) || await client.channels.fetch(logTryId).catch(() => null);
            if (logChannel) {
              const components = v2Card({
                title: "USUARIO REMOVIDO DA BLACK LIST",
                description: `O usuário <@${targetDcId}> foi removido da Blacklist Global.`,
                accentColor: "#00FF00",
                fields: [
                  { name: "USUÁRIO", value: `<@${targetDcId}> - \`${targetDcId}\`` },
                  { name: "EXECUTOR", value: `${message.author.username} / <@${message.author.id}>` }
                ]
              });
              await postV2(client, logTryId, components).catch(() => null);
            }
          }

          const reply = await message.channel.send("`<:certob:1492079602338762853>` Usuário removido da Blacklist com sucesso.");
          setTimeout(() => reply.delete().catch(() => null), 10000);
          return;
        } else {
          const reply = await message.channel.send("`❌` Usuário não encontrado na Blacklist.");
          setTimeout(() => reply.delete().catch(() => null), 10000);
          return;
        }
      }

      if (lower.startsWith("!sugestao") || lower.startsWith("!sugerir")) {
        return message.reply({ content: "Envio de sugestões agora é pelo `/panel` → **Enviar Sugestões** (painel V2 com botão)." }).catch(() => null);
      }

      if (lower.startsWith("!addrec")) {
        if (!isOwner(message.author.id)) {
          return replyAndDeleteAfter(message, "❌ Apenas o dono do bot pode usar `!addrec`.", 60000);
        }
        message.delete().catch(() => null);
        const parts = raw.split(/\s+/).filter(Boolean);
        const targetId = pickUserIdFromArg(parts[1] || "") || message.mentions?.users?.first?.()?.id || null;
        const amountRaw = parts[2] || "";
        const amountNum = Number(String(amountRaw).replace(",", "."));
        if (!targetId || !Number.isFinite(amountNum)) {
          const sent = await message.channel.send({ content: "❌ Use: `!addrec <id/@user> <quantidade>`" }).catch(() => null);
          if (sent) setTimeout(() => sent.delete().catch(() => null), 60000);
          return;
        }
        const amount = Math.trunc(amountNum);
        if (!Number.isFinite(amount) || amount <= 0) {
          const sent = await message.channel.send({ content: "❌ Quantidade inválida." }).catch(() => null);
          if (sent) setTimeout(() => sent.delete().catch(() => null), 60000);
          return;
        }

        const guildId = message.guild.id;
        const key = `rec.${guildId}.${targetId}`;
        const current = Number(general.get(key)) || 0;
        const next = Math.max(0, current + amount);
        general.set(key, next);

        const cfg = await ensureSetPainelRankPeriod(client, guildId);
        const counts = (cfg.counts && typeof cfg.counts === "object") ? { ...cfg.counts } : {};
        const prevSet = Number(counts[targetId]) || 0;
        const nextSet = Math.max(0, prevSet + amount);
        counts[targetId] = nextSet;
        general.set(`setpainelrank.${guildId}`, { ...cfg, counts });

        await message.channel.send({
          content: `<:certob:1492079602338762853> Setagens (rank) atualizado para <@${targetId}>: \`+${amount}\` (agora \`${nextSet}\`)`
        }).catch(() => null);
        return;
      }

      if (lower.startsWith("!remrec")) {
        if (!isOwner(message.author.id)) {
          return replyAndDeleteAfter(message, "❌ Apenas o dono do bot pode usar `!remrec`.", 60000);
        }
        message.delete().catch(() => null);
        const parts = raw.split(/\s+/).filter(Boolean);
        const targetId = pickUserIdFromArg(parts[1] || "") || message.mentions?.users?.first?.()?.id || null;
        const amountRaw = parts[2] || "";
        const amountNum = Number(String(amountRaw).replace(",", "."));
        if (!targetId || !Number.isFinite(amountNum)) {
          const sent = await message.channel.send({ content: "❌ Use: `!remrec <id/@user> <quantidade>`" }).catch(() => null);
          if (sent) setTimeout(() => sent.delete().catch(() => null), 60000);
          return;
        }
        const amount = Math.trunc(amountNum);
        if (!Number.isFinite(amount) || amount <= 0) {
          const sent = await message.channel.send({ content: "❌ Quantidade inválida." }).catch(() => null);
          if (sent) setTimeout(() => sent.delete().catch(() => null), 60000);
          return;
        }

        const guildId = message.guild.id;
        const key = `rec.${guildId}.${targetId}`;
        const current = Number(general.get(key)) || 0;
        const next = Math.max(0, current - amount);
        general.set(key, next);

        const cfg = await ensureSetPainelRankPeriod(client, guildId);
        const counts = (cfg.counts && typeof cfg.counts === "object") ? { ...cfg.counts } : {};
        const prevSet = Number(counts[targetId]) || 0;
        const nextSet = Math.max(0, prevSet - amount);
        counts[targetId] = nextSet;
        general.set(`setpainelrank.${guildId}`, { ...cfg, counts });

        await message.channel.send({
          content: `<:certob:1492079602338762853> Setagens (rank) atualizado para <@${targetId}>: \`-${amount}\` (agora \`${nextSet}\`)`
        }).catch(() => null);
        return;
      }

      if (lower.startsWith("!set ") || lower === "!set") {
        return message.reply({ content: "<a:X_:1138761844488671305> Use o comando `!setbanco <id_do_player>`." })
          .then(m => setTimeout(() => m.delete().catch(() => null), 8000))
          .catch(() => null);
      }

      if (lower.startsWith("!setbanco")) {
        if (!isOwner(message.author.id)) {
          return message.reply({ content: "<a:X_:1138761844488671305> Apenas o dono do bot pode usar `!setbanco`." })
            .then(m => setTimeout(() => m.delete().catch(() => null), 8000))
            .catch(() => null);
        }
        const parts = raw.split(/\s+/).filter(Boolean);
        const targetId = pickUserIdFromArg(parts[1] || "") || message.mentions?.users?.first?.()?.id || null;
        if (!targetId) {
          return message.reply({ content: "Use: `!setbanco <id_do_player>`" })
            .then(m => setTimeout(() => m.delete().catch(() => null), 8000))
            .catch(() => null);
        }
        const member = message.guild.members.cache.get(targetId) || await message.guild.members.fetch(targetId).catch(() => null);
        if (!member) {
          return message.reply({ content: "<a:X_:1138761844488671305> Não encontrei esse player no servidor." })
            .then(m => setTimeout(() => m.delete().catch(() => null), 8000))
            .catch(() => null);
        }

        message.delete().catch(() => null);

        const nome = await askUserInChannel(message.channel, message.author.id, "Digite o **nome** do player:", 60000, { deletePrompt: true, deleteAnswer: true });
        if (!nome) {
          return message.channel.send({ content: "<a:X_:1138761844488671305> Tempo esgotado. Use `!setbanco` novamente." })
            .then(m => setTimeout(() => m.delete().catch(() => null), 8000))
            .catch(() => null);
        }

        const cidadeIdRaw = await askUserInChannel(message.channel, message.author.id, "Digite o **ID na cidade** do player:", 60000, { deletePrompt: true, deleteAnswer: true });
        if (!cidadeIdRaw) {
          return message.channel.send({ content: "<a:X_:1138761844488671305> Tempo esgotado. Use `!setbanco` novamente." })
            .then(m => setTimeout(() => m.delete().catch(() => null), 8000))
            .catch(() => null);
        }
        const cidadeMatch = cidadeIdRaw.match(/\d{1,15}/);
        const cidadeId = cidadeMatch ? cidadeMatch[0] : null;
        if (!cidadeId) {
          return message.channel.send({ content: "<a:X_:1138761844488671305> ID da cidade inválido." })
            .then(m => setTimeout(() => m.delete().catch(() => null), 8000))
            .catch(() => null);
        }

        general.set(`setagem.users.${targetId}`, { nome, id: cidadeId });
        trackStat("setagem");

        const roleId = general.get("setagem.roleId") || null;
        const apelido = buildNick(nome, cidadeId);
        await member.setNickname(apelido, "Setagem via !setbanco").catch(() => null);
        if (roleId && message.guild.roles.cache.has(roleId)) {
          await member.roles.add(roleId).catch(() => null);
        }

        const logsId = general.get("setagem.logs_channel_id") || null;
        const logsCh = logsId ? (message.guild.channels.cache.get(logsId) || await message.guild.channels.fetch(logsId).catch(() => null)) : null;
        if (logsCh?.isTextBased?.()) {
          const cor = general.get("bot.cor") || "#00FFFF";
          const bannerUrl =
            general.get("setagem.aparencia.banner") ||
            general.get("ticket.aparencia.banner") ||
            null;
          const miniaturaUrl =
            general.get("setagem.aparencia.miniatura") ||
            general.get("ticket.aparencia.miniatura") ||
            null;

          const components = v2Card({
            title: `${message.guild.name} - Logs de Setagem`,
            description: "-# Setagem salva no banco via `!setbanco`.",
            accentColor: cor,
            thumbnailUrl: miniaturaUrl || null,
            defaultThumbnailUrl: null,
            bannerUrl: bannerUrl || null,
            bannerPosition: "below",
            fields: [
              { name: "Origem", value: "`!setbanco`" },
              { name: "Player", value: `<@${targetId}> ⬢ \`${targetId}\`` },
              { name: "Nome", value: `${nome}` },
              { name: "ID na cidade", value: `\`${cidadeId}\`` },
              { name: "Setado por", value: `<@${message.author.id}> ⬢ \`${message.author.id}\`` },
              { name: "Horário", value: `<t:${Math.floor(Date.now() / 1000)}:F>` }
            ],
            titleDivider: true
          });

          await postV2(client, logsCh.id, components).catch(() => null);
        }

        const doneText = `<:certob:1492079602338762853> Setagem concluída e salva no banco para <@${targetId}>: **${nome}** | \`${cidadeId}\``;
        return message.channel.send({ content: doneText }).catch(() => null);
      }

      if (lower.startsWith("!nick")) {
        const desired = raw.replace(/^!nick\b/i, "").trim();
        const guildIdPerm = message.guild.id;
        const bypassRolesRaw = general.get(`nickcmd.${guildIdPerm}.roles`) || [];
        const channelsRaw = general.get(`nickcmd.${guildIdPerm}.channels`) || [];
        const bypassRoles = Array.isArray(bypassRolesRaw) ? bypassRolesRaw : [bypassRolesRaw].filter(Boolean);
        const allowedChannels = Array.isArray(channelsRaw) ? channelsRaw : [channelsRaw].filter(Boolean);
        if (!isOwner(message.author.id)) {
          const memberPerm = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
          const hasBypassRole = !!(memberPerm?.roles?.cache && bypassRoles.some(r => memberPerm.roles.cache.has(r)));
          const channelAllowed = !allowedChannels.length || allowedChannels.includes(message.channel.id);
          if (!hasBypassRole && !channelAllowed) {
            return replyAndDeleteAfter(message, "❌ Você não pode usar o comando `!nick` neste canal.", 60000);
          }
        }

        const data = general.get(`setagem.users.${message.author.id}`) || null;
        const cidadeId = data?.id ? String(data.id).trim() : null;
        if (!cidadeId) {
          return message.reply({ content: "<a:X_:1138761844488671305> Seu ID não está salvo no sistema. Abra um ticket de setagem para resolver." }).catch(() => null);
        }
        const nome = desired || data.nome || message.member?.displayName || message.author.username;
        if (desired) {
          general.set(`setagem.users.${message.author.id}`, { nome, id: cidadeId });
        }
        const novoNick = buildNick(nome, cidadeId);
        const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
        if (!member) return replyAndDeleteAfter(message, "❌ Não consegui pegar seu usuário no servidor.", 60000);
        const me = message.guild.members.me || await message.guild.members.fetchMe().catch(() => null);
        if (!me?.permissions?.has?.("ManageNicknames")) {
          return replyAndDeleteAfter(message, "❌ Eu não tenho permissão para alterar apelidos (Manage Nicknames).", 60000);
        }
        const canEdit = me.roles?.highest && member.roles?.highest ? me.roles.highest.position > member.roles.highest.position : true;
        if (!canEdit) {
          return replyAndDeleteAfter(message, "❌ Não consigo alterar seu nick por causa da hierarquia de cargos.", 60000);
        }
        const ok = await member.setNickname(novoNick, "Sistema !nick").catch(() => null);
        if (!ok) {
          return replyAndDeleteAfter(message, "❌ Não consegui alterar seu nick. Verifique permissões/hierarquia.", 60000);
        }
        const logChId = general.get(`nickcmd.${message.guild.id}.logs`) || null;
        if (logChId) {
          const logCh = message.guild.channels.cache.get(logChId) || await message.guild.channels.fetch(logChId).catch(() => null);
          if (logCh?.isTextBased?.()) {
            const cor = general.get("bot.cor") || "#00FFFF";
            const components = v2Card({
              title: "📌 Uso do comando !nick",
              description: "-# Registro automático de uso do prefix.",
              accentColor: cor,
              thumbnailUrl: message.author.displayAvatarURL?.({ dynamic: true, size: 256 }) || null,
              defaultThumbnailUrl: null,
              fields: [
                { name: "Player", value: `${message.author} ⬢ \`${message.author.id}\`` },
                { name: "Canal", value: `<#${message.channel.id}>` },
                { name: "Novo nick", value: `\`${novoNick}\`` },
                { name: "Horário", value: `<t:${Math.floor(Date.now() / 1000)}:F>` }
              ],
              titleDivider: true
            });
            await postV2(client, logCh.id, components).catch(() => null);
          }
        }
        return message.reply({ content: `<:certob:1492079602338762853> Nick atualizado para: \`${novoNick}\`` }).catch(() => null);
      }

      if (!lower.startsWith("!p")) return;

      const guildIdPerm = message.guild.id;
      const bypassRolesRaw = general.get(`profilecmd.${guildIdPerm}.roles`) || [];
      const channelsRaw = general.get(`profilecmd.${guildIdPerm}.channels`) || [];
      const bypassRoles = Array.isArray(bypassRolesRaw) ? bypassRolesRaw : [bypassRolesRaw].filter(Boolean);
      const allowedChannels = Array.isArray(channelsRaw) ? channelsRaw : [channelsRaw].filter(Boolean);
      if (!isOwner(message.author.id)) {
        const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
        const hasBypassRole = !!(member?.roles?.cache && bypassRoles.some(r => member.roles.cache.has(r)));
        const channelAllowed = !allowedChannels.length || allowedChannels.includes(message.channel.id);
        if (!hasBypassRole && !channelAllowed) {
          return replyAndDeleteAfter(message, "❌ Você não pode usar o comando `!p` neste canal.", 60000);
        }
      }

      const parts = raw.split(/\s+/).filter(Boolean);
      const sub = (parts[1] || "").toLowerCase();

      const maybeLogProfile = async () => {
        const logChId = general.get(`profilecmd.${message.guild.id}.logs`) || null;
        if (!logChId) return;
        const logCh = message.guild.channels.cache.get(logChId) || await message.guild.channels.fetch(logChId).catch(() => null);
        if (!logCh?.isTextBased?.()) return;
        const cor = general.get("bot.cor") || "#00FFFF";
        const components = v2Card({
          title: "📌 Uso do comando !p",
          description: "-# Registro automático de uso do prefix.",
          accentColor: cor,
          thumbnailUrl: message.author.displayAvatarURL?.({ dynamic: true, size: 256 }) || null,
          defaultThumbnailUrl: null,
          fields: [
            { name: "Player", value: `${message.author} ⬢ \`${message.author.id}\`` },
            { name: "Canal", value: `<#${message.channel.id}>` },
            { name: "Horário", value: `<t:${Math.floor(Date.now() / 1000)}:F>` }
          ],
          titleDivider: true
        });
        await postV2(client, logCh.id, components).catch(() => null);
      };
      maybeLogProfile().catch(() => null);

      if (sub === "bg" || sub === "imagem" || sub === "img" || sub === "fundo") {
        const argUrl = parts.slice(2).join(" ").trim();
        const attachmentUrl = message.attachments?.first?.()?.url || null;
        const url = argUrl || attachmentUrl || "";

        if (!url) {
          const atual = general.get(`profile.bg.${message.guild.id}.${message.author.id}`) || null;
          return message.reply({ content: atual ? `Imagem atual: ${atual}` : "Nenhuma imagem configurada. Use: `!p bg <url>` ou envie uma imagem junto." }).catch(() => null);
        }

        if (["remover", "reset", "resetar", "off"].includes(url.toLowerCase())) {
          general.delete(`profile.bg.${message.guild.id}.${message.author.id}`);
          return message.reply({ content: "<:certob:1492079602338762853> Imagem removida." }).catch(() => null);
        }

        if (!isValidImageUrl(url)) {
          return message.reply({ content: "<a:X_:1138761844488671305> URL inválida de imagem. Use .png/.jpg/.gif/.webp" }).catch(() => null);
        }

        general.set(`profile.bg.${message.guild.id}.${message.author.id}`, url);
        return message.reply({ content: "<:certob:1492079602338762853> Imagem atualizada." }).catch(() => null);
      }

      const validSubs = new Set(["bg", "imagem", "img", "fundo"]);
      const mentionedUser = message.mentions?.users?.first?.() || null;
      const argUserId = parts[1] ? pickUserIdFromArg(parts[1]) : null;
      if (parts[1] && !mentionedUser && !argUserId && !validSubs.has(sub)) {
        return message.reply({ content: "❌ Uso: `!p` | `!p @user` | `!p <id>` | `!p bg <url>`" }).catch(() => null);
      }
      const fetchedUser = (!mentionedUser && argUserId)
        ? await client.users.fetch(argUserId).catch(() => null)
        : null;
      const targetUser = mentionedUser || fetchedUser || message.author;

      const guildId = message.guild.id;
      const targetId = targetUser.id;
      const member = message.guild.members.cache.get(targetId) || await message.guild.members.fetch(targetId).catch(() => null);
      const displayName = member?.displayName || targetUser.username;

      const prefs = getProfilePrefs(guildId, targetId);
      const bgUrl = prefs.bg || general.get(`profile.bg.${guildId}.${targetId}`) || general.get("ticket.aparencia.banner") || null;
      const callMs = Number(general.get(`callrank.${guildId}.totals.${targetId}`)) || 0;
      const setPainelCount = Number(general.get(`setpainelrank.${guildId}.counts.${targetId}`)) || 0;

      const components = [];

      let image = null;
      try {
        const { renderProfileCard } = require("../../Functions/profileCard");
        image = await renderProfileCard({
          username: prefs.titulo || displayName,
          subtitle: prefs.subtitulo || "",
          avatarUrl: targetUser.displayAvatarURL?.({ extension: "png", size: 256 }) || null,
          backgroundUrl: bgUrl,
          accentColor: prefs.accent,
          textColor: prefs.text,
          panelColor: prefs.panel,
          callDurationText: formatDuration(callMs),
          setPainelCount
        }).catch(() => null);
      } catch {}

      if (image) {
        await message.reply({
          files: [{ attachment: image, name: `perfil-${targetId}.png` }],
          components
        }).catch(() => null);
        return;
      }

      const rawAccent = String(prefs.accent || general.get("bot.cor") || "").trim();
      const hex = rawAccent.startsWith("#") ? rawAccent.slice(1) : rawAccent;
      const accentInt = /^[0-9a-fA-F]{6}$/.test(hex) ? parseInt(hex, 16) : 0x8A2BE2;

      const avatarUrl = targetUser.displayAvatarURL?.({ dynamic: true, size: 256 }) || null;
      const header = avatarUrl
        ? { type: 9, accessory: { type: 11, media: { url: avatarUrl } }, components: [{ type: 10, content: `## ${displayName}` }] }
        : { type: 10, content: `## ${displayName}` };

      const perfilV2 = [
        {
          type: 17,
          accent_color: accentInt,
          components: [
            header,
            { type: 14, divider: true, spacing: 1 },
            { type: 10, content: `<:8005spotifyqueueadd:1514439892183158926> QUANTIDADE DE SETAGEM: \`${setPainelCount}\`` },
            { type: 14, divider: true, spacing: 1 },
            { type: 10, content: `⏱️ QUANTIDADE DE HORAS: \`${formatDuration(callMs)}\`` },
            { type: 14, divider: true, spacing: 1 },
            { type: 10, content: `-# ${message.guild.name}` }
          ]
        }
      ];

      await postV2(client, message.channel.id, perfilV2);
    } catch {
      return;
    }
  }
};
