const { ApplicationCommandType, ActionRowBuilder, ButtonBuilder } = require("discord.js");
const { general } = require("../DataBaseJson");
const { v2Card, v2MessageFlags, respondInteractionV2 } = require("./uiV2");

async function config(interaction, client) {
  const status = general.get("ticket.status") || false;
  const cor = general.get("ticket_elite.aparencia.cor") || (general.get("bot.cor") || "#00FFFF");

  const card = v2Card({
    title: `${interaction.guild.name} - Gerenciamento Inicial`,
    description: `Olá ${interaction.user}, seja bem-vindo ao Painel de Gerenciamento do seu Ticket. Explore as opções abaixo e utilize os botões para personalizar as configurações de acordo com suas necessidades.`,
    accentColor: cor,
    thumbnailUrl: null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    fields: [
      { name: "Sistema", value: `${status ? '\`🟢 Online\`' : '\`🔴 Offline\`'}` },
      { name: "Ping", value: `\`${client.ws.ping} ms\`` },
      { name: "Uptime", value: `<t:${Math.floor(Date.now() / 1000)}:R>` }
    ]
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("personalizarbot")
      .setLabel("Personalizar")
      .setEmoji("🎨")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("statusticket")
      .setLabel(status ? 'Online' : 'Offline')
      .setEmoji(status ? "1236021048470933575" : "1236021106662707251")
      .setStyle(status ? 3 : 4),
    new ButtonBuilder()
      .setCustomId("ticketconfig2024")
      .setLabel("Gerenciamento Ticket")
      .setEmoji("1246953149009367173")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("gerenciarpainelElite")
      .setLabel("Painel Elite")
      .setEmoji("1294425656796381219")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("config_setagem")
      .setLabel("Setagem")
      .setEmoji("🪪")
      .setStyle(1),
    
  );

  const rowSet = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("open_set_menu")
      .setLabel("Set")
      .setEmoji("<:addmembro:1492071610931347588>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("config_hierarquia")
      .setLabel("Hierarquia")
      .setEmoji("<:12920member:1307090969677533286>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("protecao")
      .setLabel("Proteção")
      .setEmoji("<:userprotection:1423045424125575329>")
      .setStyle(1)
    ,
    new ButtonBuilder()
      .setCustomId("config_ausencia")
      .setLabel("Ausência")
      .setEmoji("<:hourglass:1423778275943256206>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("auto_msg_config")
      .setLabel("Mensagens Auto")
      .setEmoji("<:robo2:1424614987644801045>")
      .setStyle(1)
  );
  const rowSet2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("config_callrank")
      .setLabel("Config Call")
      .setEmoji("📞")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("config_setpainelrank")
      .setLabel("Rank Setagem")
      .setEmoji("🎫")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("config_sugestoes")
      .setLabel("Enviar Sugestões")
      .setEmoji("💡")
      .setStyle(1)
    ,
    new ButtonBuilder()
      .setCustomId("config_prefix")
      .setLabel("Prefix")
      .setEmoji("🔧")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("config_blacklist")
      .setLabel("Blacklist")
      .setEmoji("🚫")
      .setStyle(1)
  );
  const rowSet3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("toggle_ui_v2")
      .setLabel((general.get("ui.v2") === true) ? "UI V2: ON" : "UI V2: OFF")
      .setEmoji("🧩")
      .setStyle((general.get("ui.v2") === true) ? 3 : 2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON(), rowSet.toJSON(), rowSet2.toJSON(), rowSet3.toJSON()], ephemeral: true, mode: "reply" });
}

async function configCallRank(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const guildId = interaction.guild.id;
  const cfg = general.get(`callrank.${guildId}`) || {};
  const ignored = Array.isArray(cfg.ignored_voice_channel_ids) ? cfg.ignored_voice_channel_ids.filter(Boolean) : [];
  const intervalMsRaw = Number(cfg.interval_ms);
  const intervalMs = Number.isFinite(intervalMsRaw) && intervalMsRaw >= 60 * 1000 ? intervalMsRaw : 10 * 60 * 1000;
  const intervalMin = Math.max(1, Math.round(intervalMs / 60000));

  const card = v2Card({
    title: `${interaction.guild.name} - Config Call`,
    description: "-# Sistema para contar horas em call e gerar rank Top 10.",
    accentColor: cor,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    fields: [
      { name: "Canal do Rank", value: cfg.rank_channel_id ? `<#${cfg.rank_channel_id}>` : "`🔴 Não configurado`" },
      { name: "Canal de Logs", value: cfg.logs_channel_id ? `<#${cfg.logs_channel_id}>` : "`🔴 Não configurado`" },
      { name: "Atualização do Rank", value: `\`${intervalMin} min\`` },
      { name: "Canais ignorados", value: ignored.length ? `\`x${ignored.length}\`` : "`Nenhum`" }
    ],
    titleDivider: true
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("callrank_set_rank_channel").setLabel("Definir Canal do Rank").setEmoji("🏆").setStyle(1),
    new ButtonBuilder().setCustomId("callrank_set_logs_channel").setLabel("Definir Canal de Logs").setEmoji("🧾").setStyle(1),
    new ButtonBuilder().setCustomId("callrank_set_interval").setLabel("Definir Atualização").setEmoji("⏱️").setStyle(1),
    new ButtonBuilder().setCustomId("callrank_set_ignored_channels").setLabel("Ignorar Canais").setEmoji("🚫").setStyle(2),
    new ButtonBuilder().setCustomId("callrank_clear_ignored_channels").setLabel("Limpar").setEmoji("🧹").setStyle(2)
  );
  const rowActions = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("callrank_update_now").setLabel("Atualizar Rank Agora").setEmoji("🔄").setStyle(3),
    new ButtonBuilder().setCustomId("callrank_reset_month").setLabel("Resetar Rank (Zerar Geral)").setEmoji("🗑️").setStyle(4),
    new ButtonBuilder().setCustomId("callrank_adjust").setLabel("ADD/REM").setEmoji("➕").setStyle(1)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("callrank_back").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON(), rowActions.toJSON(), row2.toJSON()], ephemeral: true, mode: "update" });
}

async function configSetPainelRank(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const guildId = interaction.guild.id;
  const cfg = general.get(`setpainelrank.${guildId}`) || {};
  const intervalMsRaw = Number(cfg.interval_ms);
  const intervalMs = Number.isFinite(intervalMsRaw) && intervalMsRaw >= 60 * 1000 ? intervalMsRaw : 10 * 60 * 1000;
  const intervalMin = Math.max(1, Math.round(intervalMs / 60000));

  const card = v2Card({
    title: `${interaction.guild.name} - Rank SetPainel`,
    description: "-# Rank de quem mais fez setagem.",
    accentColor: cor,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    fields: [
      { name: "Canal do Rank", value: cfg.rank_channel_id ? `<#${cfg.rank_channel_id}>` : "`🔴 Não configurado`" },
      { name: "Atualização do Rank", value: `\`${intervalMin} min\`` }
    ],
    titleDivider: true
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("setpainelrank_set_rank_channel").setLabel("Definir Canal do Rank").setEmoji("🏆").setStyle(1),
    new ButtonBuilder().setCustomId("setpainelrank_set_interval").setLabel("Definir Atualização").setEmoji("⏱️").setStyle(1),
    new ButtonBuilder().setCustomId("setpainelrank_update_now").setLabel("Atualizar Rank Agora").setEmoji("🔄").setStyle(3)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("setpainelrank_reset").setLabel("Resetar Rank (Zerar Geral)").setEmoji("🗑️").setStyle(4),
    new ButtonBuilder().setCustomId("setpainelrank_back").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON(), row2.toJSON()], ephemeral: true, mode: "update" });
}

async function configSugestoes(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const guildId = interaction.guild.id;
  const oldChannelId =
    general.get(`sugestoes.${guildId}.channelId`) ||
    general.get("sugestoes.channelId") ||
    null;
  const currentPanelChannelId = general.get(`sugestoes.${guildId}.panelChannelId`) || null;
  const currentTargetChannelId = general.get(`sugestoes.${guildId}.targetChannelId`) || null;
  const currentTargetGuildId = general.get(`sugestoes.${guildId}.targetGuildId`) || null;
  const panelChannelId = currentPanelChannelId || oldChannelId || null;
  const targetChannelId = currentTargetChannelId || oldChannelId || null;
  const targetGuildId = currentTargetGuildId || guildId;
  if (oldChannelId && (!currentPanelChannelId || !currentTargetChannelId)) {
    if (!currentPanelChannelId) general.set(`sugestoes.${guildId}.panelChannelId`, oldChannelId);
    if (!currentTargetChannelId) general.set(`sugestoes.${guildId}.targetChannelId`, oldChannelId);
    if (!currentTargetGuildId) general.set(`sugestoes.${guildId}.targetGuildId`, guildId);
  }
  const bannerUrl = general.get("ticket.aparencia.banner") || null;
  const miniaturaUrl = general.get("ticket.aparencia.miniatura") || null;
  const targetGuildLabel = targetGuildId && targetGuildId !== guildId
    ? `\`${targetGuildId}\``
    : `\`${guildId}\``;

  const card = v2Card({
    title: `${interaction.guild.name} - Enviar Sugestões`,
    description: "-# Configure o canal do painel e o canal onde as sugestões vão chegar.",
    accentColor: cor,
    thumbnailUrl: miniaturaUrl || null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    bannerUrl: bannerUrl || null,
    bannerPosition: "below",
    fields: [
      { name: "Canal do Painel", value: panelChannelId ? `<#${panelChannelId}>` : "`🔴 Não configurado`" },
      { name: "Servidor das Sugestões", value: targetGuildLabel },
      { name: "Canal das Sugestões", value: targetChannelId ? `<#${targetChannelId}>` : "`🔴 Não configurado`" }
    ],
    titleDivider: true
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("sugestoes_set_panel_channel").setLabel("Canal do Painel").setEmoji("📌").setStyle(1),
    new ButtonBuilder().setCustomId("sugestoes_set_target_channel").setLabel("Canal Sugestões").setEmoji("📨").setStyle(1),
    new ButtonBuilder().setCustomId("sugestoes_post_panel").setLabel("Postar Painel").setEmoji("1302021031866929224").setStyle(3),
    new ButtonBuilder().setCustomId("sugestoes_back").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
}

async function configPrefix(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const bannerUrl = general.get("ticket.aparencia.banner") || null;
  const miniaturaUrl = general.get("ticket.aparencia.miniatura") || null;

  const card = v2Card({
    title: `${interaction.guild.name} - Prefix`,
    description: "-# Gerencie permissões dos comandos prefixados.",
    accentColor: cor,
    thumbnailUrl: miniaturaUrl || null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    bannerUrl: bannerUrl || null,
    bannerPosition: "below",
    fields: [
      { name: "Comandos", value: "`!p` • `!nick`" }
    ],
    titleDivider: true
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("prefix_open_p").setLabel("!p").setEmoji("👤").setStyle(1),
    new ButtonBuilder().setCustomId("prefix_open_nick").setLabel("!nick").setEmoji("✏️").setStyle(1),
    new ButtonBuilder().setCustomId("prefix_back").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
}

async function configPrefixP(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const guildId = interaction.guild.id;
  const bannerUrl = general.get("ticket.aparencia.banner") || null;
  const miniaturaUrl = general.get("ticket.aparencia.miniatura") || null;
  const channels = general.get(`profilecmd.${guildId}.channels`) || [];
  const roles = general.get(`profilecmd.${guildId}.roles`) || [];
  const channelIds = Array.isArray(channels) ? channels : [channels].filter(Boolean);
  const roleIds = Array.isArray(roles) ? roles : [roles].filter(Boolean);

  const listPreview = (items, mapFn, max = 6) => {
    const arr = (Array.isArray(items) ? items : []).filter(Boolean);
    if (!arr.length) return "`Nenhum`";
    const head = arr.slice(0, max).map(mapFn);
    return arr.length > max ? `${head.join(" • ")} • +${arr.length - max}` : head.join(" • ");
  };

  const card = v2Card({
    title: `${interaction.guild.name} - Prefix • !p`,
    description: "-# Canais permitidos e cargos que podem usar em qualquer canal.",
    accentColor: cor,
    thumbnailUrl: miniaturaUrl || null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    bannerUrl: bannerUrl || null,
    bannerPosition: "below",
    fields: [
      { name: "Canais permitidos", value: channelIds.length ? listPreview(channelIds, id => `<#${id}>`) : "`Todos (sem restrição)`" },
      { name: "Cargos (bypass)", value: roleIds.length ? listPreview(roleIds, id => `<@&${id}>`) : "`Nenhum`" }
    ],
    titleDivider: true
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("prefix_p_channels").setLabel("Canais").setEmoji("📡").setStyle(1),
    new ButtonBuilder().setCustomId("prefix_p_roles").setLabel("Cargos").setEmoji("🛡️").setStyle(1),
    new ButtonBuilder().setCustomId("prefix_p_logs").setLabel("Logs").setEmoji("🧾").setStyle(1),
    new ButtonBuilder().setCustomId("prefix_back").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
}

async function configPrefixNick(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const guildId = interaction.guild.id;
  const bannerUrl = general.get("ticket.aparencia.banner") || null;
  const miniaturaUrl = general.get("ticket.aparencia.miniatura") || null;
  const channels = general.get(`nickcmd.${guildId}.channels`) || [];
  const roles = general.get(`nickcmd.${guildId}.roles`) || [];
  const channelIds = Array.isArray(channels) ? channels : [channels].filter(Boolean);
  const roleIds = Array.isArray(roles) ? roles : [roles].filter(Boolean);

  const listPreview = (items, mapFn, max = 6) => {
    const arr = (Array.isArray(items) ? items : []).filter(Boolean);
    if (!arr.length) return "`Nenhum`";
    const head = arr.slice(0, max).map(mapFn);
    return arr.length > max ? `${head.join(" • ")} • +${arr.length - max}` : head.join(" • ");
  };

  const card = v2Card({
    title: `${interaction.guild.name} - Prefix • !nick`,
    description: "-# Canais permitidos e cargos que podem usar em qualquer canal.",
    accentColor: cor,
    thumbnailUrl: miniaturaUrl || null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    bannerUrl: bannerUrl || null,
    bannerPosition: "below",
    fields: [
      { name: "Canais permitidos", value: channelIds.length ? listPreview(channelIds, id => `<#${id}>`) : "`Todos (sem restrição)`" },
      { name: "Cargos (bypass)", value: roleIds.length ? listPreview(roleIds, id => `<@&${id}>`) : "`Nenhum`" }
    ],
    titleDivider: true
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("prefix_nick_channels").setLabel("Canais").setEmoji("📡").setStyle(1),
    new ButtonBuilder().setCustomId("prefix_nick_roles").setLabel("Cargos").setEmoji("🛡️").setStyle(1),
    new ButtonBuilder().setCustomId("prefix_nick_logs").setLabel("Logs").setEmoji("🧾").setStyle(1),
    new ButtonBuilder().setCustomId("prefix_back").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
}

async function configuracoes(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const card = v2Card({
    title: `${interaction.guild.name} - Gerenciamento Canais/Logs`,
    description: `-# Painel de Gerenciamento de **Transcripts**`,
    accentColor: cor,
    thumbnailUrl: null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    fields: [
      { name: "Logs Transcripts", value: `${general.get("ticket.definicoes.logsstaff") ? `<#${general.get("ticket.definicoes.logsstaff")}>` : `\`🔴 Não configurado.\``}` }
    ]
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("alterarlogs")
      .setLabel("Logs Transcripts")
      .setEmoji("1302020493779402872")
      .setStyle(1)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("voltar00")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON(), row2.toJSON()], mode: "update" });
}

async function configticket(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const card = v2Card({
    title: `${interaction.guild.name} - Gerenciamento Estrutura`,
    description: `-# Configure a Estrutura do seu Ticket Abaixo`,
    accentColor: cor,
    thumbnailUrl: null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("configaparencia")
      .setLabel("Personalizar Embed")
      .setEmoji("1246953386797174835")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("configticket")
      .setLabel("Personalizar Categoria")
      .setEmoji("1246954897509847194")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("ticketcfg_menu")
      .setLabel("Configuração")
      .setEmoji("<:config:1492064799167877240>")
      .setStyle(2)
  );

  const rowPost = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("sincronizar")
      .setLabel("Sincronizar")
      .setEmoji("<:atthierarquia:1492065126508134451>")
      .setStyle(2)
      ,
    new ButtonBuilder()
      .setCustomId("postar")
      .setLabel("Postar")
      .setEmoji("1302021031866929224")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("voltar00")
      .setLabel("Voltar")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON(), rowPost.toJSON()], mode: "update" });
}

async function ticketConfigMenu(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const card = v2Card({
    title: `${interaction.guild.name} - Configuração (Ticket)`,
    description: `Ajuste opções do sistema de ticket.`,
    accentColor: cor,
    thumbnailUrl: null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("funcoesticket")
      .setLabel("Funções")
      .setEmoji("1297641727359979701")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("alterarcargostaff")
      .setLabel("Cargo Staff")
      .setEmoji("1246955036433453259")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("alterarcategoriaticket")
      .setLabel("Categoria Padrão")
      .setEmoji("1302019349296713769")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("alterarlogs")
      .setLabel("Transcripts")
      .setEmoji("1302020493779402872")
      .setStyle(1)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticketconfig2024")
      .setLabel("Voltar")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON(), row2.toJSON()], ephemeral: true, mode: "reply" });
  return;
}

async function aparencia(interaction, client) {
  const status = general.get("ticket.tipomsg") || false;
  const bannerUrl = general.get("ticket.aparencia.banner") || null;
  const miniaturaUrl = general.get("ticket.aparencia.miniatura") || null;
  const cor = general.get("bot.cor") || "#00FFFF";

  const fields = [];
  if (status) {
    fields.push(
      { name: "Mode Send", value: "\`🎨 Content\`" },
      { name: "Mensagem", value: `\`\`\`${general.get("ticket.aparencia.content") || "👋🏻 | Olá, utilize o botão abaixo para abrir um ticket"}\`\`\`` },
      { name: "Banner", value: bannerUrl ? `[Abrir Imagem](<${bannerUrl}>)` : "\`🔴 Não configurado.\`" }
    );
  } else {
    fields.push(
      { name: "Mode Send", value: "\`🎨 Embed\`" },
      { name: "Informações", value: `**Título:** \`${general.get("ticket.aparencia.titulo") || "Atendimento ao Membro"}\`\n**Descrição:** \`${general.get("ticket.aparencia.descricao") || "👋 Olá, utilize o botão abaixo para abrir um ticket"}\`\n**Color:** \`${general.get("ticket.aparencia.cor") || "#000000"}\`` },
      { name: "Imagens", value: `**Banner:** ${bannerUrl ? `[Abrir Imagem](<${bannerUrl}>)` : "\`🔴 Não configurado.\`"}\n**Miniatura:** ${miniaturaUrl ? `[Abrir Imagem](<${miniaturaUrl}>)` : "\`🔴 Não configurado.\`"}` }
    );
  }
  const card = v2Card({
    title: `${interaction.guild.name} - Personalizar`,
    description: `-# Bem-vindo ao painel de **Personalização**`,
    accentColor: cor,
    thumbnailUrl: miniaturaUrl || null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    bannerUrl: bannerUrl || null,
    bannerPosition: "below",
    fields
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("gerenciaraparencia")
      .setLabel("Personalizar Design")
      .setEmoji("1294425656796381219")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("gerenciatipo")
      .setLabel(status ? "Mode Content" : "Mode Embed")
      .setEmoji("1297641351164203120")
      .setStyle(3),
    new ButtonBuilder()
      .setCustomId("configbotao")
      .setLabel("Button Config")
      .setEmoji("1297641727359979701")
      .setStyle(1),
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticketconfig2024")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON(), row2.toJSON()], mode: "update" });
}

async function gerenciarpainelElite(interaction, client) {
  const statusabertura = general.get("ticket_elite.statusabertura") || false;
  const bannerUrl = general.get("ticket_elite.aparencia.banner") || null;
  const miniaturaUrl = general.get("ticket_elite.aparencia.miniatura") || null;
  const cor = general.get("bot.cor") || "#00FFFF";

  const staffCfg = general.get("ticket_elite.definicoes.cargostaff");
  const staffList = Array.isArray(staffCfg)
    ? staffCfg.filter(id => interaction.guild.roles.cache.has(id)).map(id => `<@&${id}>`).join(' • ')
    : (staffCfg ? `<@&${staffCfg}>` : null);

  const card = v2Card({
    title: `${interaction.guild.name} - Painel Elite`,
    description: `Gerencie o painel Elite e publique no canal desejado`,
    accentColor: cor,
    thumbnailUrl: miniaturaUrl || null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    bannerUrl: bannerUrl || null,
    bannerPosition: "below",
    fields: [
      { name: "Abertura", value: `\`${statusabertura ? "Tópico" : "Categoria"}\`` },
      { name: "Banner", value: bannerUrl ? `[Abrir Imagem](<${bannerUrl}>)` : "\`🔴 Não configurado.\`" },
      { name: "Miniatura", value: miniaturaUrl ? `[Abrir Imagem](<${miniaturaUrl}>)` : "\`🔴 Não configurado.\`" },
      { name: "Cargos Staff", value: staffList || "\`🔴 Não configurado.\`" }
    ]
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("aparencia_elite")
      .setLabel("Editar Design")
      .setEmoji("<:edit:1470268420305190924>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("elite_open_mode")
      .setLabel(statusabertura ? "Tópico" : "Categoria")
      .setEmoji(statusabertura ? "1302019349296713769" : "1302020493779402872")
      .setStyle(statusabertura ? 3 : 1),
    new ButtonBuilder()
      .setCustomId("elite_config_menu")
      .setLabel("Configuração")
      .setEmoji("<:config:1492064799167877240>")
      .setStyle(2)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("elite_sync_panel")
      .setLabel("Sincronizar")
      .setEmoji("<:atthierarquia:1492065126508134451>")
      .setStyle(2),
    new ButtonBuilder()
      .setCustomId("postar_painel_elite")
      .setLabel("Postar")
      .setEmoji("1302021031866929224")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("voltar00")
      .setLabel("Voltar")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON(), row2.toJSON()], mode: "update" });
}

async function eliteConfigMenu(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const card = v2Card({
    title: `${interaction.guild.name} - Configuração (Elite)`,
    description: `Configurações do painel Elite.`,
    accentColor: cor,
    thumbnailUrl: null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("editar_funcao_elite")
      .setLabel("Funções")
      .setEmoji("<:config:1492064799167877240>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("elite_set_staff_roles")
      .setLabel("Cargo Staff")
      .setEmoji("<:userprotection:1423045424125575329>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("elite_set_logs")
      .setLabel("Transcripts")
      .setEmoji("<:LogsDz7:1433365314426372157>")
      .setStyle(1)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("gerenciarpainelElite")
      .setLabel("Voltar")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON(), row2.toJSON()], ephemeral: true, mode: "reply" });
  return;
}
async function painelAusencia(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const apar = general.get("ausencia.aparencia") || {};
  const titulo = apar.titulo || `${interaction.guild.name} - Registro de Ausência`;
  const descricao = apar.descricao || `• Para registrar sua ausência basta clicar no botão abaixo e preencher com os dados que serão solicitados.\n\n⚠️ ATENÇÃO ⚠️\n• Lembre-se que preenchimentos incorretos podem levar à reprovação.`;
  const banner = apar.banner || null;
  const canalLogs = general.get("ausencia.logs") || null;
  const canalAprov = general.get("ausencia.approval_channel_id") || null;
  const card = v2Card({
    title: titulo,
    description: descricao,
    accentColor: cor,
    thumbnailUrl: null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    fields: [
      { name: "Canal de Logs", value: `${canalLogs ? `<#${canalLogs}>` : "\`🔴 Não configurado.\`"}` },
      { name: "Canal de Aprovação", value: `${canalAprov ? `<#${canalAprov}>` : "\`🔴 Não configurado.\`"}` },
      { name: "Banner", value: `${banner ? `[Abrir Imagem](<${banner}>)` : "\`🔴 Não configurado.\`"}` }
    ]
  });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ausencia_set_logs")
      .setLabel("Definir Canal de Logs")
      .setEmoji("<:LogsDz7:1433365314426372157>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("ausencia_set_approval")
      .setLabel("Canal Aprovação")
      .setEmoji("✅")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("ausencia_post_panel")
      .setLabel("Enviar Painel")
      .setEmoji("1302021031866929224")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("ausencia_edit_aparencia")
      .setLabel("Aparência")
      .setEmoji("🎨")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("voltar00")
      .setLabel("Voltar")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );
  await respondInteractionV2(interaction, { components: [...card, row.toJSON()], mode: "update" });
}

async function painelAutoMsg(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const lista = general.get("auto.mensagens") || [];
  const status = general.get("auto.status") || false;
  const comCanal = lista.filter(m => Array.isArray(m?.channels) && m.channels.length > 0).length;
  const card = v2Card({
    title: `${interaction.guild.name} - Mensagens Automáticas`,
    description: `Gerencie as mensagens automáticas que serão enviadas periodicamente.`,
    accentColor: cor,
    thumbnailUrl: null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    fields: [
      { name: "Status", value: `\`${status ? "🟢 Ativado" : "🔴 Desativado"}\`` },
      { name: "Mensagens", value: `\`x${lista.length}\`` },
      { name: "Com canal definido", value: `\`${comCanal}/${lista.length}\`` }
    ]
  });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("auto_msg_add").setLabel("Adicionar Mensagem").setEmoji("➕").setStyle(3),
    new ButtonBuilder().setCustomId("auto_msg_edit").setLabel("Editar Mensagem").setEmoji("<:edit:1470268420305190924>").setStyle(1),
    new ButtonBuilder().setCustomId("auto_msg_toggle").setLabel(status ? "Desativar" : "Ativar").setEmoji(status ? "⛔" : "<:certob:1492079602338762853>").setStyle(status ? 4 : 3),
    new ButtonBuilder().setCustomId("voltar00").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
  );
  await respondInteractionV2(interaction, { components: [...card, row.toJSON()], mode: "update" });
}
async function personalizar(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const card = v2Card({
    title: `${interaction.guild.name} - Personalização do Bot`,
    description: `Gerencie as informações básicas do bot.`,
    accentColor: cor,
    thumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true, size: 512 }) || null,
    fields: [
      { name: "Nome do Bot", value: `\`${client.user.username}\`` },
      { name: "Avatar", value: `[Abrir Imagem](<${client.user.displayAvatarURL({ dynamic: true, size: 1024 })}>)` },
      {
        name: "Banner do Painel",
        value: `${general.get("ticket.aparencia.banner") ? `[Abrir Imagem](<${general.get("ticket.aparencia.banner")}>)` : "\`🔴 Não configurado.\`"}\nHEX: \`${cor}\``
      }
    ]
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("alterarnomebot")
      .setLabel("Alterar Nome")
      .setEmoji("<:edit:1470268420305190924>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("alteraravatarbot")
      .setLabel("Foto de Perfil")
      .setEmoji("<:imgedit:1492064504899571803>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("alterarbannerpainel")
      .setLabel("Banner do Painel")
      .setEmoji("<:imgedit:1492064504899571803>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("alterarcorbot")
      .setLabel("Cor dos Embeds")
      .setEmoji("🎨")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("voltar00")
      .setLabel("Voltar")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "reply" });
}

function buildProtecaoPayload(guild) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const status = general.get("protecao.status") || false;
  const canalLogs = general.get("protecao.logs_channel");
  const roleGuardStatus = general.get("role_guard.status") || false;
  const regras = general.get("role_guard.rules") || {};
  const bypassRoles = general.get("role_guard.bypass_roles") || [];
  const bypassUsers = general.get("role_guard.bypass_users") || [];
  const logSetAll = general.get("role_guard.log_set_all") || false;
  const limitesCfg = general.get("protecao.limites") || {};
  const janelaMsCfg = Number(general.get("protecao.janela_ms"));
  const janelaMs = Number.isFinite(janelaMsCfg) && janelaMsCfg > 0 ? janelaMsCfg : 10 * 60 * 1000;
  const limiteChannelDelete = Number.isFinite(Number(limitesCfg.channelDelete)) ? Number(limitesCfg.channelDelete) : 3;
  const limiteBanKick = Number.isFinite(Number(limitesCfg.banKick)) ? Number(limitesCfg.banKick) : 3;
  const limiteRoleRemovals = Number.isFinite(Number(limitesCfg.roleRemovals)) ? Number(limitesCfg.roleRemovals) : 10;
  const punicaoCfg = String(general.get("protecao.punicao") || "roles");
  const punicaoLabel = punicaoCfg === "ban"
    ? "Banir"
    : (punicaoCfg === "kick" ? "Expulsar" : (punicaoCfg === "none" ? "Nenhuma" : "Remover cargos"));
  const cortar = (txt, max = 1024) => {
    const s = String(txt || "");
    return s.length > max ? `${s.slice(0, max - 3)}...` : s;
  };
  const formatRoleList = (ids) => {
    const arr = Array.isArray(ids) ? ids : [ids].filter(Boolean);
    return arr.length ? arr.map(id => `<@&${id}>`).join(" • ") : "`Nenhum`";
  };
  const formatUserList = (ids) => {
    const arr = Array.isArray(ids) ? ids : [ids].filter(Boolean);
    return arr.length ? arr.map(id => `<@${id}>`).join(" • ") : "`Nenhum`";
  };

  const grantorCount = regras && typeof regras === "object" ? Object.keys(regras).length : 0;
  const allowedCount = (() => {
    if (!regras || typeof regras !== "object") return 0;
    const all = new Set();
    for (const k of Object.keys(regras)) {
      const arr = regras?.[k]?.allowed || [];
      for (const id of (Array.isArray(arr) ? arr : [arr].filter(Boolean))) {
        if (id && id !== k) all.add(id);
      }
    }
    return all.size;
  })();

  const regrasField = (() => {
    if (!regras || typeof regras !== "object") return "`Nenhuma regra configurada`";
    const keys = Object.keys(regras);
    if (!keys.length) return "`Nenhuma regra configurada`";
    const lines = [];
    for (const cargoId of keys) {
      const allowed = regras?.[cargoId]?.allowed || [];
      const allowedArrRaw = Array.isArray(allowed) ? allowed : [allowed].filter(Boolean);
      const allowedArr = Array.from(new Set(allowedArrRaw.filter(id => id && id !== cargoId)));
      const allowedTxt = allowedArr.length ? allowedArr.map(id => `<@&${id}>`).join(" • ") : "`Nenhum`";
      lines.push(`• <@&${cargoId}>\n└ ${allowedTxt}`);
    }
    return cortar(lines.join("\n\n"), 1024);
  })();

  const bypassField = (() => {
    const rolesTxt = cortar(formatRoleList(bypassRoles), 800);
    const usersTxt = cortar(formatUserList(bypassUsers), 800);
    return cortar(`Cargos: ${rolesTxt}\nUsuários: ${usersTxt}`, 1024);
  })();

  const bypassRoleCount = Array.isArray(bypassRoles) ? bypassRoles.length : (bypassRoles ? 1 : 0);
  const bypassUserCount = Array.isArray(bypassUsers) ? bypassUsers.length : (bypassUsers ? 1 : 0);
  const limitesTxt = `Canais: \`${limiteChannelDelete}\`\nBan/Kick: \`${limiteBanKick}\`\nCargos removidos: \`${limiteRoleRemovals}\``;
  const janelaTxt = `\`${Math.round(janelaMs / 60000)} min\``;

  const card = v2Card({
    title: `${guild.name} - Proteção`,
    description: [
      `Gerencie o sistema de proteção do servidor.`,
      ``,
      `**Status:** \`${status ? "🟢 Online" : "🔴 Offline"}\``,
      `**Canal de Logs:** ${canalLogs ? `<#${canalLogs}>` : "\`🔴 Não configurado.\`"}`,
      `**Controle de Cargos:** \`${roleGuardStatus ? "🟢 Online" : "🔴 Offline"}\``,
      `**Log Setagem:** \`${logSetAll ? "🟢 Online" : "🔴 Offline"}\``,
      `**Janela:** ${janelaTxt}`,
      `**Punição:** \`${punicaoLabel}\``,
      `**Limites:**\n${limitesTxt}`,
      ``,
      `**Regras configuradas:** \`${grantorCount}\` | **Permitidos:** \`${allowedCount}\``,
      `**Bypass cargos:** \`${bypassRoleCount}\` | **Bypass usuários:** \`${bypassUserCount}\``,
      ``,
      `**Regras (prévia):**`,
      regrasField === "`Nenhuma regra configurada`" ? regrasField : cortar(regrasField, 800),
      ``,
      `**Bypass (prévia):**`,
      cortar(bypassField, 800),
      ``,
      `Use **Relatório** para ver tudo completo.`
    ].join("\n"),
    accentColor: cor,
    thumbnailUrl: guild.iconURL?.({ dynamic: true }) || null,
    fields: []
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("protecao_toggle")
      .setLabel(status ? "Desligar" : "Ligar")
      .setEmoji(status ? "1236021106662707251" : "1236021048470933575")
      .setStyle(status ? 4 : 3),
    new ButtonBuilder()
      .setCustomId("protecao_set_logs")
      .setLabel("Definir Logs")
      .setEmoji("1302020493779402872")
      .setStyle(1)
  );

  const rowProtecaoCfg = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("protecao_cfg_limites")
      .setLabel("Limites")
      .setEmoji("📊")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("protecao_cfg_janela")
      .setLabel("Janela")
      .setEmoji("<:relogio:1231105926975459349>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("protecao_cfg_punicao")
      .setLabel("Punição")
      .setEmoji("⚠️")
      .setStyle(1)
  );

  const rowCargos = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("role_guard_toggle")
      .setLabel(roleGuardStatus ? "Desligar Cargos" : "Ligar Cargos")
      .setEmoji(roleGuardStatus ? "1236021106662707251" : "1236021048470933575")
      .setStyle(roleGuardStatus ? 4 : 3),
    new ButtonBuilder()
      .setCustomId("role_guard_addcargo")
      .setLabel("Add Cargo")
      .setEmoji("➕")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("role_guard_editcargo")
      .setLabel("Editar Cargo")
      .setEmoji("<:edit:1470268420305190924>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("role_guard_removercargo")
      .setLabel("Remover Cargo")
      .setEmoji("➖")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("role_guard_set_bypass")
      .setLabel("Bypass")
      .setEmoji("🛂")
      .setStyle(1)
  );

  const rowLogsCargos = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("role_guard_toggle_log_set_all")
      .setLabel(logSetAll ? "Desligar Log Setagem" : "Ligar Log Setagem")
      .setEmoji("🧾")
      .setStyle(logSetAll ? 4 : 3)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("protecao_relatorio")
      .setLabel("Relatório")
      .setEmoji("📄")
      .setStyle(2),
    new ButtonBuilder()
      .setCustomId("voltar00")
      .setLabel("Voltar")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );

  return { content: null, embeds: [], components: [...card, row.toJSON(), rowProtecaoCfg.toJSON(), rowCargos.toJSON(), rowLogsCargos.toJSON(), row2.toJSON()] };
}

async function atualizarProtecaoPainel(client, guildId) {
  const ref = general.get("protecao.panel_message");
  if (!ref || !ref.guildId || !ref.channelId || !ref.messageId) return;
  if (guildId && ref.guildId !== guildId) return;

  const guild = client.guilds.cache.get(ref.guildId) || await client.guilds.fetch(ref.guildId).catch(() => null);
  if (!guild) return;
  const channel = await guild.channels.fetch(ref.channelId).catch(() => null);
  if (!channel || !channel.isTextBased?.()) return;
  const msg = await channel.messages.fetch(ref.messageId).catch(() => null);
  if (!msg) return;

  const payload = buildProtecaoPayload(guild);
  await msg.edit(payload).catch(() => null);
}

async function protecao(interaction, client) {
  if (interaction?.guild?.id && interaction?.channel?.id && interaction?.message?.id) {
    general.set("protecao.panel_message", {
      guildId: interaction.guild.id,
      channelId: interaction.channel.id,
      messageId: interaction.message.id
    });
  }
  const payload = buildProtecaoPayload(interaction.guild);
  await respondInteractionV2(interaction, { components: payload.components, ephemeral: true, mode: "reply" });
}

 

async function configBlacklist(interaction, client) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const status = general.get("blacklist.status") || false;
  const logAdd = general.get("blacklist.logs_add");
  const logTry = general.get("blacklist.logs_try");
  const rolesAdd = general.get("blacklist.roles_add") || [];
  const rolesRem = general.get("blacklist.roles_rem") || [];

  const formatList = (arr) => {
    const a = Array.isArray(arr) ? arr : [arr].filter(Boolean);
    return a.length ? a.map(id => `<@&${id}>`).join(" • ") : "`Nenhum definido`";
  };

  const card = v2Card({
    title: `${interaction.guild.name} - Configuração Blacklist`,
    description: "-# Sistema de banimento global (ID Jogo/DC) com remoção automática de cargos e bloqueio de tickets.",
    accentColor: cor,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    fields: [
      { name: "Status", value: status ? "`🟢 Ativado`" : "`🔴 Desativado`" },
      { name: "Logs (Adição)", value: logAdd ? `<#${logAdd}>` : "`🔴 Não configurado`" },
      { name: "Logs (Tentativas/Remoção)", value: logTry ? `<#${logTry}>` : "`🔴 Não configurado`" },
      { name: "Cargos que podem Adicionar", value: formatList(rolesAdd) },
      { name: "Cargos que podem Remover", value: formatList(rolesRem) }
    ],
    titleDivider: true
  });

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("blacklist_toggle")
      .setLabel(status ? "Desativar" : "Ativar")
      .setEmoji(status ? "1236021106662707251" : "1236021048470933575")
      .setStyle(status ? 4 : 3),
    new ButtonBuilder().setCustomId("blacklist_set_log_add").setLabel("Logs (Adição)").setEmoji("🧾").setStyle(1),
    new ButtonBuilder().setCustomId("blacklist_set_log_try").setLabel("Logs (Tentativa)").setEmoji("🛡️").setStyle(1)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("blacklist_set_roles_add").setLabel("Cargos (Add)").setEmoji("➕").setStyle(1),
    new ButtonBuilder().setCustomId("blacklist_set_roles_rem").setLabel("Cargos (Rem)").setEmoji("➖").setStyle(1),
    new ButtonBuilder().setCustomId("voltar00").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row1.toJSON(), row2.toJSON()], ephemeral: true, mode: "update" });
}

module.exports = {
  config,
  configuracoes,
  configticket,
  ticketConfigMenu,
  aparencia,
  personalizar,
  gerenciarpainelElite,
  eliteConfigMenu,
  protecao,
  atualizarProtecaoPainel,
  painelAusencia,
  painelAutoMsg,
  configCallRank,
  configSetPainelRank,
  configSugestoes,
  configPrefix,
  configPrefixP,
  configPrefixNick,
  configBlacklist
};
