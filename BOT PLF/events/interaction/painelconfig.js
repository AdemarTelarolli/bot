const { 
    ModalBuilder, 
    TextInputBuilder, 
    ActionRowBuilder, 
    TextInputStyle, 
    StringSelectMenuBuilder, 
    ButtonBuilder, 
    Routes,
    ChannelSelectMenuBuilder,
    RoleSelectMenuBuilder
} = require("discord.js");

const { general } = require("../../DataBaseJson");
const { trackStat } = require("../../Functions/stats");
const { atualizarHierarquia } = require("../../Functions/hierarquia");
const { buildTicketPanelV2, buildTicketSelectPanelV2, buildSingleButtonPanelV2, buildSimpleMenuV2, upsertV2MultiMessage, v2Card, v2MessageFlags, respondInteractionV2, sendDMV2 } = require("../../Functions/uiV2");
const { painelticket } = require("../../Functions/restante");
const { owner } = require("../../config.json");

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

function isValidImageUrl(url) {
    const u = String(url || "").trim();
    if (!u) return false;
    if (!u.startsWith("https://")) return false;
    const path = u.split("?")[0];
    const validExtensions = [".jpg", ".jpeg", ".png", ".gif", ".webp"];
    return validExtensions.some(ext => path.toLowerCase().endsWith(ext));
}

async function finalizeAusenciaReview(interaction, client, reqId, approved, motivoNegativa = null) {
    const data = general.get(`ausencia.requests.${reqId}`);
    if (!data) return { ok: false, error: "\`<a:X_:1138761844488671305> Solicitação não encontrada.\`" };

    data.status = approved ? "aprovada" : "recusada";
    data.reviewedBy = interaction.user.id;
    data.reviewedAt = Date.now();
    data.reviewReason = approved ? null : String(motivoNegativa || "").trim();
    general.set(`ausencia.requests.${reqId}`, data);

    const cor = general.get("bot.cor") || "#00FFFF";
    const statusTxt = approved ? "✅ APROVADA" : "❌ RECUSADA";
    const reviewFields = [
        { name: "STATUS", value: `${statusTxt}` },
        { name: "REVISADO POR", value: `${interaction.user} | \`${interaction.user.id}\`` },
        { name: "<:43565member:1514490006075342918> USUÁRIO", value: `<@${data.userId}> | \`${data.userId}\`` },
        { name: "<:identy:1492062520071032935>ID NA CIDADE", value: `\`${data.idCidade}\`` },
        { name: "<a:FARM_CALENDARIO_RED:1492062426995232879> INÍCIO", value: `\`${data.inicio}\`` },
        { name: "<:hourglass:1492062229049249804> RETORNO PREVISTO", value: `\`${data.retorno}\`` },
        { name: "<:luz:1492062351955071036>MOTIVO", value: `${data.motivo}` }
    ];
    if (!approved) {
        reviewFields.push({ name: "MOTIVO DA NEGATIVA", value: data.reviewReason || "\`Não informado\`" });
    }

    const components = v2Card({
        title: "<:renomearTicket:1492059118662582284> Solicitação de Ausência",
        accentColor: cor,
        thumbnailUrl: interaction.guild?.iconURL?.({ dynamic: true, size: 256 }) || null,
        defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
        fields: reviewFields,
        titleDivider: true
    });
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ausencia_aprovar_${reqId}`).setLabel("Aprovar").setStyle(3).setDisabled(true),
        new ButtonBuilder().setCustomId(`ausencia_recusar_${reqId}`).setLabel("Recusar").setStyle(4).setDisabled(true)
    );

    if (data.channelId && data.messageId) {
        await client.rest.patch(Routes.channelMessage(data.channelId, data.messageId), {
            body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components: [...components, row.toJSON()] }
        }).catch(() => null);
    }

    const logsId = general.get("ausencia.logs");
    if (logsId) {
        const logCh = client.channels.cache.get(logsId) || await client.channels.fetch(logsId).catch(() => null);
        if (logCh?.isTextBased?.()) {
            await client.rest.post(Routes.channelMessages(logCh.id), {
                body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components }
            }).catch(() => null);
        }
    }

    const dmDescription = approved
        ? [
            `Olá, <@${data.userId}>! Temos uma boa notícia: sua solicitação de ausência foi aprovada por <@${interaction.user.id}>. ✅`,
            "",
            `📅 Data de início: ${data.inicio}`,
            "",
            `🔄 Retorno previsto: ${data.retorno}`,
            "",
            "📝 Motivo:",
            `${data.motivo}`,
            "",
            "Desejamos um ótimo período de ausência. Qualquer dúvida, entre em contato com a equipe responsável."
        ].join("\n")
        : [
            `Olá, <@${data.userId}>. Informamos que sua solicitação de ausência foi negada por <@${interaction.user.id}>. ❌`,
            "",
            "📝 Motivo da negativa:",
            `${data.reviewReason || "Não informado."}`,
            "",
            "Caso tenha alguma dúvida ou deseje enviar uma nova solicitação com informações adicionais, entre em contato com a equipe responsável."
        ].join("\n");

    const dmComponents = v2Card({
        title: approved ? "🔔 Notificação de Ausência Aprovada" : "🔔 Notificação de Ausência Negada",
        description: dmDescription,
        accentColor: cor,
        thumbnailUrl: interaction.guild?.iconURL?.({ dynamic: true, size: 256 }) || null,
        defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
        titleDivider: true
    });
    await sendDMV2(client, data.userId, { components: dmComponents }).catch(() => null);

    return { ok: true, data };
}

const __swallowLogLimiter = new Map();
function getSafeEmoji(emojiStr) {
    if (!emojiStr) return undefined;
    const str = String(emojiStr).trim();
    if (/^<a?:\w+:\d+>$|^\p{Emoji}$/u.test(str)) return str;
    return undefined;
}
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
        await client.rest.post(Routes.channelMessages(ch.id), {
            body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components }
        }).catch(() => null);
    } catch (e) {
        console.error(`[${new Date().toISOString()}] reportSwallowedError falhou`, e);
    }
}

async function renderHierarquiaConfig(interaction, client, tipo) {
    const cfg = general.get(`hierarquia.${tipo}`) || {};
    let tituloDefault = "Hierarquia";
    if (tipo === "gerencia") tituloDefault = "Hierarquia Gerência";
    else if (tipo === "elite") tituloDefault = "Hierarquia Elite";
    else if (tipo === "call") tituloDefault = "Hierarquia Call";
    else if (tipo === "recrutamento") tituloDefault = "Hierarquia Recrutamento";
    else if (tipo === "feminina") tituloDefault = "Hierarquia Feminina";

    const titulo = cfg.titulo || tituloDefault.toUpperCase();
    const descricao = cfg.descricao || "Configure os cargos e gere a lista.";
    const roles = Array.isArray(cfg.roles) ? cfg.roles : [];
    const validRoles = roles.filter(id => interaction.guild.roles.cache.has(id));
    if (validRoles.length !== roles.length) {
        cfg.roles = validRoles;
        general.set(`hierarquia.${tipo}`, cfg);
    }
    const card = v2Card({
        title: `${interaction.guild.name} - ${tituloDefault}`,
        description: null,
        accentColor: general.get("bot.cor") || "#00FFFF",
        thumbnailUrl: null,
        defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
        fields: [
            { name: "Título", value: `\`${titulo}\`` },
            { name: "Descrição", value: `${descricao}` },
            { name: "Cargos Selecionados", value: (cfg.roles || []).length ? (cfg.roles || []).map(id => `<@&${id}>`).join(' • ') : "\`Nenhum\`" }
        ]
    });

    const prefix =
        tipo === "gerencia" ? "hierarquia_ger" :
        tipo === "elite" ? "hierarquia_el" :
        tipo === "call" ? "hierarquia_call" :
        tipo === "recrutamento" ? "hierarquia_rec" :
        tipo === "feminina" ? "hierarquia_fem" : "hierarquia_rec";

    const row1 = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${prefix}_titulo`).setLabel("Título").setEmoji("<:edit:1470268420305190924>").setStyle(1),
        new ButtonBuilder().setCustomId(`${prefix}_desc`).setLabel("Descrição").setEmoji("<:renomearTicket:1391510356597149716>").setStyle(1),
        new ButtonBuilder().setCustomId(`${prefix}_add`).setLabel("Adicionar Cargo").setEmoji("➕").setStyle(3),
        new ButtonBuilder().setCustomId(`${prefix}_remove`).setLabel("Remover Cargo").setEmoji("➖").setStyle(4),
        new ButtonBuilder().setCustomId(`${prefix}_generate`).setLabel("Gerar Lista").setEmoji("<:LogsDz7:1433365314426372157>").setStyle(3)
    );
    const row2 = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`hierarquia_refresh_${tipo}`).setLabel("Sincronizar").setEmoji("<:atthierarquia:1492065126508134451>").setStyle(2),
        new ButtonBuilder().setCustomId(`post_hierarquia_${tipo}`).setLabel("Postar").setEmoji("1302021031866929224").setStyle(1),
        new ButtonBuilder().setCustomId("voltar00").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
    );
    await respondInteractionV2(interaction, { components: [...card, row1.toJSON(), row2.toJSON()], mode: "update" });
    return;
}

function formatHierarquiaPostError(err) {
    const reason = err?.reason;
    const code = err?.code ?? err?.rawError?.code;
    if (code === 50013) return "Sem permissão para enviar mensagens nesse canal (Send Messages).";
    if (code === 50001) return "Sem acesso ao canal (Missing Access).";
    if (code === 10003) return "Canal não encontrado.";
    if (reason === "no_channel_id") return "Nenhum canal foi definido para postar.";
    if (reason === "channel_not_found") return "Canal não encontrado.";
    if (reason === "guild_not_found") return "Servidor não encontrado.";
    if (reason === "missing_perms") return "Sem permissões suficientes no canal.";
    if (reason === "members_fetch_failed") return "Não consegui carregar os membros do servidor (ativar GUILD_MEMBERS intent pode ser necessário).";
    if (reason === "post_failed") return "Falha ao postar mensagem no canal (post_failed).";
    if (reason === "update_failed") return "Falha ao atualizar mensagens já postadas (update_failed).";
    if (reason === "exception") return "Exceção ao postar/atualizar.";
    const details = err?.rawError?.errors;
    try {
        if (details && typeof details === "object") {
            const txt = JSON.stringify(details);
            if (txt.length) return `Invalid Form Body: ${txt.slice(0, 900)}`;
        }
    } catch { }
    const msg = String(err?.rawError?.message || err?.message || "").trim();
    return msg ? msg : "Erro desconhecido ao postar.";
}

module.exports = {
    name: "interactionCreate",
    run: async (interaction, client) => {
        const { customId } = interaction;
        if (!customId) return;

        if (customId === "trocaraberturaticket2024") {
            const status = general.get("ticket.statusabertura") || false
            const resultado = !status
            general.set("ticket.statusabertura", resultado)
            painelticket(interaction, client)
        }
        if (customId === "config_ausencia") {
            const { painelAusencia } = require("../../Functions/painel");
            return painelAusencia(interaction, client);
        }
        if (customId === "auto_msg_config") {
            const { painelAutoMsg } = require("../../Functions/painel");
            return painelAutoMsg(interaction, client);
        }
        if (customId === "toggle_ui_v2") {
            const atual = general.get("ui.v2") === true;
            general.set("ui.v2", !atual);
            const { config } = require("../../Functions/painel");
            return config(interaction, client);
        }

        if (customId === "auto_msg_preview_v2") {
            const usarV2 = general.get("ui.v2") === true;
            if (!usarV2) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Ative UI V2 primeiro.\`", flags: 64 });
            const status = general.get("auto.status") || false;
            const items = [
                { label: "Adicionar Mensagem", desc: "Criar um bloco novo", customId: "auto_msg_add", emoji: "➕", style: 3 },
                { label: "Editar Mensagem", desc: "Alterar blocos existentes", customId: "auto_msg_edit", emoji: "<:edit:1470268420305190924>" },
                { label: status ? "Desativar" : "Ativar", desc: "Liga/desliga o envio", customId: "auto_msg_toggle", emoji: status ? "🔴" : "<:certob:1492079602338762853>", style: status ? 4 : 3 }
            ];
            const cor = general.get("bot.cor") || "#00FFFF";
            const pages = buildSimpleMenuV2({
                titulo: `${interaction.guild.name} - Auto Mensagens`,
                descricao: `Gerencie as mensagens automáticas.`,
                cor,
                items
            });
            const ids = await upsertV2MultiMessage(client, interaction.channel, [], pages);
            const url = `https://discord.com/channels/${interaction.guild.id}/${interaction.channel.id}/${ids[0]}`;
            return interaction.reply({ content: `\`<:certob:1492079602338762853>\` Prévia (V2) publicada: ${url}`, flags: 64 });
        }

        if (customId === "elite_set_title") {
            const modal = new ModalBuilder().setCustomId('modal_elite_set_title').setTitle('Alterar Título (Elite)');
            const titleField = new TextInputBuilder().setCustomId('elite_title').setLabel('Novo Título').setStyle(TextInputStyle.Short).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(titleField));
            await interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modal_elite_set_title') {
            const titulo = interaction.fields.getTextInputValue('elite_title');
            general.set("ticket_elite.aparencia.titulo", titulo);
            const { aparenciaElite } = require("../../Functions/restante");
            await aparenciaElite(interaction, client);
        }

        if (customId === "elite_set_desc") {
            const modal = new ModalBuilder().setCustomId('modal_elite_set_desc').setTitle('Alterar Descrição (Elite)');
            const descField = new TextInputBuilder().setCustomId('elite_desc').setLabel('Nova Descrição').setStyle(TextInputStyle.Paragraph).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(descField));
            await interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modal_elite_set_desc') {
            const desc = interaction.fields.getTextInputValue('elite_desc');
            general.set("ticket_elite.aparencia.descricao", desc);
            const { aparenciaElite } = require("../../Functions/restante");
            await aparenciaElite(interaction, client);
        }

        if (customId === "elite_set_btn_label") {
            const modal = new ModalBuilder().setCustomId('modal_elite_set_btn_label').setTitle('Nome do Botão (Elite)');
            const labelField = new TextInputBuilder().setCustomId('elite_btn_label').setLabel('Novo Nome do Botão').setStyle(TextInputStyle.Short).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(labelField));
            await interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modal_elite_set_btn_label') {
            const label = interaction.fields.getTextInputValue('elite_btn_label');
            const cfg = general.get("ticket_elite.botao") || {};
            cfg.label = label;
            general.set("ticket_elite.botao", cfg);
            const { aparenciaElite } = require("../../Functions/restante");
            await aparenciaElite(interaction, client);
        }

        if (customId === "elite_set_btn_emoji") {
            const modal = new ModalBuilder().setCustomId('modal_elite_set_btn_emoji').setTitle('Emoji do Botão (Elite)');
            const emojiField = new TextInputBuilder().setCustomId('elite_btn_emoji').setLabel('Emoji').setPlaceholder('Ex.: 😊 ou <emoji:id>').setStyle(TextInputStyle.Short).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(emojiField));
            await interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modal_elite_set_btn_emoji') {
            const emoji = interaction.fields.getTextInputValue('elite_btn_emoji');
            const emojiRegex = /^<a?:\w+:\d+>$|^\p{Emoji}$/u;
            if (!emojiRegex.test(emoji)) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305> Emoji inválido.\`", flags: 64 });
            }
            const cfg = general.get("ticket_elite.botao") || {};
            cfg.emoji = emoji;
            general.set("ticket_elite.botao", cfg);
            const { aparenciaElite } = require("../../Functions/restante");
            await aparenciaElite(interaction, client);
        }

        if (customId === "elite_set_btn_style") {
            const selectMenu = new StringSelectMenuBuilder()
                .setCustomId("elite_btn_style_select")
                .setPlaceholder("Selecione a cor do botão")
                .addOptions(
                    { label: "Primary (Azul)", value: "1" },
                    { label: "Secondary (Cinza)", value: "2" },
                    { label: "Success (Verde)", value: "3" },
                    { label: "Danger (Vermelho)", value: "4" },
                );
            const row = new ActionRowBuilder().addComponents(selectMenu);
            await interaction.reply({ content: "Escolha o estilo do botão:", components: [row], flags: 64 });
        }

        if (customId === "elite_btn_style_select") {
            const style = Number(interaction.values[0]);
            const cfg = general.get("ticket_elite.botao") || {};
            cfg.style = style;
            general.set("ticket_elite.botao", cfg);
            const { aparenciaElite } = require("../../Functions/restante");
            await aparenciaElite(interaction, client);
        }

        if (customId === "elite_set_color") {
            const modal = new ModalBuilder().setCustomId('modal_elite_set_color').setTitle('Cor do Embed (Elite)');
            const colorField = new TextInputBuilder()
                .setCustomId('elite_color')
                .setLabel('HEX da cor (ex.: #993399)')
                .setStyle(TextInputStyle.Short)
                .setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(colorField));
            await interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_elite_set_color') {
            let hex = interaction.fields.getTextInputValue('elite_color').trim();
            if (!/^#?[0-9a-fA-F]{6}$/.test(hex)) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305> Cor inválida. Use HEX como #993399.\`", flags: 64 });
            }
            if (!hex.startsWith('#')) hex = `#${hex}`;
            general.set("ticket_elite.aparencia.cor", hex);
            const { aparenciaElite } = require("../../Functions/restante");
            await aparenciaElite(interaction, client);
        }

        if (customId === "elite_set_banner") {
            const modal = new ModalBuilder().setCustomId('modal_elite_set_banner').setTitle('Banner do Embed (Elite)');
            const urlField = new TextInputBuilder()
                .setCustomId('elite_banner')
                .setLabel('URL da imagem')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setPlaceholder('https://exemplo.com/imagem.png');
            modal.addComponents(new ActionRowBuilder().addComponents(urlField));
            await interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_elite_set_banner') {
            const url = interaction.fields.getTextInputValue('elite_banner').trim();
            if (!/^https?:\/\/\S+/i.test(url)) return interaction.reply({ content: "\`<a:X_:1138761844488671305> URL inválida.\`", flags: 64 });
            if (!/\.(png|jpe?g)(\?.*)?$/i.test(url)) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Aceito apenas imagens PNG/JPG.\`", flags: 64 });
            general.set("ticket_elite.aparencia.banner", url);
            const { aparenciaElite } = require("../../Functions/restante");
            await aparenciaElite(interaction, client);
        }

        if (customId === "elite_set_miniatura") {
            const modal = new ModalBuilder().setCustomId('modal_elite_set_miniatura').setTitle('Miniatura do Embed (Elite)');
            const urlField = new TextInputBuilder()
                .setCustomId('elite_miniatura')
                .setLabel('URL da imagem')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setPlaceholder('https://exemplo.com/imagem.png');
            modal.addComponents(new ActionRowBuilder().addComponents(urlField));
            await interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_elite_set_miniatura') {
            const url = interaction.fields.getTextInputValue('elite_miniatura').trim();
            if (!/^https?:\/\/\S+/i.test(url)) return interaction.reply({ content: "\`<a:X_:1138761844488671305> URL inválida.\`", flags: 64 });
            if (!/\.(png|jpe?g)(\?.*)?$/i.test(url)) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Aceito apenas imagens PNG/JPG.\`", flags: 64 });
            general.set("ticket_elite.aparencia.miniatura", url);
            const { aparenciaElite } = require("../../Functions/restante");
            await aparenciaElite(interaction, client);
        }

        if (customId === "elite_preview_embed") {
            const titulo = general.get("ticket_elite.aparencia.titulo") || "Central de atendimento";
            const descricao = general.get("ticket_elite.aparencia.descricao") || "Bem-vindo à central de Ticket";
            const cor = general.get("ticket_elite.aparencia.cor") || (general.get("bot.cor") || "#00FFFF");
            const banner = general.get("ticket_elite.aparencia.banner") || null;
            const miniatura = general.get("ticket_elite.aparencia.miniatura") || null;
            const staffCfg = general.get("ticket_elite.definicoes.cargostaff");
            const staffList = Array.isArray(staffCfg)
                ? staffCfg.filter(id => interaction.guild.roles.cache.has(id)).map(id => `<@&${id}>`).join(' • ')
                : (staffCfg ? `<@&${staffCfg}>` : null);
            const btnCfg = general.get("ticket_elite.botao") || {};
            if (!interaction.channel || !interaction.channel.isTextBased()) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305>\` Use um canal de texto para gerar a prévia.", flags: 64 });
            }
            const pages = buildSingleButtonPanelV2({
                titulo,
                descricao,
                cor,
                buttonCustomId: "preview_elite_btn",
                buttonLabel: btnCfg.label || "Abrir Ticket Elite",
                buttonEmoji: btnCfg.emoji || "🎫",
                buttonStyle: btnCfg.style || 2,
                disabled: true,
                thumbnailUrl: miniatura || null,
                bannerUrl: banner || null,
                bannerPosition: "below",
                ctaPosition: "below_banner"
            });
            const ids = await upsertV2MultiMessage(client, interaction.channel, [], pages);
            const url = `https://discord.com/channels/${interaction.guild.id}/${interaction.channel.id}/${ids[0]}`;
            return interaction.reply({ content: `Prévia do Painel Elite (Layout V2): ${url}`, flags: 64 });
        }
        
        if (customId === "auto_msg_add") {
            const modal = new ModalBuilder().setCustomId('modal_auto_msg_add').setTitle('Nova Mensagem Automática');
            const t = new TextInputBuilder().setCustomId('auto_title').setLabel('Título').setStyle(TextInputStyle.Short).setRequired(true);
            const d = new TextInputBuilder().setCustomId('auto_desc').setLabel('Descrição').setStyle(TextInputStyle.Paragraph).setRequired(true);
            const i = new TextInputBuilder().setCustomId('auto_interval').setLabel('Intervalo (minutos)').setStyle(TextInputStyle.Short).setRequired(true).setPlaceholder('ex.: 30');
            modal.addComponents(
                new ActionRowBuilder().addComponents(t),
                new ActionRowBuilder().addComponents(d),
                new ActionRowBuilder().addComponents(i)
            );
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_auto_msg_add') {
            const title = interaction.fields.getTextInputValue('auto_title');
            const desc = interaction.fields.getTextInputValue('auto_desc');
            const intervalStr = interaction.fields.getTextInputValue('auto_interval').trim();
            const intervalMin = Number(intervalStr);
            if (!Number.isFinite(intervalMin) || intervalMin <= 0) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305> Intervalo inválido.\`", flags: 64 });
            }
            const lista = general.get("auto.mensagens") || [];
            const item = {
                id: Date.now().toString(),
                title, desc,
                intervalMin,
                lastSent: 0,
                channels: [],
                buttonMode: "disabled_button",
                buttonLabel: "Mensagem automática",
                buttonStyle: 2,
                buttonEmoji: null,
                buttonUrl: null
            };
            lista.push(item);
            general.set("auto.mensagens", lista);
            const { painelAutoMsg } = require("../../Functions/painel");
            return painelAutoMsg(interaction, client);
        }
        if (customId === "auto_msg_toggle") {
            const atual = general.get("auto.status") || false;
            general.set("auto.status", !atual);
            const { painelAutoMsg } = require("../../Functions/painel");
            return painelAutoMsg(interaction, client);
        }
        if (customId === "auto_msg_edit") {
            const lista = general.get("auto.mensagens") || [];
            if (!lista.length) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Nenhuma mensagem cadastrada.\`", flags: 64 });
            const sel = new StringSelectMenuBuilder().setCustomId("auto_msg_edit_select").setPlaceholder("Selecione a mensagem para editar")
                .addOptions(lista.slice(0, 25).map(m => ({ label: m.title.slice(0, 90), value: m.id })));
            const row = new ActionRowBuilder().addComponents(sel);
            return interaction.reply({ content: "Escolha a mensagem:", components: [row], flags: 64 });
        }
        if (customId === "auto_msg_edit_select") {
            const idSel = interaction.values[0];
            const lista = general.get("auto.mensagens") || [];
            const item = lista.find(m => m.id === idSel);
            if (!item) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Mensagem não encontrada.\`", flags: 64 });
            const channels = Array.isArray(item.channels) ? item.channels : [];
            const modeRaw = String(item.buttonMode || "default_disabled");
            const mode =
                modeRaw === "no_button" ? "Sem botão" :
                ((modeRaw === "custom_link" || modeRaw === "custom_disabled") ? "Personalizado (link)" : "Mensagem automática");
            const buttonLabel = String(item.buttonLabel || "Mensagem automática").slice(0, 80);
            const buttonEmoji = item.buttonEmoji ? String(item.buttonEmoji) : null;
            const buttonUrl = item.buttonUrl ? String(item.buttonUrl) : null;
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`auto_msg_cfg_content_${idSel}`).setLabel("Editar Conteúdo").setEmoji("<:edit:1470268420305190924>").setStyle(1),
                new ButtonBuilder().setCustomId(`auto_msg_cfg_channels_${idSel}`).setLabel("Canais").setEmoji("📡").setStyle(1),
                new ButtonBuilder().setCustomId(`auto_msg_cfg_mode_${idSel}`).setLabel("Modo do Botão").setEmoji("🧩").setStyle(2),
                new ButtonBuilder().setCustomId(`auto_msg_cfg_button_${idSel}`).setLabel("Personalizar Botão").setEmoji("🔘").setStyle(1),
                new ButtonBuilder().setCustomId(`auto_msg_edit_back_${idSel}`).setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            const cor = general.get("bot.cor") || "#00FFFF";
            const bannerUrl = general.get("ticket.aparencia.banner") || null;
            const miniaturaUrl = general.get("ticket.aparencia.miniatura") || null;
            const channelTxt = channels.length ? channels.map(id => `<#${id}>`).join(" • ") : "`Nenhum definido`";
            const btnTxt = modeRaw === "no_button"
                ? "`Sem botão`"
                : `\`${buttonLabel}\`${buttonEmoji ? ` • emoji ${buttonEmoji}` : ""}${buttonUrl ? ` • link ${buttonUrl}` : ""}`;
            const card = v2Card({
                title: `Auto Mensagens - ${item.title}`,
                description: "-# Gerencie esta mensagem automática abaixo.",
                accentColor: cor,
                thumbnailUrl: miniaturaUrl || null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                bannerUrl: bannerUrl || null,
                bannerPosition: "below",
                fields: [
                    { name: "Canais", value: channelTxt },
                    { name: "Intervalo", value: `\`${Number(item.intervalMin) || 1} min\`` },
                    { name: "Modo do botão", value: `\`${mode}\`` },
                    { name: "Botão", value: btnTxt }
                ],
                titleDivider: true
            });
            return respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
        }
        if (customId.startsWith("auto_msg_cfg_content_")) {
            const idSel = customId.replace("auto_msg_cfg_content_", "");
            const lista = general.get("auto.mensagens") || [];
            const item = lista.find(m => m.id === idSel);
            if (!item) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Mensagem não encontrada.\`", flags: 64 });
            const modal = new ModalBuilder().setCustomId(`modal_auto_msg_edit_${idSel}`).setTitle('Editar Mensagem Automática');
            const t = new TextInputBuilder().setCustomId('auto_title').setLabel('Título').setStyle(TextInputStyle.Short).setRequired(true).setValue(item.title);
            const d = new TextInputBuilder().setCustomId('auto_desc').setLabel('Descrição').setStyle(TextInputStyle.Paragraph).setRequired(true).setValue(item.desc);
            const i = new TextInputBuilder().setCustomId('auto_interval').setLabel('Intervalo (minutos)').setStyle(TextInputStyle.Short).setRequired(true).setValue(String(item.intervalMin));
            modal.addComponents(
                new ActionRowBuilder().addComponents(t),
                new ActionRowBuilder().addComponents(d),
                new ActionRowBuilder().addComponents(i)
            );
            return interaction.showModal(modal);
        }
        if (customId.startsWith("auto_msg_cfg_channels_")) {
            const idSel = customId.replace("auto_msg_cfg_channels_", "");
            const lista = general.get("auto.mensagens") || [];
            const item = lista.find(m => m.id === idSel);
            if (!item) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Mensagem não encontrada.\`", flags: 64 });
            const channels = Array.isArray(item.channels) ? item.channels.filter(Boolean) : [];
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`auto_msg_channels_add_${idSel}`).setLabel("Adicionar").setEmoji("➕").setStyle(3),
                new ButtonBuilder().setCustomId(`auto_msg_channels_remove_${idSel}`).setLabel("Remover").setEmoji("➖").setStyle(4),
                new ButtonBuilder().setCustomId(`auto_msg_edit_back_${idSel}`).setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            const cor = general.get("bot.cor") || "#00FFFF";
            const channelTxt = channels.length ? channels.map(id => `<#${id}>`).join(" • ") : "`Nenhum definido`";
            const card = v2Card({
                title: "Canais da Mensagem",
                description: "-# Adicione ou remova canais desta mensagem automática.",
                accentColor: cor,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                fields: [
                    { name: "Canais atuais", value: channelTxt }
                ],
                titleDivider: true
            });
            return respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "reply" });
        }
        if (customId.startsWith("auto_msg_edit_back_")) {
            const idSel = customId.replace("auto_msg_edit_back_", "");
            const lista = general.get("auto.mensagens") || [];
            const item = lista.find(m => m.id === idSel);
            if (!item) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Mensagem não encontrada.\`", flags: 64 });
            const channels = Array.isArray(item.channels) ? item.channels : [];
            const modeRaw = String(item.buttonMode || "default_disabled");
            const mode =
                modeRaw === "no_button" ? "Sem botão" :
                ((modeRaw === "custom_link" || modeRaw === "custom_disabled") ? "Personalizado (link)" : "Mensagem automática");
            const buttonLabel = String(item.buttonLabel || "Mensagem automática").slice(0, 80);
            const buttonEmoji = item.buttonEmoji ? String(item.buttonEmoji) : null;
            const buttonUrl = item.buttonUrl ? String(item.buttonUrl) : null;
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`auto_msg_cfg_content_${idSel}`).setLabel("Editar Conteúdo").setEmoji("<:edit:1470268420305190924>").setStyle(1),
                new ButtonBuilder().setCustomId(`auto_msg_cfg_channels_${idSel}`).setLabel("Canais").setEmoji("📡").setStyle(1),
                new ButtonBuilder().setCustomId(`auto_msg_cfg_mode_${idSel}`).setLabel("Modo do Botão").setEmoji("🧩").setStyle(2),
                new ButtonBuilder().setCustomId(`auto_msg_cfg_button_${idSel}`).setLabel("Personalizar Botão").setEmoji("🔘").setStyle(1),
                new ButtonBuilder().setCustomId(`auto_msg_edit_back_${idSel}`).setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            const cor = general.get("bot.cor") || "#00FFFF";
            const channelTxt = channels.length ? channels.map(id => `<#${id}>`).join(" • ") : "`Nenhum definido`";
            const btnTxt = modeRaw === "no_button"
                ? "`Sem botão`"
                : `\`${buttonLabel}\`${buttonEmoji ? ` • emoji ${buttonEmoji}` : ""}${buttonUrl ? ` • link ${buttonUrl}` : ""}`;
            const card = v2Card({
                title: `Auto Mensagens - ${item.title}`,
                description: "-# Gerencie esta mensagem automática abaixo.",
                accentColor: cor,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                fields: [
                    { name: "Canais", value: channelTxt },
                    { name: "Intervalo", value: `\`${Number(item.intervalMin) || 1} min\`` },
                    { name: "Modo do botão", value: `\`${mode}\`` },
                    { name: "Botão", value: btnTxt }
                ],
                titleDivider: true
            });
            return respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
        }
        if (customId.startsWith("auto_msg_channels_add_") && !customId.startsWith("auto_msg_channels_add_select_")) {
            const idSel = customId.replace("auto_msg_channels_add_", "");
            const sel = new ChannelSelectMenuBuilder()
                .setCustomId(`auto_msg_channels_add_select_${idSel}`)
                .setPlaceholder("Selecione canais para adicionar")
                .addChannelTypes(0)
                .setMinValues(1)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(sel);
            const cor = general.get("bot.cor") || "#00FFFF";
            const card = v2Card({
                title: "Adicionar Canais",
                description: "-# Selecione os canais para adicionar nesta mensagem automática.",
                accentColor: cor,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                titleDivider: true
            });
            return respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
        }
        if (customId.startsWith("auto_msg_channels_remove_") && !customId.startsWith("auto_msg_channels_remove_select_")) {
            const idSel = customId.replace("auto_msg_channels_remove_", "");
            const sel = new ChannelSelectMenuBuilder()
                .setCustomId(`auto_msg_channels_remove_select_${idSel}`)
                .setPlaceholder("Selecione canais para remover")
                .addChannelTypes(0)
                .setMinValues(1)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(sel);
            const cor = general.get("bot.cor") || "#00FFFF";
            const card = v2Card({
                title: "Remover Canais",
                description: "-# Selecione os canais para remover desta mensagem automática.",
                accentColor: cor,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                titleDivider: true
            });
            return respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
        }
        if (customId.startsWith("auto_msg_channels_add_select_")) {
            const idSel = customId.replace("auto_msg_channels_add_select_", "");
            const lista = general.get("auto.mensagens") || [];
            const idx = lista.findIndex(m => m.id === idSel);
            if (idx === -1) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Mensagem não encontrada.\`", flags: 64 });
            const prev = Array.isArray(lista[idx].channels) ? lista[idx].channels.filter(Boolean) : [];
            const add = Array.isArray(interaction.values) ? interaction.values.filter(Boolean) : [];
            const merged = Array.from(new Set([...prev, ...add]));
            lista[idx] = { ...lista[idx], channels: merged };
            general.set("auto.mensagens", lista);
            await interaction.deferUpdate().catch(() => null);
            const item = lista[idx];
            const channels = Array.isArray(item.channels) ? item.channels.filter(Boolean) : [];
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`auto_msg_channels_add_${idSel}`).setLabel("Adicionar").setEmoji("➕").setStyle(3),
                new ButtonBuilder().setCustomId(`auto_msg_channels_remove_${idSel}`).setLabel("Remover").setEmoji("➖").setStyle(4),
                new ButtonBuilder().setCustomId(`auto_msg_edit_back_${idSel}`).setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            const cor = general.get("bot.cor") || "#00FFFF";
            const channelTxt = channels.length ? channels.map(id => `<#${id}>`).join(" • ") : "`Nenhum definido`";
            const card = v2Card({
                title: "Canais da Mensagem",
                description: "`<:certob:1492079602338762853>` Canais adicionados com sucesso.",
                accentColor: cor,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                fields: [
                    { name: "Canais atuais", value: channelTxt }
                ],
                titleDivider: true
            });
            return respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
        }
        if (customId.startsWith("auto_msg_channels_remove_select_")) {
            const idSel = customId.replace("auto_msg_channels_remove_select_", "");
            const lista = general.get("auto.mensagens") || [];
            const idx = lista.findIndex(m => m.id === idSel);
            if (idx === -1) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Mensagem não encontrada.\`", flags: 64 });
            const prev = Array.isArray(lista[idx].channels) ? lista[idx].channels.filter(Boolean) : [];
            const rem = new Set((Array.isArray(interaction.values) ? interaction.values : []).filter(Boolean));
            const next = prev.filter(id => !rem.has(id));
            lista[idx] = { ...lista[idx], channels: next };
            general.set("auto.mensagens", lista);
            await interaction.deferUpdate().catch(() => null);
            const item = lista[idx];
            const channels = Array.isArray(item.channels) ? item.channels.filter(Boolean) : [];
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`auto_msg_channels_add_${idSel}`).setLabel("Adicionar").setEmoji("➕").setStyle(3),
                new ButtonBuilder().setCustomId(`auto_msg_channels_remove_${idSel}`).setLabel("Remover").setEmoji("➖").setStyle(4),
                new ButtonBuilder().setCustomId(`auto_msg_edit_back_${idSel}`).setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            const cor = general.get("bot.cor") || "#00FFFF";
            const channelTxt = channels.length ? channels.map(id => `<#${id}>`).join(" • ") : "`Nenhum definido`";
            const card = v2Card({
                title: "Canais da Mensagem",
                description: "`<:certob:1492079602338762853>` Canais removidos com sucesso.",
                accentColor: cor,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                fields: [
                    { name: "Canais atuais", value: channelTxt }
                ],
                titleDivider: true
            });
            return respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
        }
        if (customId.startsWith("auto_msg_cfg_mode_")) {
            const idSel = customId.replace("auto_msg_cfg_mode_", "");
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`auto_msg_mode_default_${idSel}`).setLabel("Mensagem automática").setEmoji("🤖").setStyle(2),
                new ButtonBuilder().setCustomId(`auto_msg_mode_custom_${idSel}`).setLabel("Personalizado (Link)").setEmoji("🔗").setStyle(1),
                new ButtonBuilder().setCustomId(`auto_msg_mode_none_${idSel}`).setLabel("Sem botão").setEmoji("🚫").setStyle(4),
                new ButtonBuilder().setCustomId(`auto_msg_edit_back_${idSel}`).setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            return interaction.reply({ content: "Escolha o modo do botão:", components: [row], flags: 64 });
        }
        if (customId.startsWith("auto_msg_mode_default_")) {
            const idSel = customId.replace("auto_msg_mode_default_", "");
            const lista = general.get("auto.mensagens") || [];
            const idx = lista.findIndex(m => m.id === idSel);
            if (idx === -1) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Mensagem não encontrada.\`", flags: 64 });
            lista[idx] = { ...lista[idx], buttonMode: "default_disabled" };
            general.set("auto.mensagens", lista);
            return interaction.reply({ content: "<:certob:1492079602338762853> Modo: `Mensagem automática`.", flags: 64 }).catch(() => null);
        }
        if (customId.startsWith("auto_msg_mode_custom_")) {
            const idSel = customId.replace("auto_msg_mode_custom_", "");
            const lista = general.get("auto.mensagens") || [];
            const idx = lista.findIndex(m => m.id === idSel);
            if (idx === -1) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Mensagem não encontrada.\`", flags: 64 });
            lista[idx] = { ...lista[idx], buttonMode: "custom_link" };
            general.set("auto.mensagens", lista);
            return interaction.reply({ content: "<:certob:1492079602338762853> Modo: `Personalizado (link)`.", flags: 64 }).catch(() => null);
        }
        if (customId.startsWith("auto_msg_mode_none_")) {
            const idSel = customId.replace("auto_msg_mode_none_", "");
            const lista = general.get("auto.mensagens") || [];
            const idx = lista.findIndex(m => m.id === idSel);
            if (idx === -1) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Mensagem não encontrada.\`", flags: 64 });
            lista[idx] = { ...lista[idx], buttonMode: "no_button" };
            general.set("auto.mensagens", lista);
            return interaction.reply({ content: "<:certob:1492079602338762853> Modo: `Sem botão`.", flags: 64 }).catch(() => null);
        }
        if (customId.startsWith("auto_msg_cfg_button_")) {
            const idSel = customId.replace("auto_msg_cfg_button_", "");
            const lista = general.get("auto.mensagens") || [];
            const item = lista.find(m => m.id === idSel);
            if (!item) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Mensagem não encontrada.\`", flags: 64 });
            const modal = new ModalBuilder().setCustomId(`modal_auto_msg_button_${idSel}`).setTitle("Botão da Mensagem");
            const lbl = new TextInputBuilder().setCustomId("auto_btn_label").setLabel("Nome do botão").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80).setValue(String(item.buttonLabel || "Personalizado"));
            const emo = new TextInputBuilder().setCustomId("auto_btn_emoji").setLabel("Emoji (opcional ou 'remover')").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(60).setValue(String(item.buttonEmoji || ""));
            const url = new TextInputBuilder().setCustomId("auto_btn_url").setLabel("Link do botão (https://...)").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(400).setValue(String(item.buttonUrl || ""));
            modal.addComponents(
                new ActionRowBuilder().addComponents(lbl),
                new ActionRowBuilder().addComponents(emo)
                ,
                new ActionRowBuilder().addComponents(url)
            );
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId.startsWith('modal_auto_msg_edit_')) {
            const idSel = interaction.customId.replace('modal_auto_msg_edit_', '');
            const lista = general.get("auto.mensagens") || [];
            const idx = lista.findIndex(m => m.id === idSel);
            if (idx === -1) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Mensagem não encontrada.\`", flags: 64 });
            const title = interaction.fields.getTextInputValue('auto_title');
            const desc = interaction.fields.getTextInputValue('auto_desc');
            const intervalStr = interaction.fields.getTextInputValue('auto_interval').trim();
            const intervalMin = Number(intervalStr);
            if (!Number.isFinite(intervalMin) || intervalMin <= 0) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305> Intervalo inválido.\`", flags: 64 });
            }
            lista[idx] = { ...lista[idx], title, desc, intervalMin };
            general.set("auto.mensagens", lista);
            const { painelAutoMsg } = require("../../Functions/painel");
            return painelAutoMsg(interaction, client);
        }
        if (interaction.isModalSubmit() && interaction.customId.startsWith('modal_auto_msg_button_')) {
            const idSel = interaction.customId.replace('modal_auto_msg_button_', '');
            const lista = general.get("auto.mensagens") || [];
            const idx = lista.findIndex(m => m.id === idSel);
            if (idx === -1) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Mensagem não encontrada.\`", flags: 64 });
            const buttonLabel = String(interaction.fields.getTextInputValue('auto_btn_label') || "").trim();
            const emojiRaw = String(interaction.fields.getTextInputValue('auto_btn_emoji') || "").trim();
            const urlRaw = String(interaction.fields.getTextInputValue('auto_btn_url') || "").trim();
            if (!buttonLabel) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Nome do botão inválido.\`", flags: 64 });
            if (!/^https?:\/\/\S+/i.test(urlRaw)) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Link inválido (use https://).\`", flags: 64 });
            const buttonEmoji = ["remover", "off", "none", ""].includes(emojiRaw.toLowerCase()) ? null : emojiRaw;
            lista[idx] = { ...lista[idx], buttonLabel, buttonEmoji, buttonUrl: urlRaw };
            general.set("auto.mensagens", lista);
            return interaction.reply({ content: "<:certob:1492079602338762853> Botão personalizado (link) atualizado.", flags: 64 }).catch(() => null);
        }
        if (customId === "ausencia_set_logs") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("ausencia_logs_select")
                .setPlaceholder("Selecione o canal que receberá os relatórios de ausência")
                .addChannelTypes(0)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Escolha o canal de logs:", components: [row], flags: 64 });
        }
        if (customId === "ausencia_logs_select") {
            const channelId = interaction.values[0];
            general.set("ausencia.logs", channelId);
            const { painelAusencia } = require("../../Functions/painel");
            return painelAusencia(interaction, client);
        }
        if (customId === "ausencia_set_approval") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("ausencia_approval_select")
                .setPlaceholder("Selecione o canal que aprovará/recusará ausências")
                .addChannelTypes(0)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Escolha o canal de aprovação:", components: [row], flags: 64 });
        }
        if (customId === "ausencia_approval_select") {
            const channelId = interaction.values[0];
            general.set("ausencia.approval_channel_id", channelId);
            const { painelAusencia } = require("../../Functions/painel");
            return painelAusencia(interaction, client);
        }
        if (customId === "ausencia_edit_aparencia") {
            const apar = general.get("ausencia.aparencia") || {};
            const modal = new ModalBuilder().setCustomId("modal_ausencia_aparencia").setTitle("Aparência - Ausência");
            const t = new TextInputBuilder()
                .setCustomId("aus_titulo")
                .setLabel("Título do painel")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(String(apar.titulo || "").slice(0, 250));
            const d = new TextInputBuilder()
                .setCustomId("aus_desc")
                .setLabel("Descrição do painel")
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(true)
                .setValue(String(apar.descricao || "").slice(0, 2000));
            const b = new TextInputBuilder()
                .setCustomId("aus_banner")
                .setLabel("Banner (URL https) ou 'remover'")
                .setStyle(TextInputStyle.Short)
                .setRequired(false)
                .setValue(String(apar.banner || "").slice(0, 400));
            modal.addComponents(
                new ActionRowBuilder().addComponents(t),
                new ActionRowBuilder().addComponents(d),
                new ActionRowBuilder().addComponents(b)
            );
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === "modal_ausencia_aparencia") {
            const titulo = String(interaction.fields.getTextInputValue("aus_titulo") || "").trim();
            const desc = String(interaction.fields.getTextInputValue("aus_desc") || "").trim();
            const bannerRaw = String(interaction.fields.getTextInputValue("aus_banner") || "").trim();
            const apar = general.get("ausencia.aparencia") || {};
            apar.titulo = titulo;
            apar.descricao = desc;
            if (!bannerRaw) {
                delete apar.banner;
            } else if (["remover", "remove", "off", "none"].includes(bannerRaw.toLowerCase())) {
                delete apar.banner;
            } else {
                apar.banner = bannerRaw;
            }
            general.set("ausencia.aparencia", apar);
            const { painelAusencia } = require("../../Functions/painel");
            return painelAusencia(interaction, client);
        }
        if (customId === "ausencia_post_panel") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("ausencia_select_channel_post")
                .setPlaceholder("Selecione o canal para enviar o painel de ausência")
                .addChannelTypes(0)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Escolha o canal para publicar o painel:", components: [row], flags: 64 });
        }
        if (customId === "ausencia_select_channel_post") {
            const channelId = interaction.values[0];
            const channel = client.channels.cache.get(channelId);
            if (!channel) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Canal inválido.\`", flags: 64 });
            const cor = general.get("bot.cor") || "#00FFFF";
            const apar = general.get("ausencia.aparencia") || {};
            const titulo = apar.titulo || `${interaction.guild.name} - Registro de Ausência`;
            const descricao = apar.descricao || [
                "⬢ Para registrar sua ausência basta clicar no botão abaixo e preencher com os dados que serão solicitados.",
                "",
                "⚠️ ATENÇÃO ⚠️",
                "⬢ Lembre-se que preenchimentos incorretos podem levar à reprovação."
            ].join('\n');
            try {
                const bannerUrl =
                    apar.banner ||
                    general.get("ticket.aparencia.banner") ||
                    null;
                const thumbnailUrl =
                    general.get("ausencia.aparencia.miniatura") ||
                    general.get("ticket.aparencia.miniatura") ||
                    interaction.guild.iconURL() ||
                    null;
                const pages = buildSingleButtonPanelV2({
                    titulo,
                    descricao,
                    cor,
                    buttonCustomId: "reportar_ausencia",
                    buttonLabel: "Reportar Ausência",
                    buttonEmoji: "⏰",
                    buttonStyle: 1,
                    thumbnailUrl,
                    bannerUrl,
                    bannerPosition: "below",
                    ctaPosition: "below_banner"
                });
                const oldCh = general.get("ausencia.panel_channel_id");
                const oldIds = oldCh === channelId ? (general.get("ausencia.panel_message_ids") || []) : [];
                const ids = await upsertV2MultiMessage(client, channel, oldIds, pages);
                general.set("ausencia.panel_channel_id", channelId);
                general.set("ausencia.panel_message_id", ids[0]);
                general.set("ausencia.panel_message_ids", ids);
                const url = `https://discord.com/channels/${interaction.guild.id}/${channelId}/${ids[0]}`;
                return interaction.update({ content: `\`<:certob:1492079602338762853> Painel enviado. (Layout V2)\`\n${url}`, components: [], embeds: [] });
            } catch (e) {
                await reportSwallowedError(client, interaction, "ausencia:post_panel_v2", e);
                return interaction.update({ content: "\`<a:X_:1138761844488671305> Erro ao enviar painel (V2).\`", components: [], embeds: [] });
            }
        }
        if (customId === "reportar_ausencia") {
            const modal = new ModalBuilder().setCustomId('modal_reportar_ausencia').setTitle('Registro de Ausência');
            const idCidade = new TextInputBuilder().setCustomId('id_cidade').setLabel('Qual o seu id na cidade?').setStyle(TextInputStyle.Short).setRequired(true);
            const inicio = new TextInputBuilder().setCustomId('data_inicio').setLabel('Quando iniciou?').setStyle(TextInputStyle.Short).setRequired(true).setPlaceholder('10/07/2025');
            const retorno = new TextInputBuilder().setCustomId('data_retorno').setLabel('Quando retorna?').setStyle(TextInputStyle.Short).setRequired(true).setPlaceholder('10/07/2025');
            const motivo = new TextInputBuilder().setCustomId('motivo').setLabel('Qual o motivo da ausência?').setStyle(TextInputStyle.Paragraph).setRequired(true);
            modal.addComponents(
                new ActionRowBuilder().addComponents(idCidade),
                new ActionRowBuilder().addComponents(inicio),
                new ActionRowBuilder().addComponents(retorno),
                new ActionRowBuilder().addComponents(motivo)
            );
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_reportar_ausencia') {
            const canalAprov = general.get("ausencia.approval_channel_id");
            const channel = canalAprov ? (client.channels.cache.get(canalAprov) || await client.channels.fetch(canalAprov).catch(() => null)) : null;
            if (!channel) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Canal de aprovação não configurado.\`", flags: 64 });
            const idCidade = interaction.fields.getTextInputValue('id_cidade');
            const inicio = interaction.fields.getTextInputValue('data_inicio');
            const retorno = interaction.fields.getTextInputValue('data_retorno');
            const motivo = interaction.fields.getTextInputValue('motivo');
            const cor = general.get("bot.cor") || "#00FFFF";
            const reqId = `${interaction.user.id}_${Date.now()}`;
            const reqData = {
                id: reqId,
                guildId: interaction.guildId,
                userId: interaction.user.id,
                idCidade,
                inicio,
                retorno,
                motivo,
                status: "pendente",
                createdAt: Date.now()
            };
            general.set(`ausencia.requests.${reqId}`, reqData);
            const components = v2Card({
                title: "<:renomearTicket:1492059118662582284> Solicitação de Ausência",
                accentColor: cor,
                thumbnailUrl: null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                fields: [
                    { name: "<:43565member:1514490006075342918> USUÁRIO", value: `${interaction.member} | \`${interaction.user.id}\`` },
                    { name: "<:identy:1492062520071032935>ID NA CIDADE", value: `\`${idCidade}\`` },
                    { name: "<a:FARM_CALENDARIO_RED:1492062426995232879> INÍCIO", value: `\`${inicio}\`` },
                    { name: "<:hourglass:1492062229049249804> RETORNO PREVISTO", value: `\`${retorno}\`` },
                    { name: "<:luz:1492062351955071036>MOTIVO", value: `${motivo}` }
                ]
            });
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`ausencia_aprovar_${reqId}`).setLabel("Aprovar").setStyle(3),
                new ButtonBuilder().setCustomId(`ausencia_recusar_${reqId}`).setLabel("Recusar").setStyle(4)
            );
            const res = await client.rest.post(Routes.channelMessages(channel.id), {
                body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components: [...components, row.toJSON()] }
            }).catch(() => null);
            if (res?.id) {
                reqData.messageId = res.id;
                reqData.channelId = channel.id;
                general.set(`ausencia.requests.${reqId}`, reqData);
            }
            return interaction.reply({ content: "\`<:certob:1492079602338762853> Solicitação enviada para aprovação.\`", flags: 64 });
        }
        if (interaction.isModalSubmit() && interaction.customId.startsWith("modal_ausencia_recusar_")) {
            const { PermissionFlagsBits } = require("discord.js");
            const can = interaction.memberPermissions?.has?.(PermissionFlagsBits.ManageGuild) || interaction.memberPermissions?.has?.(PermissionFlagsBits.Administrator) || isOwner(interaction.user.id);
            if (!can) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Você não tem permissão para recusar.\`", flags: 64 }).catch(() => null);
            const reqId = interaction.customId.replace("modal_ausencia_recusar_", "");
            const motivoNegativa = interaction.fields.getTextInputValue("motivo_negativa");
            const result = await finalizeAusenciaReview(interaction, client, reqId, false, motivoNegativa);
            if (!result.ok) return interaction.reply({ content: result.error, flags: 64 }).catch(() => null);
            return interaction.reply({ content: "\`<:certob:1492079602338762853> Ausência negada e usuário notificado.\`", flags: 64 }).catch(() => null);
        }
        if (interaction.isButton() && (customId.startsWith("ausencia_aprovar_") || customId.startsWith("ausencia_recusar_"))) {
            const { PermissionFlagsBits } = require("discord.js");
            const can = interaction.memberPermissions?.has?.(PermissionFlagsBits.ManageGuild) || interaction.memberPermissions?.has?.(PermissionFlagsBits.Administrator) || isOwner(interaction.user.id);
            if (!can) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Você não tem permissão para aprovar.\`", flags: 64 }).catch(() => null);
            const reqId = customId.replace("ausencia_aprovar_", "").replace("ausencia_recusar_", "");
            const data = general.get(`ausencia.requests.${reqId}`);
            if (!data) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Solicitação não encontrada.\`", flags: 64 }).catch(() => null);
            const approved = customId.startsWith("ausencia_aprovar_");
            if (!approved) {
                const modal = new ModalBuilder().setCustomId(`modal_ausencia_recusar_${reqId}`).setTitle("Motivo da Negativa");
                const motivoInput = new TextInputBuilder()
                    .setCustomId("motivo_negativa")
                    .setLabel("Motivo da negativa")
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(true)
                    .setPlaceholder("Informe o motivo da negativa");
                modal.addComponents(new ActionRowBuilder().addComponents(motivoInput));
                return interaction.showModal(modal).catch(() => null);
            }
            await interaction.deferUpdate().catch(() => null);
            const result = await finalizeAusenciaReview(interaction, client, reqId, true);
            if (!result.ok) return interaction.followUp({ content: result.error, flags: 64 }).catch(() => null);
            await interaction.followUp({ content: "\`<:certob:1492079602338762853> Ausência aprovada e usuário notificado.\`", flags: 64 }).catch(() => null);
            return;
        }
        if (customId === "trocaraberturaticket2024_elite") {
            const status = general.get("ticket_elite.statusabertura") || false
            const resultado = !status
            general.set("ticket_elite.statusabertura", resultado)
            const { painelticketElite } = require("../../Functions/restante");
            painelticketElite(interaction, client)
        }

        if (customId === "add_funcao") {
            const modal = new ModalBuilder()
                .setCustomId('modal_add_funcao')
                .setTitle('Adicionar Categoria');

            const nomeFuncao = new TextInputBuilder()
                .setCustomId('nome_funcao')
                .setLabel('Nome da Função')
                .setPlaceholder('Insira aqui um nome, como: Suporte')
                .setStyle(TextInputStyle.Short)
                .setRequired(true);

            const preDescricao = new TextInputBuilder()
                .setCustomId('pre_descricao')
                .setLabel('Pré Descrição')
                .setPlaceholder('Insira aqui uma pré descrição, ex: "Preciso de suporte."')
                .setStyle(TextInputStyle.Short)
                .setRequired(true);

            // Removido campo de descrição para manter o limite de 5 entradas

            const categoriaId = new TextInputBuilder()
                .setCustomId('categoria_id')
                .setLabel('Categoria do Ticket (Opcional)')
                .setPlaceholder('ID da categoria do servidor (ou deixe em branco)')
                .setStyle(TextInputStyle.Short)
                .setRequired(false);

            const emojiFuncao = new TextInputBuilder()
                .setCustomId('emoji_funcao')
                .setLabel('Emoji da Função (Opcional)')
                .setPlaceholder('Emoji que aparece no botão/lista (ex.: 🪪 ou <id>)')
                .setStyle(TextInputStyle.Short)
                .setRequired(false);

            const emojiNome = new TextInputBuilder()
                .setCustomId('emoji_nome')
                .setLabel('Emoji do Nome (Opcional)')
                .setPlaceholder('Emoji que aparece no nome do ticket (ex.: 🎫)')
                .setStyle(TextInputStyle.Short)
                .setRequired(false);

            const modalRow1 = new ActionRowBuilder().addComponents(nomeFuncao);
            const modalRow2 = new ActionRowBuilder().addComponents(preDescricao);
            const modalRow3 = new ActionRowBuilder().addComponents(categoriaId);
            const modalRow5 = new ActionRowBuilder().addComponents(emojiFuncao);
            const modalRow6 = new ActionRowBuilder().addComponents(emojiNome);

            modal.addComponents(modalRow1, modalRow2, modalRow3, modalRow5, modalRow6);

            await interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modal_add_funcao') {
            const nome = interaction.fields.getTextInputValue('nome_funcao');
            const preDescricao = interaction.fields.getTextInputValue('pre_descricao');
            let categoriaId = interaction.fields.getTextInputValue('categoria_id') || null;
            let emoji = interaction.fields.getTextInputValue('emoji_funcao') || null;
            let emojiNome = interaction.fields.getTextInputValue('emoji_nome') || null;

            const emojiRegex = /^<a?:\w+:\d+>$|^\p{Emoji}$/u;
            const emojiValido = emoji ? emojiRegex.test(emoji) : true;
            const emojiNomeValido = emojiNome ? emojiRegex.test(emojiNome) : true;

            if (!emojiValido || !emojiNomeValido) {
                return interaction.reply({
                    content: "\`<a:X_:1138761844488671305> Um dos emojis é inválido. Use um emoji padrão ou o ID de um emoji válido.\`",
                    flags: 64
                });
            }

            const funcao = {
                nome,
                preDescricao,
                descricao: "Sem descrição.",
                emoji,
                emojiNome,
                categoriaId,
                status: true
            };

            let funcoes = general.get("ticket.funcoes") || [];
            if (funcoes.length >= 25) {
                return interaction.reply({
                    content: "\`<a:X_:1138761844488671305> Você atingiu o limite de 25 Categorias.\`",
                    flags: 64
                });
            }

            funcoes.push(funcao);
            general.set("ticket.funcoes", funcoes);

            await painelticket(interaction, client);
        }

        if (customId === "add_funcao_elite") {
            const modal = new ModalBuilder()
                .setCustomId('modal_add_funcao_elite')
                .setTitle('Adicionar Categoria (Elite)');
            const nomeFuncao = new TextInputBuilder().setCustomId('nome_funcao').setLabel('Nome da Função').setStyle(TextInputStyle.Short).setRequired(true);
            const preDescricao = new TextInputBuilder().setCustomId('pre_descricao').setLabel('Pré Descrição').setStyle(TextInputStyle.Short).setRequired(true);
            const categoriaId = new TextInputBuilder().setCustomId('categoria_id').setLabel('Categoria do Ticket (Opcional)').setStyle(TextInputStyle.Short).setRequired(false);
            const emojiFuncao = new TextInputBuilder().setCustomId('emoji_funcao').setLabel('Emoji da Função (Opcional)').setStyle(TextInputStyle.Short).setRequired(false);
            const emojiNome = new TextInputBuilder().setCustomId('emoji_nome').setLabel('Emoji do Nome (Opcional)').setStyle(TextInputStyle.Short).setRequired(false);
            modal.addComponents(
                new ActionRowBuilder().addComponents(nomeFuncao),
                new ActionRowBuilder().addComponents(preDescricao),
                new ActionRowBuilder().addComponents(categoriaId),
                new ActionRowBuilder().addComponents(emojiFuncao),
                new ActionRowBuilder().addComponents(emojiNome),
            );
            await interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modal_add_funcao_elite') {
            const nome = interaction.fields.getTextInputValue('nome_funcao');
            const preDescricao = interaction.fields.getTextInputValue('pre_descricao');
            let categoriaId = interaction.fields.getTextInputValue('categoria_id') || null;
            let emoji = interaction.fields.getTextInputValue('emoji_funcao') || null;
            let emojiNome = interaction.fields.getTextInputValue('emoji_nome') || null;
            const funcao = { nome, preDescricao, descricao: "Sem descrição.", emoji, emojiNome, categoriaId, status: true };
            let funcoes = general.get("ticket_elite.funcoes") || [];
            if (funcoes.length >= 25) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305> Você atingiu o limite de 25 Categorias.\`", flags: 64 });
            }
            funcoes.push(funcao);
            general.set("ticket_elite.funcoes", funcoes);
            const { painelticketElite } = require("../../Functions/restante");
            await painelticketElite(interaction, client);
        }

        if (customId === "remover_funcao") {
            const funcoes = general.get("ticket.funcoes") || [];

            if (funcoes.length === 0) {
                return interaction.update({
                    content: "\`<a:X_:1138761844488671305> Nenhuma função configurada para remover.\`"
                });
            }

            const options = funcoes.map(funcao => ({
                label: funcao.nome,
                description: funcao.preDescricao,
                value: funcao.nome,
                ...(getSafeEmoji(funcao.emoji) ? { emoji: getSafeEmoji(funcao.emoji) } : {})
            }));

            const selectMenu = new StringSelectMenuBuilder()
                .setCustomId("select_remover_funcao")
                .setPlaceholder("Selecione uma função para remover")
                .addOptions(options);

            const row = new ActionRowBuilder().addComponents(selectMenu);

            await interaction.update({
                content: "Qual categoria deseja deletar?",
                components: [row],
                embeds: []
            });
        }

        if (customId === "remover_funcao_elite") {
            const funcoes = general.get("ticket_elite.funcoes") || [];
            if (funcoes.length === 0) {
                return interaction.update({ content: "\`<a:X_:1138761844488671305> Nenhuma função configurada para remover.\`" });
            }
            const options = funcoes.map(funcao => ({ label: funcao.nome, description: funcao.preDescricao, value: funcao.nome, ...(getSafeEmoji(funcao.emoji) ? { emoji: getSafeEmoji(funcao.emoji) } : {}) }));
            const selectMenu = new StringSelectMenuBuilder().setCustomId("select_remover_funcao_elite").setPlaceholder("Selecione uma função para remover").addOptions(options);
            const row = new ActionRowBuilder().addComponents(selectMenu);
            await interaction.update({ content: "Qual categoria deseja deletar? (Elite)", components: [row], embeds: [] });
        }

        if (customId === "select_remover_funcao") {
            const nomeFuncao = interaction.values[0];
            let funcoes = general.get("ticket.funcoes") || [];

            funcoes = funcoes.filter(funcao => funcao.nome !== nomeFuncao);
            general.set("ticket.funcoes", funcoes);

            await painelticket(interaction, client);
        }

        if (customId === "select_remover_funcao_elite") {
            const nomeFuncao = interaction.values[0];
            let funcoes = general.get("ticket_elite.funcoes") || [];
            funcoes = funcoes.filter(funcao => funcao.nome !== nomeFuncao);
            general.set("ticket_elite.funcoes", funcoes);
            const { painelticketElite } = require("../../Functions/restante");
            await painelticketElite(interaction, client);
        }

        if (customId === "postar_painel_elite") {
            const selectMenu = new ChannelSelectMenuBuilder()
                .setCustomId("select_channel_postar_painel_elite")
                .setPlaceholder("Selecione o canal para postar o Painel Elite")
                .addChannelTypes(0);
            const row = new ActionRowBuilder().addComponents(selectMenu);
            await interaction.reply({
                content: "Onde deseja setar o Painel de Elite?",
                components: [row],
                flags: 64
            });
        }

        if (customId === "postar_set_painel") {
            const selectMenu = new ChannelSelectMenuBuilder()
                .setCustomId("select_channel_postar_set_painel")
                .setPlaceholder("Selecione o canal para postar o Set Painel")
                .addChannelTypes(0);
            const row = new ActionRowBuilder().addComponents(selectMenu);
            await interaction.reply({
                content: "Onde deseja postar o Set Painel?",
                components: [row],
                flags: 64
            });
        }

        if (customId === "setpainel_sync_panel") {
            const channelId = general.get("setpainel.panel_channel_id");
            const messageIds = general.get("setpainel.panel_message_ids") || [];
            const messageId = general.get("setpainel.panel_message_id");
            if (!channelId) return interaction.reply({ content: "\`<a:X_:1138761844488671305>\` Nenhum canal salvo para o Set Painel.", flags: 64 });
            const channel = client.channels.cache.get(channelId);
            if (!channel) return interaction.reply({ content: "\`<a:X_:1138761844488671305>\` Canal salvo não encontrado. Poste novamente.", flags: 64 });

            const titulo = general.get("setpainel.aparencia.titulo") || "Central de Atendimento";
            const descricao = general.get("setpainel.aparencia.descricao") || "Clique no botão abaixo para abrir um ticket em tópico";
            const cor = general.get("setpainel.aparencia.cor") || (general.get("bot.cor") || "#00FFFF");
            const banner = general.get("setpainel.aparencia.banner") || null;
            const miniatura = general.get("setpainel.aparencia.miniatura") || null;
            const botaoCfg = general.get("setpainel.botao") || {};

            const pages = buildSingleButtonPanelV2({
                titulo,
                descricao,
                cor,
                buttonCustomId: "ticket_set",
                buttonLabel: botaoCfg.label || "Set Painel",
                buttonEmoji: botaoCfg.emoji || "🪪",
                buttonStyle: botaoCfg.style || 2,
                thumbnailUrl: miniatura || null,
                bannerUrl: banner || null,
                bannerPosition: "above"
            });

            const oldIds = (Array.isArray(messageIds) && messageIds.length) ? messageIds : (messageId ? [messageId] : []);
            const ids = await upsertV2MultiMessage(client, channel, oldIds, pages);
            general.set("setpainel.panel_message_id", ids[0]);
            general.set("setpainel.panel_message_ids", ids);
            const url = `https://discord.com/channels/${interaction.guild.id}/${channelId}/${ids[0]}`;
            return interaction.reply({ content: `\`<:certob:1492079602338762853>\` Set Painel sincronizado. (Layout V2)\n${url}`, flags: 64 });
        }

        if (customId === "open_set_menu") {
            const cfgApar = general.get("setpainel.aparencia") || {};
            const cfgBotao = general.get("setpainel.botao") || {};
            const cor = general.get("bot.cor") || "#00FFFF";
            const staffCfg = general.get("setpainel.definicoes.cargostaff");
            const staffList = Array.isArray(staffCfg)
                ? staffCfg.filter(id => interaction.guild.roles.cache.has(id)).map(id => `<@&${id}>`).join(' • ')
                : (staffCfg ? `<@&${staffCfg}>` : null);
            const card = v2Card({
                title: `${interaction.guild.name} - Menu Set`,
                description: "Escolha o que deseja gerenciar ou postar.",
                accentColor: cor,
                thumbnailUrl: cfgApar.miniatura || null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                fields: [
                    { name: "Título", value: `\`${cfgApar.titulo || "Central de Atendimento"}\`` },
                    { name: "Descrição", value: `${cfgApar.descricao || "Clique no botão abaixo para abrir um ticket em tópico"}` },
                    { name: "Cor", value: `\`${cfgApar.cor || (general.get("bot.cor") || "#00FFFF")}\`` },
                    { name: "Banner", value: cfgApar.banner ? `[Abrir Imagem](<${cfgApar.banner}>)` : "\`Não configurado\`" },
                    { name: "Miniatura", value: cfgApar.miniatura ? `[Abrir Imagem](<${cfgApar.miniatura}>)` : "\`Não configurado\`" },
                    { name: "Botão", value: `\`${cfgBotao.label || "Set Painel"}\` ${cfgBotao.emoji || "🪪"} • estilo ${cfgBotao.style || 1}` },
                    { name: "Cargos Staff", value: staffList || "\`Não configurado\`" }
                ]
            });
            const row1 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("config_set_painel").setLabel("Editar Painel").setEmoji("<:edit:1470268420305190924>").setStyle(1),
                new ButtonBuilder().setCustomId("setpainel_set_defaults_cargo").setLabel("Definir Cargo Padrão (Set)").setEmoji("<:userprotection:1423045424125575329>").setStyle(1),
                new ButtonBuilder().setCustomId("setpainel_set_logs").setLabel("Definir Logs (Set)").setEmoji("<:LogsDz7:1433365314426372157>").setStyle(1),
                new ButtonBuilder().setCustomId("setpainel_sync_panel").setLabel("Sincronizar").setEmoji("<:atthierarquia:1492065126508134451>").setStyle(2),
                new ButtonBuilder().setCustomId("postar_set_painel").setLabel("Postar").setEmoji("1302021031866929224").setStyle(1)
            );
            const row2 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("voltar00").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            await respondInteractionV2(interaction, { components: [...card, row1.toJSON(), row2.toJSON()], ephemeral: true, mode: "reply" });
            return;
        }

        if (customId === "config_set_painel") {
            const cfgApar = general.get("setpainel.aparencia") || {};
            const cfgBotao = general.get("setpainel.botao") || {};
            const cor = general.get("bot.cor") || "#00FFFF";
            const card = v2Card({
                title: `${interaction.guild.name} - Configurar Set Painel`,
                description: "Ajuste a aparência e o botão do Set Painel.",
                accentColor: cor,
                thumbnailUrl: cfgApar.miniatura || null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                fields: [
                    { name: "Título", value: `\`${cfgApar.titulo || "Central de Atendimento"}\`` },
                    { name: "Descrição", value: `${cfgApar.descricao || "Clique no botão abaixo para abrir um ticket em tópico"}` },
                    { name: "Cor", value: `\`${cfgApar.cor || (general.get("bot.cor") || "#00FFFF")}\`` },
                    { name: "Banner", value: cfgApar.banner ? `[Abrir Imagem](<${cfgApar.banner}>)` : "\`Não configurado\`" },
                    { name: "Miniatura", value: cfgApar.miniatura ? `[Abrir Imagem](<${cfgApar.miniatura}>)` : "\`Não configurado\`" },
                    { name: "Botão", value: `\`${cfgBotao.label || "Set Painel"}\` ${cfgBotao.emoji || "🪪"} • estilo ${cfgBotao.style || 1}` }
                ]
            });
            const rowA = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("setpainel_set_title").setLabel("Título").setEmoji("<:edit:1470268420305190924>").setStyle(1),
                new ButtonBuilder().setCustomId("setpainel_set_desc").setLabel("Descrição").setEmoji("<:renomearTicket:1391510356597149716>").setStyle(1),
                new ButtonBuilder().setCustomId("setpainel_set_color").setLabel("Cor").setEmoji("🎨").setStyle(1),
                new ButtonBuilder().setCustomId("setpainel_set_banner").setLabel("Banner").setEmoji("<:imgedit:1492064504899571803>").setStyle(1),
                new ButtonBuilder().setCustomId("setpainel_set_miniatura").setLabel("Miniatura").setEmoji("<:imgedit:1492064504899571803>").setStyle(1)
            );
            const rowB = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("setpainel_set_btn_label").setLabel("Nome do Botão").setEmoji("<:stockedit:1492066640836169822>").setStyle(1),
                new ButtonBuilder().setCustomId("setpainel_set_btn_emoji").setLabel("Emoji do Botão").setEmoji("😊").setStyle(1),
                new ButtonBuilder().setCustomId("setpainel_set_btn_style").setLabel("Estilo do Botão").setEmoji("<:addmembro:1492071610931347588>").setStyle(1),
                new ButtonBuilder().setCustomId("open_set_menu").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            await respondInteractionV2(interaction, { components: [...card, rowA.toJSON(), rowB.toJSON()], ephemeral: true, mode: "reply" });
            return;
        }

        

        if (customId === "elite_sync_panel") {
            const channelId = general.get("ticket_elite.panel_channel_id");
            const messageIds = general.get("ticket_elite.panel_message_ids") || [];
            const messageId = general.get("ticket_elite.panel_message_id");
            if (!channelId) return interaction.reply({ content: "\`<a:X_:1138761844488671305>\` Nenhum canal salvo para o Painel Elite.", flags: 64 });
            const channel = client.channels.cache.get(channelId);
            if (!channel) return interaction.reply({ content: "\`<a:X_:1138761844488671305>\` Canal salvo não encontrado. Poste novamente.", flags: 64 });

            const titulo = general.get("ticket_elite.aparencia.titulo") || "Central de atendimento";
            const descricao = general.get("ticket_elite.aparencia.descricao") || "Bem-vindo à central de Ticket";
            const cor = general.get("ticket_elite.aparencia.cor") || "#2E0854";
            const banner = general.get("ticket_elite.aparencia.banner") || null;
            const miniatura = general.get("ticket_elite.aparencia.miniatura") || null;
            const botaoCfg = general.get("ticket_elite.botao") || { emoji: "1246953338541441036", style: 1, label: "Ser Elite" };

            const pages = buildSingleButtonPanelV2({
                titulo,
                descricao,
                cor: general.get("bot.cor") || cor,
                buttonCustomId: "elite_ticket_elite",
                buttonLabel: botaoCfg.label || "Ser Elite",
                buttonEmoji: botaoCfg.emoji || null,
                buttonStyle: botaoCfg.style || 2,
                thumbnailUrl: miniatura || null,
                bannerUrl: banner || null,
                bannerPosition: "below",
                ctaPosition: "below_banner"
            });

            const oldIds = (Array.isArray(messageIds) && messageIds.length) ? messageIds : (messageId ? [messageId] : []);
            const ids = await upsertV2MultiMessage(client, channel, oldIds, pages);
            general.set("ticket_elite.panel_message_id", ids[0]);
            general.set("ticket_elite.panel_message_ids", ids);
            const url = `https://discord.com/channels/${interaction.guild.id}/${channelId}/${ids[0]}`;
            return interaction.reply({ content: `\`<:certob:1492079602338762853>\` Painel Elite sincronizado. (Layout V2)\n${url}`, flags: 64 });
        }

        if (customId === "select_channel_postar_painel_elite") {
            const channelId = interaction.values[0];
            const channel = client.channels.cache.get(channelId);
            if (!channel) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305> Canal inválido.\`", flags: 64 });
            }
            const titulo = general.get("ticket_elite.aparencia.titulo") || "Central de atendimento";
            const descricao = general.get("ticket_elite.aparencia.descricao") || "Bem-vindo à central de Ticket\n\nPara virar Elite basta abrir ticket em baixo\n⬢ mínimo 16 anos\n⬢ clip\n⬢ habilidade/disponibilidade";
            const cor = general.get("ticket_elite.aparencia.cor") || "#2E0854";
            const banner = general.get("ticket_elite.aparencia.banner") || null;
            const miniatura = general.get("ticket_elite.aparencia.miniatura") || null;
            const botaoCfg = general.get("ticket_elite.botao") || { emoji: "1246953338541441036", style: 1, label: "Ser Elite" };
            const usarV2 = general.get("ui.v2") === true;
            if (usarV2) {
                try {
                    const pages = buildSingleButtonPanelV2({
                        titulo,
                        descricao,
                        cor: general.get("bot.cor") || cor,
                        buttonCustomId: "elite_ticket_elite",
                        buttonLabel: botaoCfg.label || "Ser Elite",
                        buttonEmoji: botaoCfg.emoji || null,
                        buttonStyle: botaoCfg.style || 2,
                        thumbnailUrl: miniatura || null,
                        bannerUrl: banner || null,
                        bannerPosition: "below",
                        ctaPosition: "below_banner"
                    });
                    const oldCh = general.get("ticket_elite.panel_channel_id");
                    const oldIds = oldCh === channelId ? (general.get("ticket_elite.panel_message_ids") || []) : [];
                    const ids = await upsertV2MultiMessage(client, channel, oldIds, pages);
                    if (!Array.isArray(ids) || !ids.length) {
                        return interaction.update({ content: "\`<a:X_:1138761844488671305>\` Falha ao postar o painel (V2).", components: [] });
                    }
                    general.set("ticket_elite.panel_message_id", ids[0]);
                    general.set("ticket_elite.panel_message_ids", ids);
                    general.set("ticket_elite.panel_channel_id", channelId);
                    const url = `https://discord.com/channels/${interaction.guild.id}/${channelId}/${ids[0]}`;
                    await interaction.update({ content: `\`<:certob:1492079602338762853>\` Painel Elite postado em <#${channelId}>. (Layout V2)\n${url}`, components: [] });
                    return;
                } catch (e) {
                    await reportSwallowedError(client, interaction, "painelconfig:postar_painel_elite_v2", e);
                    return interaction.update({ content: "\`<a:X_:1138761844488671305>\` Erro ao postar o painel Elite (V2).", components: [] });
                }
            }
            return interaction.update({ content: "\`<a:X_:1138761844488671305>\` UI V2 obrigatório para postar o painel.", components: [] });
        }

        if (customId === "select_channel_postar_set_painel") {
            const channelId = interaction.values[0];
            const channel = client.channels.cache.get(channelId);
            if (!channel) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305> Canal inválido.\`", flags: 64 });
            }
            const titulo = general.get("setpainel.aparencia.titulo") || "Central de Atendimento";
            const descricao = general.get("setpainel.aparencia.descricao") || "Clique no botão abaixo para abrir um ticket em tópico";
            const cor = general.get("setpainel.aparencia.cor") || (general.get("bot.cor") || "#00FFFF");
            const banner = general.get("setpainel.aparencia.banner") || null;
            const miniatura = general.get("setpainel.aparencia.miniatura") || null;
            const botaoCfg = general.get("setpainel.botao") || {};
            const pages = buildSingleButtonPanelV2({
                titulo,
                descricao,
                cor,
                buttonCustomId: "ticket_set",
                buttonLabel: botaoCfg.label || "Set Painel",
                buttonEmoji: botaoCfg.emoji || "🪪",
                buttonStyle: botaoCfg.style || 2,
                thumbnailUrl: miniatura || null,
                bannerUrl: banner || null,
                bannerPosition: "above"
            });
            const oldCh = general.get("setpainel.panel_channel_id");
            const oldIds = oldCh === channelId ? (general.get("setpainel.panel_message_ids") || []) : [];
            const ids = await upsertV2MultiMessage(client, channel, oldIds, pages);
            general.set("setpainel.panel_channel_id", channelId);
            general.set("setpainel.panel_message_id", ids[0]);
            general.set("setpainel.panel_message_ids", ids);
            const url = `https://discord.com/channels/${interaction.guild.id}/${channelId}/${ids[0]}`;
            return interaction.update({ content: `\`<:certob:1492079602338762853>\` Set Painel postado em <#${channelId}>. (Layout V2)\n${url}`, components: [] });
        }

        if (customId === "setpainel_preview") {
            const titulo = general.get("setpainel.aparencia.titulo") || "Central de Atendimento";
            const descricao = general.get("setpainel.aparencia.descricao") || "Clique no botão abaixo para abrir um ticket em tópico";
            const cor = general.get("setpainel.aparencia.cor") || (general.get("bot.cor") || "#00FFFF");
            const banner = general.get("setpainel.aparencia.banner") || null;
            const miniatura = general.get("setpainel.aparencia.miniatura") || null;
            const botaoCfg = general.get("setpainel.botao") || {};
            if (!interaction.channel || !interaction.channel.isTextBased()) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305>\` Canal atual inválido para prévia.", flags: 64 });
            }
            const pages = buildSingleButtonPanelV2({
                titulo,
                descricao,
                cor,
                buttonCustomId: "preview_setpainel_btn",
                buttonLabel: botaoCfg.label || "Set Painel",
                buttonEmoji: botaoCfg.emoji || "🪪",
                buttonStyle: botaoCfg.style || 2,
                disabled: true,
                thumbnailUrl: miniatura || null,
                bannerUrl: banner || null,
                bannerPosition: "above"
            });
            const ids = await upsertV2MultiMessage(client, interaction.channel, [], pages);
            const url = `https://discord.com/channels/${interaction.guild.id}/${interaction.channel.id}/${ids[0]}`;
            return interaction.reply({ content: `Prévia do Set Painel (Layout V2): ${url}`, flags: 64 });
        }

        if (customId === "setpainel_remove_panel") {
            const channelId = general.get("setpainel.panel_channel_id");
            const messageId = general.get("setpainel.panel_message_id");
            const messageIds = general.get("setpainel.panel_message_ids") || [];
            if (!channelId || !messageId) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305> Nenhum painel setado para remover.\`", flags: 64 });
            }
            const channel = client.channels.cache.get(channelId);
            if (!channel) {
                general.delete("setpainel.panel_channel_id");
                general.delete("setpainel.panel_message_id");
                general.delete("setpainel.panel_message_ids");
                return interaction.reply({ content: "\`⚠️ Canal não encontrado; referências limpas.\`", flags: 64 });
            }
            try {
                const ids = Array.isArray(messageIds) && messageIds.length ? messageIds : [messageId];
                for (const id of ids) {
                    const msg = await channel.messages.fetch(id).catch(() => null);
                    if (msg) await msg.delete().catch(() => null);
                }
            } catch (e) {
                await reportSwallowedError(client, interaction, "painelconfig:setpainel_remove_panel", e);
            }
            general.delete("setpainel.panel_channel_id");
            general.delete("setpainel.panel_message_id");
            general.delete("setpainel.panel_message_ids");
            return interaction.reply({ content: "\`<:certob:1492079602338762853> Painel removido.\`", flags: 64 });
        }

        if (customId === "setpainel_set_defaults_cargo") {
            const atuais = general.get("setpainel.definicoes.cargostaff") || [];
            const lista = Array.isArray(atuais)
                ? atuais.filter(id => interaction.guild.roles.cache.has(id)).map(id => `<@&${id}>`).join(' • ')
                : (atuais ? `<@&${atuais}>` : "\`Nenhum\`");
            const rowBtns = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("setpainel_staff_add").setLabel("Adicionar Cargo").setEmoji("➕").setStyle(3),
                new ButtonBuilder().setCustomId("setpainel_staff_remove").setLabel("Remover Cargo").setEmoji("➖").setStyle(4)
            );
            return interaction.reply({ content: `Cargos atuais: ${lista}`, components: [rowBtns], flags: 64 });
        }
        if (customId === "setpainel_staff_add") {
            const selectMenu = new RoleSelectMenuBuilder()
                .setCustomId("setpainel_staff_add_select")
                .setPlaceholder("Selecione cargos para adicionar")
                .setMinValues(1)
                .setMaxValues(5);
            const row = new ActionRowBuilder().addComponents(selectMenu);
            return interaction.update({ content: "Selecione cargos para adicionar:", components: [row], embeds: [] });
        }
        if (customId === "setpainel_staff_add_select") {
            const atuais = general.get("setpainel.definicoes.cargostaff") || [];
            const novos = interaction.values || [];
            const merged = Array.from(new Set([...(Array.isArray(atuais) ? atuais : [atuais]).filter(Boolean), ...novos]));
            general.set("setpainel.definicoes.cargostaff", merged);
            return interaction.update({ content: "\`<:certob:1492079602338762853> Cargos adicionados ao staff (Set).\`", components: [], embeds: [] });
        }
        if (customId === "setpainel_staff_remove") {
            const selectMenu = new RoleSelectMenuBuilder()
                .setCustomId("setpainel_staff_remove_select")
                .setPlaceholder("Selecione cargos para remover")
                .setMinValues(1)
                .setMaxValues(5);
            const row = new ActionRowBuilder().addComponents(selectMenu);
            return interaction.update({ content: "Selecione cargos para remover:", components: [row], embeds: [] });
        }
        if (customId === "setpainel_staff_remove_select") {
            const atuais = general.get("setpainel.definicoes.cargostaff") || [];
            const remover = interaction.values || [];
            const atuaisArr = Array.isArray(atuais) ? atuais : (atuais ? [atuais] : []);
            const result = atuaisArr.filter(id => !remover.includes(id));
            general.set("setpainel.definicoes.cargostaff", result);
            return interaction.update({ content: "\`<:certob:1492079602338762853> Cargos removidos do staff (Set).\`", components: [], embeds: [] });
        }
        if (customId === "setpainel_set_defaults_cargo_select") {
            const roleIds = interaction.values;
            general.set("setpainel.definicoes.cargostaff", roleIds);
            return interaction.update({ content: "\`<:certob:1492079602338762853> Cargo(s) padrão do Set definidos.\`", embeds: [], components: [] });
        }

        if (customId === "setpainel_set_logs") {
            const channelSelectMenu = new ChannelSelectMenuBuilder()
                .setCustomId("setpainel_set_logs_select")
                .setPlaceholder("Selecione o canal de logs (Set)")
                .addChannelTypes(0)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(channelSelectMenu);
            return interaction.reply({ content: "Selecione o canal de logs para o Set:", components: [row], flags: 64 });
        }
        if (customId === "setpainel_set_logs_select") {
            const canalId = interaction.values[0];
            general.set("setpainel.definicoes.logsstaff", canalId);
            return interaction.update({ content: "\`<:certob:1492079602338762853> Canal de logs (Set) definido.\`", embeds: [], components: [] });
        }

        if (customId === "setpainel_upload_banner") {
            await interaction.reply({ content: "Envie a imagem do banner neste canal em até 60s.", flags: 64 });
            const filter = (m) => m.author.id === interaction.user.id && m.attachments.size > 0;
            try {
                const collected = await interaction.channel.awaitMessages({ filter, max: 1, time: 60000 });
                if (!collected.size) {
                    return interaction.followUp({ content: "\`❌ Tempo esgotado. Nenhuma imagem recebida.\`", flags: 64 });
                }
                const att = collected.first().attachments.first();
                const url = att?.url;
                if (!url) {
                    return interaction.followUp({ content: "\`<a:X_:1138761844488671305> Não foi possível ler a imagem.\`", flags: 64 });
                }
                general.set("setpainel.aparencia.banner", url);
                return interaction.followUp({ content: "\`<:certob:1492079602338762853> Banner atualizado via upload.\`", flags: 64 });
            } catch {
                return interaction.followUp({ content: "\`<a:X_:1138761844488671305> Ocorreu um erro ao coletar a imagem.\`", flags: 64 });
            }
        }

        if (customId === "setpainel_upload_miniatura") {
            await interaction.reply({ content: "Envie a imagem da miniatura neste canal em até 60s.", flags: 64 });
            const filter = (m) => m.author.id === interaction.user.id && m.attachments.size > 0;
            try {
                const collected = await interaction.channel.awaitMessages({ filter, max: 1, time: 60000 });
                if (!collected.size) {
                    return interaction.followUp({ content: "\`❌ Tempo esgotado. Nenhuma imagem recebida.\`", flags: 64 });
                }
                const att = collected.first().attachments.first();
                const url = att?.url;
                if (!url) {
                    return interaction.followUp({ content: "\`<a:X_:1138761844488671305> Não foi possível ler a imagem.\`", flags: 64 });
                }
                general.set("setpainel.aparencia.miniatura", url);
                return interaction.followUp({ content: "\`<:certob:1492079602338762853> Miniatura atualizada via upload.\`", flags: 64 });
            } catch {
                return interaction.followUp({ content: "\`<a:X_:1138761844488671305> Ocorreu um erro ao coletar a imagem.\`", flags: 64 });
            }
        }

        if (customId === "setpainel_set_title") {
            const modal = new ModalBuilder().setCustomId('modal_setpainel_title').setTitle('Título Set Painel');
            const input = new TextInputBuilder().setCustomId('sp_title').setLabel('Título').setStyle(TextInputStyle.Short).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_setpainel_title') {
            const v = interaction.fields.getTextInputValue('sp_title');
            const cfg = general.get("setpainel.aparencia") || {};
            cfg.titulo = v;
            general.set("setpainel.aparencia", cfg);
            return interaction.reply({ content: "\`<:certob:1492079602338762853> Título atualizado (Set Painel).\`", flags: 64 });
        }

        if (customId === "setpainel_set_desc") {
            const modal = new ModalBuilder().setCustomId('modal_setpainel_desc').setTitle('Descrição Set Painel');
            const input = new TextInputBuilder().setCustomId('sp_desc').setLabel('Descrição').setStyle(TextInputStyle.Paragraph).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_setpainel_desc') {
            const v = interaction.fields.getTextInputValue('sp_desc');
            const cfg = general.get("setpainel.aparencia") || {};
            cfg.descricao = v;
            general.set("setpainel.aparencia", cfg);
            return interaction.reply({ content: "\`<:certob:1492079602338762853> Descrição atualizada (Set Painel).\`", flags: 64 });
        }

        if (customId === "setpainel_set_color") {
            const modal = new ModalBuilder().setCustomId('modal_setpainel_color').setTitle('Cor Set Painel');
            const input = new TextInputBuilder().setCustomId('sp_color').setLabel('Hex ou nome').setStyle(TextInputStyle.Short).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_setpainel_color') {
            const v = interaction.fields.getTextInputValue('sp_color');
            const cfg = general.get("setpainel.aparencia") || {};
            cfg.cor = v;
            general.set("setpainel.aparencia", cfg);
            return interaction.reply({ content: "\`<:certob:1492079602338762853> Cor atualizada (Set Painel).\`", flags: 64 });
        }

        if (customId === "setpainel_set_banner") {
            const modal = new ModalBuilder().setCustomId('modal_setpainel_banner').setTitle('Banner Set Painel');
            const input = new TextInputBuilder().setCustomId('sp_banner').setLabel('URL da imagem').setStyle(TextInputStyle.Short).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_setpainel_banner') {
            const v = interaction.fields.getTextInputValue('sp_banner');
            const cfg = general.get("setpainel.aparencia") || {};
            cfg.banner = v;
            general.set("setpainel.aparencia", cfg);
            return interaction.reply({ content: "\`<:certob:1492079602338762853> Banner atualizado (Set Painel).\`", flags: 64 });
        }

        if (customId === "setpainel_set_miniatura") {
            const modal = new ModalBuilder().setCustomId('modal_setpainel_miniatura').setTitle('Miniatura Set Painel');
            const input = new TextInputBuilder().setCustomId('sp_miniatura').setLabel('URL da imagem').setStyle(TextInputStyle.Short).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_setpainel_miniatura') {
            const v = interaction.fields.getTextInputValue('sp_miniatura');
            const cfg = general.get("setpainel.aparencia") || {};
            cfg.miniatura = v;
            general.set("setpainel.aparencia", cfg);
            return interaction.reply({ content: "\`<:certob:1492079602338762853> Miniatura atualizada (Set Painel).\`", flags: 64 });
        }

        if (customId === "setpainel_set_btn_label") {
            const modal = new ModalBuilder().setCustomId('modal_setpainel_btn_label').setTitle('Nome do Botão (Set Painel)');
            const input = new TextInputBuilder().setCustomId('sp_btn_label').setLabel('Nome do botão').setStyle(TextInputStyle.Short).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_setpainel_btn_label') {
            const v = interaction.fields.getTextInputValue('sp_btn_label');
            const cfg = general.get("setpainel.botao") || {};
            cfg.label = v;
            general.set("setpainel.botao", cfg);
            return interaction.reply({ content: "\`<:certob:1492079602338762853> Nome do botão atualizado.\`", flags: 64 });
        }

        if (customId === "setpainel_set_btn_emoji") {
            const modal = new ModalBuilder().setCustomId('modal_setpainel_btn_emoji').setTitle('Emoji do Botão (Set Painel)');
            const input = new TextInputBuilder().setCustomId('sp_btn_emoji').setLabel('Emoji').setStyle(TextInputStyle.Short).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_setpainel_btn_emoji') {
            const v = interaction.fields.getTextInputValue('sp_btn_emoji');
            const cfg = general.get("setpainel.botao") || {};
            cfg.emoji = v;
            general.set("setpainel.botao", cfg);
            return interaction.reply({ content: "\`<:certob:1492079602338762853> Emoji do botão atualizado.\`", flags: 64 });
        }

        if (customId === "setpainel_set_btn_style") {
            const selectMenu = new StringSelectMenuBuilder()
                .setCustomId("setpainel_btn_style_select")
                .setPlaceholder("Selecione a cor do botão")
                .addOptions(
                    { label: "Primary (Azul)", value: "1" },
                    { label: "Secondary (Cinza)", value: "2" },
                    { label: "Success (Verde)", value: "3" },
                    { label: "Danger (Vermelho)", value: "4" },
                );
            const row = new ActionRowBuilder().addComponents(selectMenu);
            await interaction.reply({ content: "Escolha o estilo do botão:", components: [row], flags: 64 });
        }
        if (customId === "setpainel_btn_style_select") {
            const style = Number(interaction.values[0]);
            const cfg = general.get("setpainel.botao") || {};
            cfg.style = style;
            general.set("setpainel.botao", cfg);
            return interaction.update({ content: "\`<:certob:1492079602338762853> Estilo do botão atualizado.\`", embeds: [], components: [] });
        }
        

        if (customId === "elite_open_mode") {
            const atual = general.get("ticket_elite.statusabertura") || false;
            const novo = !atual;
            general.set("ticket_elite.statusabertura", novo);
            if (!novo) {
                const selectMenu = new ChannelSelectMenuBuilder()
                    .setCustomId("elite_select_category")
                    .setPlaceholder("Selecione a categoria dos tickets Elite")
                    .addChannelTypes(4);
                const row = new ActionRowBuilder().addComponents(selectMenu);
                return interaction.reply({ content: "Selecione a categoria para abrir os tickets Elite:", components: [row], flags: 64 });
            } else {
                const { gerenciarpainelElite } = require("../../Functions/painel");
                return gerenciarpainelElite(interaction, client);
            }
        }

        if (customId === "elite_select_category") {
            const categoriaId = interaction.values[0];
            general.set("ticket_elite.definicoes.categoriaticket", categoriaId);
            const { gerenciarpainelElite } = require("../../Functions/painel");
            return gerenciarpainelElite(interaction, client);
        }

        if (customId === "elite_set_staff_roles") {
            const selectMenu = new RoleSelectMenuBuilder()
                .setCustomId("elite_select_staff_roles")
                .setPlaceholder("Selecione cargos responsáveis pelo atendimento")
                .setMinValues(1)
                .setMaxValues(5);
            const row = new ActionRowBuilder().addComponents(selectMenu);
            return interaction.reply({ content: "Selecione os cargos que irão gerenciar os tickets Elite:", components: [row], flags: 64 });
        }

        if (customId === "elite_select_staff_roles") {
            const roleIds = interaction.values;
            general.set("ticket_elite.definicoes.cargostaff", roleIds);
            const { gerenciarpainelElite } = require("../../Functions/painel");
            return gerenciarpainelElite(interaction, client);
        }

        if (customId === "elite_set_logs") {
            const channelSelectMenu = new ChannelSelectMenuBuilder()
                .setCustomId("elite_logs_select")
                .setPlaceholder("Selecione o canal de logs/transcripts (Elite)")
                .addChannelTypes(0)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(channelSelectMenu);
            return interaction.reply({
                content: "Selecione o canal de logs/transcripts para o Elite:",
                components: [row],
                flags: 64
            });
        }

        if (customId === "elite_logs_select") {
            const canalselecionado = interaction.values[0];
            general.set("ticket_elite.definicoes.logsstaff", canalselecionado);
            const { gerenciarpainelElite } = require("../../Functions/painel");
            return gerenciarpainelElite(interaction, client);
        }

        if (customId === "config_hierarquia") {
            const intervalMs = Number(general.get("hierarquia.interval_ms")) || 18000000;
            const intervalHours = (intervalMs / (1000 * 60 * 60)).toFixed(1);
            const card = v2Card({
                title: `${interaction.guild.name} - Hierarquia`,
                description: `Selecione qual hierarquia deseja configurar.\n\n**Intervalo de Atualização:** \`${intervalHours} horas\``,
                accentColor: general.get("bot.cor") || "#00FFFF",
                thumbnailUrl: null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
            });
            const row1 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("hierarquia_gerencia_btn").setLabel("Hierarquia Gerência").setEmoji("<:staff2:1492067945655046216>").setStyle(1),
                new ButtonBuilder().setCustomId("hierarquia_elite_btn").setLabel("Hierarquia Elite").setEmoji("<a:diamond:1451071371324035072>").setStyle(1),
                new ButtonBuilder().setCustomId("hierarquia_call_btn").setLabel("Hierarquia Call").setEmoji("📞").setStyle(1),
                new ButtonBuilder().setCustomId("hierarquia_recrutamento_btn").setLabel("Hierarquia Recrutamento").setEmoji("📋").setStyle(1),
                new ButtonBuilder().setCustomId("hierarquia_feminina_btn").setLabel("Hierarquia Feminina").setEmoji("♀️").setStyle(1)
            );
            const row2 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("hierarquia_set_interval").setLabel("Definir Intervalo").setEmoji("<:hourglass:1423778275943256206>").setStyle(2),
                new ButtonBuilder().setCustomId("voltar00").setEmoji("1246953097033416805").setStyle(2)
            );
            await respondInteractionV2(interaction, { components: [...card, row1.toJSON(), row2.toJSON()], mode: "update" });
            return;
        }

        if (customId === "hierarquia_gerencia_btn") return renderHierarquiaConfig(interaction, client, "gerencia");
        if (customId === "hierarquia_elite_btn") return renderHierarquiaConfig(interaction, client, "elite");
        if (customId === "hierarquia_call_btn") return renderHierarquiaConfig(interaction, client, "call");
        if (customId === "hierarquia_recrutamento_btn") return renderHierarquiaConfig(interaction, client, "recrutamento");
        if (customId === "hierarquia_feminina_btn") return renderHierarquiaConfig(interaction, client, "feminina");

        if (customId === "hierarquia_set_interval") {
            const modal = new ModalBuilder().setCustomId('modal_hierarquia_interval').setTitle('Intervalo de Atualização');
            const input = new TextInputBuilder()
                .setCustomId('campo_intervalo')
                .setLabel('Intervalo em HORAS (ex: 5)')
                .setPlaceholder('Mínimo 0.1 (6 min)')
                .setStyle(TextInputStyle.Short)
                .setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modal_hierarquia_interval') {
            const horas = parseFloat(interaction.fields.getTextInputValue('campo_intervalo').replace(',', '.'));
            if (isNaN(horas) || horas < 0.1) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305> Intervalo inválido. Mínimo 0.1 horas.\`", flags: 64 });
            }
            const ms = Math.floor(horas * 60 * 60 * 1000);
            general.set("hierarquia.interval_ms", ms);
            return interaction.reply({ content: `\`<:certob:1492079602338762853> Intervalo de atualização definido para ${horas} horas. O bot precisará ser reiniciado para aplicar a mudança no temporizador automático.\``, flags: 64 });
        }

        // --- GESTÃO DE HIERARQUIAS (GENERALIZADO) ---
        const hierarquiaPrefixes = ["hierarquia_ger", "hierarquia_el", "hierarquia_call", "hierarquia_rec", "hierarquia_fem"];
        const matchedPrefix = hierarquiaPrefixes.find(p => customId.startsWith(p + "_"));
        
        if (matchedPrefix) {
            const tipo = 
                matchedPrefix === "hierarquia_ger" ? "gerencia" :
                matchedPrefix === "hierarquia_el" ? "elite" :
                matchedPrefix === "hierarquia_call" ? "call" :
                matchedPrefix === "hierarquia_rec" ? "recrutamento" : "feminina";
            
            const action = customId.replace(matchedPrefix + "_", "");
            const cfg = general.get(`hierarquia.${tipo}`) || {};

            if (action === "titulo") {
                const modal = new ModalBuilder().setCustomId(`modal_hierarquia_${tipo}_titulo`).setTitle(`Título Hierarquia (${tipo})`);
                const input = new TextInputBuilder().setCustomId('campo_titulo').setLabel('Título').setStyle(TextInputStyle.Short).setRequired(true).setValue(cfg.titulo || "");
                modal.addComponents(new ActionRowBuilder().addComponents(input));
                return interaction.showModal(modal);
            }

            if (action === "desc") {
                const modal = new ModalBuilder().setCustomId(`modal_hierarquia_${tipo}_desc`).setTitle(`Descrição Hierarquia (${tipo})`);
                const input = new TextInputBuilder().setCustomId('campo_desc').setLabel('Descrição').setStyle(TextInputStyle.Paragraph).setRequired(true).setValue(cfg.descricao || "");
                modal.addComponents(new ActionRowBuilder().addComponents(input));
                return interaction.showModal(modal);
            }

            if (action === "add") {
                await interaction.deferReply({ flags: 64 });
                const selectMenu = new RoleSelectMenuBuilder()
                    .setCustomId(`${matchedPrefix}_add_select`)
                    .setPlaceholder(`Selecione cargos para a hierarquia (${tipo})`)
                    .setMinValues(1)
                    .setMaxValues(10);
                const row = new ActionRowBuilder().addComponents(selectMenu);
                return interaction.editReply({ content: "Selecione os cargos:", components: [row] });
            }

            if (action === "add_select") {
                const atuais = Array.isArray(cfg.roles) ? cfg.roles : [];
                const novos = interaction.values || [];
                const merged = Array.from(new Set([...atuais, ...novos]));
                cfg.roles = merged;
                general.set(`hierarquia.${tipo}`, cfg);
                return renderHierarquiaConfig(interaction, client, tipo);
            }

            if (action === "remove") {
                await interaction.deferReply({ flags: 64 });
                const selectMenu = new RoleSelectMenuBuilder()
                    .setCustomId(`${matchedPrefix}_remove_select`)
                    .setPlaceholder(`Selecione cargos para remover (${tipo})`)
                    .setMinValues(1)
                    .setMaxValues(10);
                const row = new ActionRowBuilder().addComponents(selectMenu);
                return interaction.editReply({ content: "Selecione cargos para remover:", components: [row] });
            }

            if (action === "remove_select") {
                const atuais = Array.isArray(cfg.roles) ? cfg.roles : [];
                const remover = interaction.values || [];
                cfg.roles = atuais.filter(id => !remover.includes(id));
                general.set(`hierarquia.${tipo}`, cfg);
                return renderHierarquiaConfig(interaction, client, tipo);
            }

            if (action === "generate") {
                await interaction.deferReply({ flags: 64 });
                const res = await atualizarHierarquia(client, tipo);
                if (!res?.ok) {
                return interaction.editReply({ content: `\`❌\` Não consegui gerar a hierarquia.\nMotivo: ${formatHierarquiaPostError(res?.error || res)}` });
                }
                return interaction.editReply({ content: "\`<:certob:1492079602338762853> Hierarquia gerada/atualizada com sucesso.\`" });
            }
        }

        if (interaction.isModalSubmit() && customId.startsWith("modal_hierarquia_") && (customId.endsWith("_titulo") || customId.endsWith("_desc"))) {
            const parts = customId.split("_");
            const tipo = parts[2]; // modal_hierarquia_TIPO_titulo
            const action = parts[3];
            const cfg = general.get(`hierarquia.${tipo}`) || {};
            
            if (action === "titulo") {
                cfg.titulo = interaction.fields.getTextInputValue('campo_titulo');
            } else {
                cfg.descricao = interaction.fields.getTextInputValue('campo_desc');
            }
            
            general.set(`hierarquia.${tipo}`, cfg);
            return renderHierarquiaConfig(interaction, client, tipo);
        }

        if (customId.startsWith("post_hierarquia_") && !customId.endsWith("_select")) {
            const tipo = customId.replace("post_hierarquia_", "");
            const select = new ChannelSelectMenuBuilder()
                .setCustomId(`post_hierarquia_${tipo}_select`)
                .setPlaceholder("Selecione o canal para postar (texto)")
                .addChannelTypes(0)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione o canal:", components: [row], flags: 64 });
        }

        if (customId.startsWith("post_hierarquia_") && customId.endsWith("_select")) {
            await interaction.deferUpdate();
            const tipo = customId.replace("post_hierarquia_", "").replace("_select", "");
            const canalId = interaction.values[0];
            const cfg = general.get(`hierarquia.${tipo}`) || {};
            const antigos = Array.isArray(cfg.post_message_ids) ? cfg.post_message_ids : (cfg.post_message_id ? [cfg.post_message_id] : []);
            const oldChannelId = cfg.post_channel_id;
            
            if (antigos.length) {
                const chId = oldChannelId || canalId;
                const ch = interaction.guild.channels.cache.get(chId);
                if (ch && ch.isTextBased()) {
                    for (const mid of antigos) {
                        try {
                            const m = await ch.messages.fetch(mid).catch(() => null);
                            if (m && m.deletable) await m.delete().catch(() => null);
                        } catch {}
                    }
                }
            }
            
            cfg.post_channel_id = canalId;
            cfg.post_message_id = null;
            cfg.post_message_ids = [];
            general.set(`hierarquia.${tipo}`, cfg);
            
            const res = await atualizarHierarquia(client, tipo);
            if (!res?.ok) {
                return interaction.followUp({ content: `\`❌\` Não consegui postar a hierarquia.\nMotivo: ${formatHierarquiaPostError(res?.error || res)}\nCanal: <#${canalId}>`, flags: 64 });
            }
            const url = res?.url ? `\n${res.url}` : "";
            await interaction.followUp({ content: `\`<:certob:1492079602338762853>\` Hierarquia postada (Layout V2).\nCanal: <#${canalId}>${url}`, flags: 64 });
            return;
        }

        if (customId.startsWith("hierarquia_refresh_")) {
            try {
                if (!interaction.deferred && !interaction.replied) {
                    await interaction.deferReply({ flags: 64 }).catch(() => null);
                }
                if (!isOwner(interaction.user.id)) {
                    return interaction.editReply({ content: "\`<a:X_:1138761844488671305> Você não tem permissão para atualizar.\`" }).catch(() => null);
                }
                const tipo = customId.replace("hierarquia_refresh_", "");
                const res = await atualizarHierarquia(client, tipo);
                if (!res?.ok) {
                    return interaction.editReply({ content: `\`❌\` Não consegui atualizar.\nMotivo: ${formatHierarquiaPostError(res?.error || res)}` }).catch(() => null);
                }
                const channelId = res?.channelId || (general.get(`hierarquia.${tipo}`)?.post_channel_id) || null;
                const url = res?.url ? `\n${res.url}` : "";
                const where = channelId ? `\nCanal: <#${channelId}>` : "";
                return interaction.editReply({ content: `\`<:certob:1492079602338762853>\` Hierarquia atualizada.${where}${url}` }).catch(() => null);
            } catch (e) {
                try {
                    if (interaction.deferred || interaction.replied) {
                        await interaction.editReply({ content: `\`❌\` Erro ao atualizar.\nMotivo: ${formatHierarquiaPostError(e)}` }).catch(() => null);
                    } else {
                        await interaction.reply({ content: `\`❌\` Erro ao atualizar.\nMotivo: ${formatHierarquiaPostError(e)}`, flags: 64 }).catch(() => null);
                    }
                } catch {}
                return;
            }
        }

        if (customId === "config_setagem") {
            const cargoId = general.get("setagem.roleId");
            const canalId = general.get("setagem.panel_channel_id");
            const tituloCfg = (general.get("setagem.aparencia.titulo") || "Setagem");
            const descCfg = (general.get("setagem.aparencia.descricao") || "Clique no botão abaixo para realizar sua setagem.\nAo confirmar, você receberá um cargo e seu nome será atualizado.");
            const bannerCfg = general.get("setagem.aparencia.banner") || null;
            const miniCfg = general.get("setagem.aparencia.miniatura") || null;
            const botaoCfg = general.get("setagem.botao") || {};
            const logsId = general.get("setagem.logs_channel_id");
            const desc = [
                "Defina as configurações do painel de setagem.",
                "",
                `**Título:** \`${tituloCfg}\``,
                `**Descrição:** \`${descCfg}\``,
                `**Botão:** \`${botaoCfg.label || "Setagem"}\` ${botaoCfg.emoji || "🪪"}`,
                `**Cargo:** ${cargoId ? `<@&${cargoId}>` : "\`🔴 Não configurado.\`"}`,
                `**Painel:** ${canalId ? `<#${canalId}>` : "\`🔴 Não postado.\`"}`,
                `**Logs:** ${logsId ? `<#${logsId}>` : "\`🔴 Não configurado.\`"}`,
                `**Banner:** ${bannerCfg ? `<${bannerCfg}>` : "\`🔴 Não configurado.\`"}`,
                `**Miniatura:** ${miniCfg ? `<${miniCfg}>` : "\`🔴 Não configurado.\`"}`
            ].join("\n");
            const card = v2Card({
                title: `${interaction.guild.name} - ${tituloCfg}`,
                description: desc,
                accentColor: general.get("bot.cor") || "#00FFFF",
                thumbnailUrl: miniCfg || null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
            });
            const row1 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("setagem_set_titulo").setLabel("Título").setEmoji("<:edit:1470268420305190924>").setStyle(1),
                new ButtonBuilder().setCustomId("setagem_set_desc").setLabel("Descrição").setEmoji("<:renomearTicket:1391510356597149716>").setStyle(1),
                new ButtonBuilder().setCustomId("setagem_set_btn_label").setLabel("Nome do Botão").setEmoji("<:stockedit:1492066640836169822>").setStyle(1),
                new ButtonBuilder().setCustomId("setagem_set_btn_emoji").setLabel("Emoji do Botão").setEmoji("😊").setStyle(1),
                new ButtonBuilder().setCustomId("setagem_definir_cargo").setLabel("Definir Cargo").setEmoji("<:userprotection:1423045424125575329>").setStyle(1)
            );
            const row2 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("setagem_definir_logs").setLabel("Definir Logs").setEmoji("<:LogsDz7:1433365314426372157>").setStyle(1),
                new ButtonBuilder().setCustomId("setagem_media_menu").setLabel("Banner / Miniatura").setEmoji("<:imgedit:1492064504899571803>").setStyle(1),
                new ButtonBuilder().setCustomId("setagem_sync_panel").setLabel("Sincronizar").setEmoji("<:atthierarquia:1492065126508134451>").setStyle(2),
                new ButtonBuilder().setCustomId("post_setagem").setLabel("Postar").setEmoji("1302021031866929224").setStyle(1)
            );
            const row3 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("voltar00").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            await respondInteractionV2(interaction, { components: [...card, row1.toJSON(), row2.toJSON(), row3.toJSON()], mode: "update" });
            return;
        }

        if (customId === "setagem_definir_logs") {
            const selectChannel = new ChannelSelectMenuBuilder()
                .setCustomId("setagem_definir_logs_select")
                .setPlaceholder("Selecione o canal de logs (texto)")
                .addChannelTypes(0)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(selectChannel);
            return interaction.reply({ content: "Selecione o canal de logs:", components: [row], flags: 64 });
        }
        if (customId === "setagem_definir_logs_select") {
            const canalId = interaction.values[0];
            general.set("setagem.logs_channel_id", canalId);
            return interaction.update({ content: "\`<:certob:1492079602338762853> Canal de logs definido.\`", embeds: [], components: [] });
        }
        if (customId === "setagem_preview_v2") {
            const usarV2 = general.get("ui.v2") === true;
            if (!usarV2) return interaction.reply({ content: "\`<a:X_:1138761844488671305> Ative UI V2 primeiro.\`", flags: 64 });
            const cfgApar = general.get("setpainel.aparencia") || {};
            const cfgBtn = general.get("setpainel.botao") || {};
            const items = [
                { label: "Título", desc: `Atual: ${cfgApar.titulo || "Central de Atendimento"}`, customId: "setpainel_set_title", emoji: "<:edit:1470268420305190924>" },
                { label: "Descrição", desc: "Editar descrição do painel", customId: "setpainel_set_desc", emoji: "<:renomearTicket:1391510356597149716>" },
                { label: "Cor", desc: `Atual: ${cfgApar.cor || (general.get("bot.cor") || "#00FFFF")}`, customId: "setpainel_set_color", emoji: "🎨" },
                { label: "Banner", desc: `${cfgApar.banner ? "Definido" : "Não definido"}`, customId: "setpainel_set_banner", emoji: "<:imgedit:1492064504899571803>" },
                { label: "Miniatura", desc: `${cfgApar.miniatura ? "Definida" : "Não definida"}`, customId: "setpainel_set_miniatura", emoji: "<:imgedit:1492064504899571803>" },
                { label: "Nome do Botão", desc: `Atual: ${cfgBtn.label || "Set Painel"}`, customId: "setpainel_set_btn_label", emoji: "<:stockedit:1492066640836169822>" },
                { label: "Emoji do Botão", desc: `Atual: ${cfgBtn.emoji || "🪪"}`, customId: "setpainel_set_btn_emoji", emoji: "😊" },
                { label: "Estilo do Botão", desc: `Atual: ${cfgBtn.style || 2}`, customId: "setpainel_set_btn_style", emoji: "<:addmembro:1492071610931347588>" },
                { label: "Postar", desc: "Enviar no canal", customId: "postar_set_painel", emoji: "📣", style: 1 }
            ];
            const cor = general.get("bot.cor") || "#00FFFF";
            const pages = buildSimpleMenuV2({
                titulo: `${interaction.guild.name} - Set Painel (Config)`,
                descricao: `Ajuste a aparência e o botão do Set Painel.`,
                cor,
                items
            });
            const ids = await upsertV2MultiMessage(client, interaction.channel, [], pages);
            const url = `https://discord.com/channels/${interaction.guild.id}/${interaction.channel.id}/${ids[0]}`;
            return interaction.reply({ content: `\`<:certob:1492079602338762853>\` Prévia (V2) publicada: ${url}`, flags: 64 });
        }

        if (customId === "setagem_definir_cargo") {
            const selectRole = new RoleSelectMenuBuilder()
                .setCustomId("setagem_role_select")
                .setPlaceholder("Selecione o cargo de setagem")
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(selectRole);
            return interaction.reply({ content: "Selecione o cargo:", components: [row], flags: 64 });
        }

        if (customId === "setagem_role_select") {
            const roleId = interaction.values[0];
            general.set("setagem.roleId", roleId);
            const cargoId = roleId;
            const canalId = general.get("setagem.panel_channel_id");
            const card = v2Card({
                title: `${interaction.guild.name} - Setagem`,
                description: `Defina o cargo de setagem e poste o painel para os jogadores.`,
                accentColor: general.get("bot.cor") || "#00FFFF",
                thumbnailUrl: null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                fields: [
                    { name: "Cargo", value: cargoId ? `<@&${cargoId}>` : "\`🔴 Não configurado.\`" },
                    { name: "Painel", value: canalId ? `<#${canalId}>` : "\`🔴 Não postado.\`" }
                ]
            });
            const selectRole = new RoleSelectMenuBuilder()
                .setCustomId("setagem_role_select")
                .setPlaceholder("Selecione o cargo de setagem")
                .setMinValues(1)
                .setMaxValues(1);
            const row1 = new ActionRowBuilder().addComponents(selectRole);
            const row2 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("post_setagem").setLabel("Postar").setEmoji("📣").setStyle(1),
                new ButtonBuilder().setCustomId("voltar00").setEmoji("1246953097033416805").setStyle(2)
            );
            await respondInteractionV2(interaction, { components: [...card, row1.toJSON(), row2.toJSON()], mode: "update" });
            return;
        }

        if (customId === "setagem_set_titulo") {
            const modal = new ModalBuilder().setCustomId('modal_setagem_titulo').setTitle('Título do Painel de Setagem');
            const input = new TextInputBuilder().setCustomId('campo_titulo').setLabel('Título').setStyle(TextInputStyle.Short).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_setagem_titulo') {
            const titulo = interaction.fields.getTextInputValue('campo_titulo');
            const cfg = general.get("setagem.aparencia") || {};
            cfg.titulo = titulo;
            general.set("setagem.aparencia", cfg);
            return interaction.update({ content: "\`<:certob:1492079602338762853> Título atualizado (Setagem).\`", embeds: [], components: [] });
        }

        if (customId === "setagem_set_desc") {
            const modal = new ModalBuilder().setCustomId('modal_setagem_desc').setTitle('Descrição do Painel de Setagem');
            const input = new TextInputBuilder().setCustomId('campo_desc').setLabel('Descrição').setStyle(TextInputStyle.Paragraph).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_setagem_desc') {
            const descricao = interaction.fields.getTextInputValue('campo_desc');
            const cfg = general.get("setagem.aparencia") || {};
            cfg.descricao = descricao;
            general.set("setagem.aparencia", cfg);
            return interaction.update({ content: "\`<:certob:1492079602338762853> Descrição atualizada (Setagem).\`", embeds: [], components: [] });
        }

        if (customId === "setagem_set_btn_label") {
            const modal = new ModalBuilder().setCustomId('modal_setagem_btn_label').setTitle('Nome do Botão (Setagem)');
            const input = new TextInputBuilder().setCustomId('campo_label').setLabel('Nome do Botão').setStyle(TextInputStyle.Short).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_setagem_btn_label') {
            const label = interaction.fields.getTextInputValue('campo_label');
            const cfg = general.get("setagem.botao") || {};
            cfg.label = label;
            general.set("setagem.botao", cfg);
            return interaction.update({ content: "\`<:certob:1492079602338762853> Nome do botão atualizado (Setagem).\`", embeds: [], components: [] });
        }

        if (customId === "setagem_set_btn_emoji") {
            const modal = new ModalBuilder().setCustomId('modal_setagem_btn_emoji').setTitle('Emoji do Botão (Setagem)');
            const input = new TextInputBuilder().setCustomId('campo_emoji').setLabel('Emoji').setStyle(TextInputStyle.Short).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && interaction.customId === 'modal_setagem_btn_emoji') {
            const emoji = interaction.fields.getTextInputValue('campo_emoji');
            const cfg = general.get("setagem.botao") || {};
            cfg.emoji = emoji;
            general.set("setagem.botao", cfg);
            return interaction.update({ content: "\`<:certob:1492079602338762853> Emoji do botão atualizado (Setagem).\`", embeds: [], components: [] });
        }

        if (customId === "post_setagem") {
            const selectChannel = new ChannelSelectMenuBuilder()
                .setCustomId("post_setagem_select")
                .setPlaceholder("Selecione o canal para postar")
                .addChannelTypes(0)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(selectChannel);
            return interaction.reply({ content: "Selecione o canal:", components: [row], flags: 64 });
        }

        if (customId === "setagem_sync_panel") {
            const canalId = general.get("setagem.panel_channel_id");
            const messageIds = general.get("setagem.panel_message_ids") || [];
            const messageId = general.get("setagem.panel_message_id");
            if (!canalId) return interaction.reply({ content: "\`<a:X_:1138761844488671305>\` Nenhum canal salvo para Setagem.", flags: 64 });
            const channel = interaction.guild.channels.cache.get(canalId);
            if (!channel) return interaction.reply({ content: "\`<a:X_:1138761844488671305>\` Canal salvo não encontrado. Poste novamente.", flags: 64 });

            const tituloCfg = (general.get("setagem.aparencia.titulo") || "Setagem");
            const descCfg = (general.get("setagem.aparencia.descricao") || "Clique no botão abaixo para realizar sua setagem.\nAo confirmar, você receberá um cargo e seu nome será atualizado.");
            const botaoCfg = general.get("setagem.botao") || {};
            const banner = general.get("setagem.aparencia.banner") || null;
            const miniatura = general.get("setagem.aparencia.miniatura") || null;

            const pages = buildSingleButtonPanelV2({
                titulo: tituloCfg,
                descricao: descCfg,
                cor: general.get("bot.cor") || "#00FFFF",
                buttonCustomId: "setagem_iniciar",
                buttonLabel: botaoCfg.label || "Setagem",
                buttonEmoji: botaoCfg.emoji || "🪪",
                buttonStyle: 2,
                thumbnailUrl: miniatura || null,
                bannerUrl: banner || null,
                bannerPosition: "above"
            });

            const oldIds = (Array.isArray(messageIds) && messageIds.length) ? messageIds : (messageId ? [messageId] : []);
            const ids = await upsertV2MultiMessage(client, channel, oldIds, pages);
            general.set("setagem.panel_message_id", ids[0]);
            general.set("setagem.panel_message_ids", ids);
            const url = `https://discord.com/channels/${interaction.guild.id}/${canalId}/${ids[0]}`;
            return interaction.reply({ content: `\`<:certob:1492079602338762853>\` Setagem sincronizada. (Layout V2)\n${url}`, flags: 64 });
        }

        if (customId === "post_setagem_select") {
            const canalId = interaction.values[0];
            const cargoId = general.get("setagem.roleId");
            const tituloCfg = (general.get("setagem.aparencia.titulo") || "Setagem");
            const descCfg = (general.get("setagem.aparencia.descricao") || "Clique no botão abaixo para realizar sua setagem.\nAo confirmar, você receberá um cargo e seu nome será atualizado.");
            const botaoCfg = general.get("setagem.botao") || {};
            const banner = general.get("setagem.aparencia.banner") || null;
            const miniatura = general.get("setagem.aparencia.miniatura") || null;
            const channel = interaction.guild.channels.cache.get(canalId);
            const pages = buildSingleButtonPanelV2({
                titulo: tituloCfg,
                descricao: descCfg,
                cor: general.get("bot.cor") || "#00FFFF",
                buttonCustomId: "setagem_iniciar",
                buttonLabel: botaoCfg.label || "Setagem",
                buttonEmoji: botaoCfg.emoji || "🪪",
                buttonStyle: 2,
                thumbnailUrl: miniatura || null,
                bannerUrl: banner || null,
                bannerPosition: "above"
            });
            const oldCh = general.get("setagem.panel_channel_id");
            const oldIds = oldCh === canalId ? (general.get("setagem.panel_message_ids") || []) : [];
            const ids = await upsertV2MultiMessage(client, channel, oldIds, pages);
            general.set("setagem.panel_channel_id", canalId);
            general.set("setagem.panel_message_id", ids[0]);
            general.set("setagem.panel_message_ids", ids);
            const url = `https://discord.com/channels/${interaction.guild.id}/${canalId}/${ids[0]}`;
            return interaction.update({ content: `\`<:certob:1492079602338762853> Painel de setagem postado. (Layout V2)\`\n${url}`, components: [], embeds: [] });
        }

        if (customId === "setagem_iniciar") {
            const modal = new ModalBuilder()
                .setCustomId('modal_setagem')
                .setTitle('Setagem');
            const nomeField = new TextInputBuilder()
                .setCustomId('set_nome')
                .setLabel('Seu nome')
                .setStyle(TextInputStyle.Short)
                .setRequired(true);
            const idField = new TextInputBuilder()
                .setCustomId('set_id')
                .setLabel('Seu ID')
                .setStyle(TextInputStyle.Short)
                .setRequired(true);
            modal.addComponents(
                new ActionRowBuilder().addComponents(nomeField),
                new ActionRowBuilder().addComponents(idField)
            );
            try {
                return await interaction.showModal(modal);
            } catch (e) {
                if (e?.code === 10062 || String(e?.message || "").includes("Unknown interaction")) return;
                await reportSwallowedError(client, interaction, "painelconfig:setagem_iniciar:showModal", e);
                return;
            }
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modal_setagem') {
            try { await interaction.deferReply({ flags: 64 }).catch(() => null); } catch {}
            const nome = interaction.fields.getTextInputValue('set_nome');
            const idUser = interaction.fields.getTextInputValue('set_id');
            const roleId = general.get("setagem.roleId");
            const member = interaction.guild.members.cache.get(interaction.user.id);
            general.set(`setagem.users.${interaction.user.id}`, { nome, id: idUser });
            if (member) {
                const apelido = `[ M ] ${nome} | ${idUser}`;
                await member.setNickname(apelido).catch(() => null);
                if (roleId && interaction.guild.roles.cache.has(roleId)) {
                    await member.roles.add(roleId).catch(() => null);
                }
            }
            trackStat('setagem');
            try {
                const panelChannelId = general.get("setpainel.panel_channel_id") || null;
                const panelMessageId =
                    general.get("setpainel.panel_message_id") ||
                    (Array.isArray(general.get("setpainel.panel_message_ids")) ? general.get("setpainel.panel_message_ids")[0] : null) ||
                    null;
                const urlSetPainel = panelChannelId
                    ? `https://discord.com/channels/${interaction.guild.id}/${panelChannelId}${panelMessageId ? `/${panelMessageId}` : ""}`
                    : `https://discord.com/channels/${interaction.guild.id}`;
                const components = v2Card({
                    title: `:wave: | Olá, seja bem-vindo à ${interaction.guild.name}`,
                    description: [
                        ":pushpin: Para solicitar sua setagem no painel, clique no botão \"Solicitar Set no Painel\" e aguarde o atendimento da equipe responsável."
                    ].join("\n"),
                    accentColor: general.get("bot.cor") || "#00FFFF",
                    thumbnailUrl: interaction.guild.iconURL?.({ dynamic: true, size: 256 }) || null,
                    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                    titleDivider: true
                });
                const cta = {
                    type: 17,
                    accent_color: (() => {
                        const raw = String(general.get("bot.cor") || "#00FFFF").trim();
                        const hex = raw.startsWith("#") ? raw.slice(1) : raw;
                        return /^[0-9a-fA-F]{6}$/.test(hex) ? parseInt(hex, 16) : 0x00FFFF;
                    })(),
                    components: [
                        {
                            type: 9,
                            accessory: {
                                type: 2,
                                style: 5,
                                label: "Solicitar Set no Painel",
                                url: urlSetPainel
                            },
                            components: [
                                { type: 10, content: "Acesse o canal para realizar sua setagem no painel pelo botão ao lado" }
                            ]
                        }
                    ]
                };
                await sendDMV2(client, interaction.user, { components: [...components, cta] }).catch(() => null);
            } catch (e) {
                await reportSwallowedError(client, interaction, "painelconfig:modal_setagem:send_dm", e);
            }
            try {
                const logsId = general.get("setagem.logs_channel_id");
                const canalLogs = logsId ? interaction.guild.channels.cache.get(logsId) : null;
                if (canalLogs) {
                    const role = roleId ? interaction.guild.roles.cache.get(roleId) : null;
                    const components = v2Card({
                        title: `${interaction.guild.name} - Logs de Setagem`,
                        accentColor: general.get("bot.cor") || "#00FFFF",
                        thumbnailUrl: null,
                        defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                        fields: [
                            { name: "Membro", value: `<@${interaction.user.id}> ⬢ \`${interaction.user.id}\`` },
                            { name: "Nome", value: nome || "\`-\`" },
                            { name: "ID Informado", value: idUser || "\`-\`" },
                            { name: "Cargo", value: role ? `${role}` : "\`Não definido\`" },
                            { name: "Horário", value: `<t:${Math.floor(Date.now()/1000)}:F>` }
                        ]
                    });
                    await client.rest.post(Routes.channelMessages(canalLogs.id), {
                        body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components }
                    }).catch(() => null);
                }
            } catch (e) {
                await reportSwallowedError(client, interaction, "painelconfig:modal_setagem:send_logs", e);
            }
            await interaction.editReply({ content: "\`<:certob:1492079602338762853> Setagem concluída.\`" }).catch(() => null);
            return;
        }

        if (customId === "setagem_media_menu") {
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("setagem_upload_banner").setLabel("Banner (Upload)").setEmoji("🖼️").setStyle(1),
                new ButtonBuilder().setCustomId("setagem_url_banner").setLabel("Banner (URL)").setEmoji("🔗").setStyle(1),
                new ButtonBuilder().setCustomId("setagem_upload_miniatura").setLabel("Miniatura (Upload)").setEmoji("🖼️").setStyle(1),
                new ButtonBuilder().setCustomId("setagem_url_miniatura").setLabel("Miniatura (URL)").setEmoji("🔗").setStyle(1),
                new ButtonBuilder().setCustomId("config_setagem").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            return interaction.reply({ content: "Escolha o que deseja enviar:", components: [row], flags: 64 });
        }

        if (customId === "setagem_url_banner") {
            const modal = new ModalBuilder()
                .setCustomId("modal_setagem_url_banner")
                .setTitle("Definir Banner (URL)");
            const input = new TextInputBuilder()
                .setCustomId("setagem_banner_url")
                .setLabel("URL da imagem (https) ou 'remover'")
                .setStyle(TextInputStyle.Short)
                .setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }

        if (customId === "setagem_url_miniatura") {
            const modal = new ModalBuilder()
                .setCustomId("modal_setagem_url_miniatura")
                .setTitle("Definir Miniatura (URL)");
            const input = new TextInputBuilder()
                .setCustomId("setagem_miniatura_url")
                .setLabel("URL da imagem (https) ou 'remover'")
                .setStyle(TextInputStyle.Short)
                .setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === "modal_setagem_url_banner") {
            const url = String(interaction.fields.getTextInputValue("setagem_banner_url") || "").trim();
            const lower = url.toLowerCase();
            if (lower === "remover" || lower === "remove") {
                general.delete("setagem.aparencia.banner");
                return interaction.reply({ content: "`<:certob:1492079602338762853>` Banner removido.", flags: 64 });
            }
            if (!isValidImageUrl(url)) {
                return interaction.reply({ content: "`<a:X_:1138761844488671305>` URL inválida. Envie um link https que termine com .png/.jpg/.jpeg/.gif/.webp", flags: 64 });
            }
            general.set("setagem.aparencia.banner", url);
            return interaction.reply({ content: "`<:certob:1492079602338762853>` Banner atualizado por URL. Use **Sincronizar** para atualizar o painel.", flags: 64 });
        }

        if (interaction.isModalSubmit() && interaction.customId === "modal_setagem_url_miniatura") {
            const url = String(interaction.fields.getTextInputValue("setagem_miniatura_url") || "").trim();
            const lower = url.toLowerCase();
            if (lower === "remover" || lower === "remove") {
                general.delete("setagem.aparencia.miniatura");
                return interaction.reply({ content: "`<:certob:1492079602338762853>` Miniatura removida.", flags: 64 });
            }
            if (!isValidImageUrl(url)) {
                return interaction.reply({ content: "`<a:X_:1138761844488671305>` URL inválida. Envie um link https que termine com .png/.jpg/.jpeg/.gif/.webp", flags: 64 });
            }
            general.set("setagem.aparencia.miniatura", url);
            return interaction.reply({ content: "`<:certob:1492079602338762853>` Miniatura atualizada por URL. Use **Sincronizar** para atualizar o painel.", flags: 64 });
        }

        if (customId === "setagem_upload_banner") {
            const extractImageUrl = (msg) => {
                const att = msg?.attachments?.first?.() || null;
                const emb = msg?.embeds?.[0];
                const raw = String(msg?.content || "").trim();
                const firstUrl = raw.match(/https?:\/\/\S+/i)?.[0] || null;
                return att?.url || emb?.image?.url || emb?.thumbnail?.url || firstUrl || null;
            };
            const startAt = Date.now();
            await interaction.reply({ content: "Envie a imagem do banner de setagem neste canal em até 60s.", flags: 64 });
            try {
                if (typeof interaction.channel?.isThread === "function" && interaction.channel.isThread()) {
                    await interaction.channel.join().catch(() => null);
                }
            } catch {}
            const filter = (m) => {
                if (!m?.author?.id || m.author.id !== interaction.user.id) return false;
                if (m.attachments?.size > 0) return true;
                const raw = String(m.content || "").trim();
                if (raw && /https?:\/\/\S+/i.test(raw)) return true;
                const emb = m.embeds?.[0];
                const u = emb?.image?.url || emb?.thumbnail?.url || null;
                return !!u;
            };
            try {
                const recent = await interaction.channel.messages.fetch({ limit: 10 }).catch(() => null);
                if (recent?.size) {
                    const found = recent.find(m => {
                        if (m.author?.id !== interaction.user.id) return false;
                        if ((Number(m.createdTimestamp) || 0) < (startAt - 5000)) return false;
                        return !!extractImageUrl(m);
                    });
                    if (found) {
                        const url = extractImageUrl(found);
                        general.set("setagem.aparencia.banner", url);
                        return interaction.followUp({ content: "\`<:certob:1492079602338762853> Banner de setagem atualizado via upload.\`", flags: 64 });
                    }
                }
                const collected = await interaction.channel.awaitMessages({ filter, max: 1, time: 60000 });
                if (!collected.size) {
                    return interaction.followUp({ content: "\`❌ Tempo esgotado. Nenhuma imagem recebida.\`", flags: 64 });
                }
                const msg = collected.first();
                const url = extractImageUrl(msg);
                if (!url) {
                    return interaction.followUp({ content: "\`<a:X_:1138761844488671305> Não foi possível ler a imagem.\`", flags: 64 });
                }
                general.set("setagem.aparencia.banner", url);
                return interaction.followUp({ content: "\`<:certob:1492079602338762853> Banner de setagem atualizado via upload.\`", flags: 64 });
            } catch {
                return interaction.followUp({ content: "\`<a:X_:1138761844488671305> Ocorreu um erro ao coletar a imagem.\`", flags: 64 });
            }
        }

        if (customId === "setagem_upload_miniatura") {
            const extractImageUrl = (msg) => {
                const att = msg?.attachments?.first?.() || null;
                const emb = msg?.embeds?.[0];
                const raw = String(msg?.content || "").trim();
                const firstUrl = raw.match(/https?:\/\/\S+/i)?.[0] || null;
                return att?.url || emb?.image?.url || emb?.thumbnail?.url || firstUrl || null;
            };
            const startAt = Date.now();
            await interaction.reply({ content: "Envie a imagem da miniatura de setagem neste canal em até 60s.", flags: 64 });
            try {
                if (typeof interaction.channel?.isThread === "function" && interaction.channel.isThread()) {
                    await interaction.channel.join().catch(() => null);
                }
            } catch {}
            const filter = (m) => {
                if (!m?.author?.id || m.author.id !== interaction.user.id) return false;
                if (m.attachments?.size > 0) return true;
                const raw = String(m.content || "").trim();
                if (raw && /https?:\/\/\S+/i.test(raw)) return true;
                const emb = m.embeds?.[0];
                const u = emb?.image?.url || emb?.thumbnail?.url || null;
                return !!u;
            };
            try {
                const recent = await interaction.channel.messages.fetch({ limit: 10 }).catch(() => null);
                if (recent?.size) {
                    const found = recent.find(m => {
                        if (m.author?.id !== interaction.user.id) return false;
                        if ((Number(m.createdTimestamp) || 0) < (startAt - 5000)) return false;
                        return !!extractImageUrl(m);
                    });
                    if (found) {
                        const url = extractImageUrl(found);
                        general.set("setagem.aparencia.miniatura", url);
                        return interaction.followUp({ content: "\`<:certob:1492079602338762853> Miniatura de setagem atualizada via upload.\`", flags: 64 });
                    }
                }
                const collected = await interaction.channel.awaitMessages({ filter, max: 1, time: 60000 });
                if (!collected.size) {
                    return interaction.followUp({ content: "\`❌ Tempo esgotado. Nenhuma imagem recebida.\`", flags: 64 });
                }
                const msg = collected.first();
                const url = extractImageUrl(msg);
                if (!url) {
                    return interaction.followUp({ content: "\`<a:X_:1138761844488671305> Não foi possível ler a imagem.\`", flags: 64 });
                }
                general.set("setagem.aparencia.miniatura", url);
                return interaction.followUp({ content: "\`<:certob:1492079602338762853> Miniatura de setagem atualizada via upload.\`", flags: 64 });
            } catch {
                return interaction.followUp({ content: "\`<a:X_:1138761844488671305> Ocorreu um erro ao coletar a imagem.\`", flags: 64 });
            }
        }
        if (customId === "editar_funcao") {
            const funcoes = general.get("ticket.funcoes") || [];

            if (funcoes.length === 0) {
                return interaction.reply({
                    content: "\`<a:X_:1138761844488671305> Nenhuma função configurada para editar.\`",
                    flags: 64
                });
            }

            const options = funcoes.map(funcao => ({
                label: funcao.nome,
                description: funcao.preDescricao,
                value: funcao.nome,
                ...(getSafeEmoji(funcao.emoji) ? { emoji: getSafeEmoji(funcao.emoji) } : {})
            }));

            const selectMenu = new StringSelectMenuBuilder()
                .setCustomId("select_editar_funcao")
                .setPlaceholder("Clique aqui para ver as categorias")
                .addOptions(options);

            const row = new ActionRowBuilder().addComponents(selectMenu);

            await interaction.reply({
                content: "Qual função deseja editar?",
                components: [row],
                embeds: [],
                flags: 64
            });
        }

        if (customId === "editar_funcao_elite") {
            const funcoes = general.get("ticket_elite.funcoes") || [];
            if (funcoes.length === 0) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305> Nenhuma função configurada para editar.\`", flags: 64 });
            }
            const options = funcoes.map(funcao => ({ label: funcao.nome, description: funcao.preDescricao, value: funcao.nome, ...(getSafeEmoji(funcao.emoji) ? { emoji: getSafeEmoji(funcao.emoji) } : {}) }));
            if (options.length === 1) {
                options.unshift({ label: "Selecione uma categoria", description: "Abra o menu e escolha a categoria", value: "__placeholder__", default: true });
            }
            const selectMenu = new StringSelectMenuBuilder().setCustomId("select_editar_funcao_elite").setPlaceholder("Clique aqui para ver as categorias (Elite)").addOptions(options);
            const row = new ActionRowBuilder().addComponents(selectMenu);
            await interaction.reply({ content: "Qual função (Elite) deseja editar?", components: [row], embeds: [], flags: 64 });
        }

        if (customId === "editar_funcao_elite2") {
            const funcoes = general.get("ticket_elite2.funcoes") || [];
            if (funcoes.length === 0) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305> Nenhuma função configurada para editar.\`", flags: 64 });
            }
            const options = funcoes.map(funcao => ({ label: funcao.nome, description: funcao.preDescricao, value: funcao.nome, ...(getSafeEmoji(funcao.emoji) ? { emoji: getSafeEmoji(funcao.emoji) } : {}) }));
            if (options.length === 1) {
                options.unshift({ label: "Selecione uma categoria", description: "Abra o menu e escolha a categoria", value: "__placeholder__", default: true });
            }
            const selectMenu = new StringSelectMenuBuilder().setCustomId("select_editar_funcao_elite2").setPlaceholder("Clique aqui para ver as categorias (Elite 2)").addOptions(options);
            const row = new ActionRowBuilder().addComponents(selectMenu);
            await interaction.reply({ content: "Qual função (Elite 2) deseja editar?", components: [row], embeds: [], flags: 64 });
        }

        if (customId === "select_editar_funcao") {
            const nomeFuncao = interaction.values[0];
            const funcoes = general.get("ticket.funcoes") || [];
            const funcaoSelecionada = funcoes.find(funcao => funcao.nome === nomeFuncao);
            if (!funcaoSelecionada) {
                return interaction.update({ content: "\`<a:X_:1138761844488671305> Função não encontrada.\`" });
            }
            const modal = new ModalBuilder().setCustomId('modal_editar_funcao').setTitle(`Editar função: ${nomeFuncao}`);
            const nomeFuncaoField = new TextInputBuilder().setCustomId('nome_funcao').setLabel('Nome da Função').setValue(funcaoSelecionada.nome || "").setStyle(TextInputStyle.Short).setRequired(true);
            const preDescricaoField = new TextInputBuilder().setCustomId('pre_descricao').setLabel('Pré Descrição').setValue(funcaoSelecionada.preDescricao || "").setStyle(TextInputStyle.Short).setRequired(true);
            const categoriaIdField = new TextInputBuilder().setCustomId('categoria_id').setLabel('Categoria do Ticket (Opcional)').setValue(funcaoSelecionada.categoriaId || "").setStyle(TextInputStyle.Short).setRequired(false);
            const emojiFuncaoField = new TextInputBuilder().setCustomId('emoji_funcao').setLabel('Emoji da Função (Opcional)').setValue(funcaoSelecionada.emoji || "").setStyle(TextInputStyle.Short).setRequired(false);
            const emojiNomeField = new TextInputBuilder().setCustomId('emoji_nome').setLabel('Emoji do Nome (Opcional)').setValue(funcaoSelecionada.emojiNome || "").setStyle(TextInputStyle.Short).setRequired(false);
            const modalRow1 = new ActionRowBuilder().addComponents(nomeFuncaoField);
            const modalRow2 = new ActionRowBuilder().addComponents(preDescricaoField);
            const modalRow3 = new ActionRowBuilder().addComponents(categoriaIdField);
            const modalRow5 = new ActionRowBuilder().addComponents(emojiFuncaoField);
            const modalRow6 = new ActionRowBuilder().addComponents(emojiNomeField);
            modal.addComponents(modalRow1, modalRow2, modalRow3, modalRow5, modalRow6);
            await interaction.showModal(modal);
        }

        if (customId === "select_editar_funcao_elite") {
            const nomeFuncao = interaction.values[0];
            if (nomeFuncao === "__placeholder__") {
                return interaction.reply({ content: "Selecione uma categoria válida.", flags: 64 });
            }
            const funcoes = general.get("ticket_elite.funcoes") || [];
            const funcaoSelecionada = funcoes.find(funcao => funcao.nome === nomeFuncao);
            if (!funcaoSelecionada) {
                return interaction.update({ content: "\`<a:X_:1138761844488671305> Função não encontrada.\`" });
            }
            const modal = new ModalBuilder().setCustomId('modal_editar_funcao_elite').setTitle(`Editar função (Elite): ${nomeFuncao}`);
            const nomeFuncaoField = new TextInputBuilder().setCustomId('nome_funcao').setLabel('Nome da Função').setValue(funcaoSelecionada.nome || "").setStyle(TextInputStyle.Short).setRequired(true);
            const preDescricaoField = new TextInputBuilder().setCustomId('pre_descricao').setLabel('Pré Descrição').setValue(funcaoSelecionada.preDescricao || "").setStyle(TextInputStyle.Short).setRequired(true);
            const categoriaIdField = new TextInputBuilder().setCustomId('categoria_id').setLabel('Categoria do Ticket (Opcional)').setValue(funcaoSelecionada.categoriaId || "").setStyle(TextInputStyle.Short).setRequired(false);
            const emojiFuncaoField = new TextInputBuilder().setCustomId('emoji_funcao').setLabel('Emoji da Função (Opcional)').setValue(funcaoSelecionada.emoji || "").setStyle(TextInputStyle.Short).setRequired(false);
            const emojiNomeField = new TextInputBuilder().setCustomId('emoji_nome').setLabel('Emoji do Nome (Opcional)').setValue(funcaoSelecionada.emojiNome || "").setStyle(TextInputStyle.Short).setRequired(false);
            modal.addComponents(
                new ActionRowBuilder().addComponents(nomeFuncaoField),
                new ActionRowBuilder().addComponents(preDescricaoField),
                new ActionRowBuilder().addComponents(categoriaIdField),
                new ActionRowBuilder().addComponents(emojiFuncaoField),
                new ActionRowBuilder().addComponents(emojiNomeField),
            );
            await interaction.showModal(modal);
        }

        if (customId === "select_editar_funcao_elite2") {
            const nomeFuncao = interaction.values[0];
            if (nomeFuncao === "__placeholder__") {
                return interaction.reply({ content: "Selecione uma categoria válida.", flags: 64 });
            }
            const funcoes = general.get("ticket_elite2.funcoes") || [];
            const funcaoSelecionada = funcoes.find(funcao => funcao.nome === nomeFuncao);
            if (!funcaoSelecionada) {
                return interaction.update({ content: "\`<a:X_:1138761844488671305> Função não encontrada.\`" });
            }
            const modal = new ModalBuilder().setCustomId('modal_editar_funcao_elite2').setTitle(`Editar função (Elite 2): ${nomeFuncao}`);
            const nomeFuncaoField = new TextInputBuilder().setCustomId('nome_funcao').setLabel('Nome da Função').setValue(funcaoSelecionada.nome || "").setStyle(TextInputStyle.Short).setRequired(true);
            const preDescricaoField = new TextInputBuilder().setCustomId('pre_descricao').setLabel('Pré Descrição').setValue(funcaoSelecionada.preDescricao || "").setStyle(TextInputStyle.Short).setRequired(true);
            const categoriaIdField = new TextInputBuilder().setCustomId('categoria_id').setLabel('Categoria do Ticket (Opcional)').setValue(funcaoSelecionada.categoriaId || "").setStyle(TextInputStyle.Short).setRequired(false);
            const emojiFuncaoField = new TextInputBuilder().setCustomId('emoji_funcao').setLabel('Emoji da Função (Opcional)').setValue(funcaoSelecionada.emoji || "").setStyle(TextInputStyle.Short).setRequired(false);
            const emojiNomeField = new TextInputBuilder().setCustomId('emoji_nome').setLabel('Emoji do Nome (Opcional)').setValue(funcaoSelecionada.emojiNome || "").setStyle(TextInputStyle.Short).setRequired(false);
            modal.addComponents(
                new ActionRowBuilder().addComponents(nomeFuncaoField),
                new ActionRowBuilder().addComponents(preDescricaoField),
                new ActionRowBuilder().addComponents(categoriaIdField),
                new ActionRowBuilder().addComponents(emojiFuncaoField),
                new ActionRowBuilder().addComponents(emojiNomeField),
            );
            await interaction.showModal(modal);
        }


        if (interaction.isModalSubmit() && interaction.customId === 'modal_editar_funcao') {
            const nome = interaction.fields.getTextInputValue('nome_funcao');
            const preDescricao = interaction.fields.getTextInputValue('pre_descricao');
            const categoriaId = interaction.fields.getTextInputValue('categoria_id') || null;
            const emoji = interaction.fields.getTextInputValue('emoji_funcao') || null;
            const emojiNome = interaction.fields.getTextInputValue('emoji_nome') || null;

            const emojiRegex = /^<a?:\w+:\d+>$|^\p{Emoji}$/u;
            const emojiValido = emoji ? emojiRegex.test(emoji) : true;
            const emojiNomeValido = emojiNome ? emojiRegex.test(emojiNome) : true;

            if (!emojiValido || !emojiNomeValido) {
                return interaction.update({
                    content: "\`<a:X_:1138761844488671305> Um dos emojis é inválido. Use um emoji padrão ou o ID de um emoji válido.\`"
                });
            }

            let funcoes = general.get("ticket.funcoes") || [];
            funcoes = funcoes.map(funcao => funcao.nome === nome ? { nome, preDescricao, descricao: funcao.descricao || "Sem descrição.", emoji, emojiNome, categoriaId, status: funcao.status } : funcao);
            general.set("ticket.funcoes", funcoes);

            await interaction.update({ content: `\`<:certob:1492079602338762853> Mudança feita com sucesso!\`` })
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modal_editar_funcao_elite') {
            const nome = interaction.fields.getTextInputValue('nome_funcao');
            const preDescricao = interaction.fields.getTextInputValue('pre_descricao');
            const categoriaId = interaction.fields.getTextInputValue('categoria_id') || null;
            const emoji = interaction.fields.getTextInputValue('emoji_funcao') || null;
            const emojiNome = interaction.fields.getTextInputValue('emoji_nome') || null;
            let funcoes = general.get("ticket_elite.funcoes") || [];
            funcoes = funcoes.map(funcao => funcao.nome === nome ? { nome, preDescricao, descricao: funcao.descricao || "Sem descrição.", emoji, emojiNome, categoriaId, status: funcao.status } : funcao);
            general.set("ticket_elite.funcoes", funcoes);
            await interaction.update({ content: `\`<:certob:1492079602338762853> Mudança feita com sucesso!\`` });
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modal_editar_funcao_elite2') {
            const nome = interaction.fields.getTextInputValue('nome_funcao');
            const preDescricao = interaction.fields.getTextInputValue('pre_descricao');
            const categoriaId = interaction.fields.getTextInputValue('categoria_id') || null;
            const emoji = interaction.fields.getTextInputValue('emoji_funcao') || null;
            const emojiNome = interaction.fields.getTextInputValue('emoji_nome') || null;
            let funcoes = general.get("ticket_elite2.funcoes") || [];
            funcoes = funcoes.map(funcao => funcao.nome === nome ? { nome, preDescricao, descricao: funcao.descricao || "Sem descrição.", emoji, emojiNome, categoriaId, status: funcao.status } : funcao);
            general.set("ticket_elite2.funcoes", funcoes);
            await interaction.update({ content: `\`<:certob:1492079602338762853> Mudança feita com sucesso!\`` });
        }

        if (customId === "postar") {
            const selectMenu = new ChannelSelectMenuBuilder()
                .setCustomId("select_channel_postar")
                .setPlaceholder("Selecione o canal para postar")
                .addChannelTypes(0);

            const row = new ActionRowBuilder().addComponents(selectMenu);

            await interaction.reply({
                content: "Onde deseja setar o painel de ticket?",
                components: [row],
                flags: 64
            });
        }

        if (customId === "postar_elite") {
            const selectMenu = new ChannelSelectMenuBuilder()
                .setCustomId("select_channel_postar_elite")
                .setPlaceholder("Selecione o canal para postar (Elite)")
                .addChannelTypes(0);
            const row = new ActionRowBuilder().addComponents(selectMenu);
            await interaction.reply({
                content: "Onde deseja setar o painel de ticket (Elite)?",
                components: [row],
                flags: 64
            });
        }

        // Handlers específicos de postar_botoes e postar_select removidos a pedido

        if (customId === "select_channel_postar") {
            const channelId = interaction.values[0];
            const channel = client.channels.cache.get(channelId);
            const funcoes = general.get("ticket.funcoes") || [];
            const configBotao = general.get("ticket.botao") || { emoji: "1246953296321577020", style: 1 };
            const tipoEnviarMsg = general.get("ticket.tipoenviarmsgtckt") || false;
        
            if (!channel) {
                return interaction.reply({
                    content: "\`<a:X_:1138761844488671305> Canal inválido.\`",
                    flags: 64
                });
            }

            const oldCh = general.get("ticket.channelId");
            const oldIds = oldCh === channelId ? (general.get("ticket.mensagemIds") || []) : [];

            let pages;
            if (tipoEnviarMsg) {
                const tipoMensagem = general.get("ticket.tipomsg") || false;
                const options = funcoes.map(funcao => ({
                    label: funcao.nome,
                    description: funcao.preDescricao,
                    value: `ticket_${funcao.nome}`,
                    emoji: getSafeEmoji(funcao.emoji || configBotao.emoji)
                }));
                pages = tipoMensagem
                    ? buildTicketSelectPanelV2({
                        titulo: null,
                        descricao: general.get("ticket.aparencia.content") || "Selecione uma opção abaixo para abrir ticket",
                        cor: general.get("bot.cor") || "#00FFFF",
                        selectCustomId: "ticket_select",
                        placeholder: "Selecione as opções abaixo",
                        options,
                        thumbnailUrl: general.get("ticket.aparencia.miniatura") || null,
                        bannerUrl: general.get("ticket.aparencia.banner") || null,
                        bannerPosition: "above"
                    })
                    : buildTicketSelectPanelV2({
                        titulo: general.get("ticket.aparencia.titulo") || "Sistema de Tickets",
                        descricao: general.get("ticket.aparencia.descricao") || "Selecione uma função no menu abaixo para abrir um ticket.",
                        cor: general.get("ticket.aparencia.cor") || (general.get("bot.cor") || "#00FFFF"),
                        selectCustomId: "ticket_select",
                        placeholder: "Selecione as opções abaixo",
                        options,
                        thumbnailUrl: general.get("ticket.aparencia.miniatura") || null,
                        bannerUrl: general.get("ticket.aparencia.banner") || null,
                        bannerPosition: "above"
                    });
            } else {
                const titulo = general.get("ticket.aparencia.titulo") || "Sistema de Tickets";
                const descricao = general.get("ticket.aparencia.descricao") || "Selecione uma função abaixo para abrir um ticket.";
                const cor = general.get("bot.cor") || "#00FFFF";
                pages = buildTicketPanelV2({
                    titulo,
                    descricao,
                    cor,
                    funcoes,
                    buttonStyle: configBotao.style || 2,
                    buttonEmoji: configBotao.emoji || null,
                    prefixCustomId: "ticket_",
                    thumbnailUrl: general.get("ticket.aparencia.miniatura") || null,
                    bannerUrl: general.get("ticket.aparencia.banner") || null,
                    bannerPosition: "above"
                });
            }

            const ids = await upsertV2MultiMessage(client, channel, oldIds, pages);
            general.set("ticket.mensagemId", ids[0]);
            general.set("ticket.mensagemIds", ids);
            general.set("ticket.channelId", channelId);
            const url = `https://discord.com/channels/${interaction.guild.id}/${channelId}/${ids[0]}`;
            return interaction.update({
                content: `\`<:certob:1492079602338762853>\` Ticket postado com sucesso no canal <#${channelId}>! (Layout V2)\n${url}`,
                components: []
            });
        }

        if (customId === "select_channel_postar_elite") {
            const channelId = interaction.values[0];
            const channel = client.channels.cache.get(channelId);
            const funcoes = general.get("ticket_elite.funcoes") || [];
            const configBotao = general.get("ticket.botao") || { emoji: "1246953296321577020", style: 1 };
            const tipoEnviarMsg = general.get("ticket_elite.tipoenviarmsgtckt") || false;
            if (!channel) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305> Canal inválido.\`", flags: 64 });
            }

            const oldCh = general.get("ticket_elite.channelId");
            const oldIds = oldCh === channelId ? (general.get("ticket_elite.mensagemIds") || []) : [];

            let pages;
            if (tipoEnviarMsg) {
                const tipoMensagem = general.get("ticket_elite.tipomsg") || false;
                const options = funcoes.map(funcao => ({
                    label: funcao.nome,
                    description: funcao.preDescricao,
                    value: `elite_ticket_${funcao.nome}`,
                    emoji: getSafeEmoji(funcao.emoji || configBotao.emoji)
                }));
                pages = tipoMensagem
                    ? buildTicketSelectPanelV2({
                        titulo: null,
                        descricao: general.get("ticket_elite.aparencia.content") || "Selecione uma opção abaixo para abrir ticket",
                        cor: general.get("bot.cor") || "#00FFFF",
                        selectCustomId: "ticket_select_elite",
                        placeholder: "Selecione as opções abaixo",
                        options,
                        thumbnailUrl: general.get("ticket_elite.aparencia.miniatura") || null,
                        bannerUrl: general.get("ticket_elite.aparencia.banner") || null,
                        bannerPosition: "above"
                    })
                    : buildTicketSelectPanelV2({
                        titulo: general.get("ticket_elite.aparencia.titulo") || "Central de atendimento",
                        descricao: general.get("ticket_elite.aparencia.descricao") || "Selecione uma função no menu abaixo para abrir um ticket Elite.",
                        cor: general.get("ticket_elite.aparencia.cor") || (general.get("bot.cor") || "#00FFFF"),
                        selectCustomId: "ticket_select_elite",
                        placeholder: "Selecione as opções abaixo",
                        options,
                        thumbnailUrl: general.get("ticket_elite.aparencia.miniatura") || null,
                        bannerUrl: general.get("ticket_elite.aparencia.banner") || null,
                        bannerPosition: "above"
                    });
            } else {
                const titulo = general.get("ticket_elite.aparencia.titulo") || "Central de atendimento";
                const descricao = general.get("ticket_elite.aparencia.descricao") || "Selecione uma função abaixo para abrir um ticket Elite.";
                const cor = general.get("bot.cor") || "#00FFFF";
                pages = buildTicketPanelV2({
                    titulo,
                    descricao,
                    cor,
                    funcoes,
                    buttonStyle: configBotao.style || 2,
                    buttonEmoji: configBotao.emoji || null,
                    prefixCustomId: "elite_ticket_",
                    thumbnailUrl: general.get("ticket_elite.aparencia.miniatura") || null,
                    bannerUrl: general.get("ticket_elite.aparencia.banner") || null,
                    bannerPosition: "above"
                });
            }

            const ids = await upsertV2MultiMessage(client, channel, oldIds, pages);
            general.set("ticket_elite.mensagemId", ids[0]);
            general.set("ticket_elite.mensagemIds", ids);
            general.set("ticket_elite.channelId", channelId);
            const url = `https://discord.com/channels/${interaction.guild.id}/${channelId}/${ids[0]}`;
            return interaction.update({ content: `\`<:certob:1492079602338762853>\` Ticket (Elite) postado com sucesso no canal <#${channelId}>! (Layout V2)\n${url}`, components: [] });
        }

        // Rotas de select_channel_postar_botoes e select_channel_postar_select removidas
        if (customId === "trocarselect") {
            const atualstatus = general.get("ticket.tipoenviarmsgtckt") || false;
            const resultado = !atualstatus
            general.set("ticket.tipoenviarmsgtckt", resultado)
            painelticket(interaction, client)

        }
        

        if (customId === "sincronizar") {
            const channelId = general.get("ticket.channelId");
            const mensagemId = general.get("ticket.mensagemId");
            const mensagemIds = general.get("ticket.mensagemIds") || [];
            const channel = client.channels.cache.get(channelId);
        
            if (!channel) {
                return interaction.reply({
                    content: "\`<a:X_:1138761844488671305> O canal salvo não existe mais. Por favor, poste novamente.\`",
                    flags: 64
                });
            }
            const funcoes = general.get("ticket.funcoes") || [];
            const configBotao = general.get("ticket.botao") || { emoji: "1246953296321577020", style: 1 };
            const tipoEnviarMsg = general.get("ticket.tipoenviarmsgtckt") || false; 

            const oldIds = mensagemIds.length ? mensagemIds : (mensagemId ? [mensagemId] : []);
            let pages;
            if (tipoEnviarMsg) {
                const tipoMensagem = general.get("ticket.tipomsg") || false;
                const options = funcoes.map(funcao => ({
                    label: funcao.nome,
                    description: funcao.preDescricao,
                    value: `ticket_${funcao.nome}`,
                    emoji: getSafeEmoji(funcao.emoji || configBotao.emoji)
                }));
                pages = tipoMensagem
                    ? buildTicketSelectPanelV2({
                        titulo: null,
                        descricao: general.get("ticket.aparencia.content") || "Selecione uma opção abaixo para abrir ticket",
                        cor: general.get("bot.cor") || "#00FFFF",
                        selectCustomId: "ticket_select",
                        placeholder: "Clique aqui para ver as opções de atendimento",
                        options,
                        thumbnailUrl: general.get("ticket.aparencia.miniatura") || null,
                        bannerUrl: general.get("ticket.aparencia.banner") || null,
                        bannerPosition: "above"
                    })
                    : buildTicketSelectPanelV2({
                        titulo: general.get("ticket.aparencia.titulo") || "Sistema de Tickets",
                        descricao: general.get("ticket.aparencia.descricao") || "Selecione uma função no menu abaixo para abrir um ticket.",
                        cor: general.get("ticket.aparencia.cor") || (general.get("bot.cor") || "#00FFFF"),
                        selectCustomId: "ticket_select",
                        placeholder: "Clique aqui para ver as opções de atendimento",
                        options,
                        thumbnailUrl: general.get("ticket.aparencia.miniatura") || null,
                        bannerUrl: general.get("ticket.aparencia.banner") || null,
                        bannerPosition: "above"
                    });
            } else {
                pages = buildTicketPanelV2({
                    titulo: general.get("ticket.aparencia.titulo") || "Sistema de Tickets",
                    descricao: general.get("ticket.aparencia.descricao") || "Selecione uma função abaixo para abrir um ticket.",
                    cor: general.get("bot.cor") || "#00FFFF",
                    funcoes,
                    buttonStyle: configBotao.style || 2,
                    buttonEmoji: configBotao.emoji || null,
                    prefixCustomId: "ticket_",
                    thumbnailUrl: general.get("ticket.aparencia.miniatura") || null,
                    bannerUrl: general.get("ticket.aparencia.banner") || null,
                    bannerPosition: "above"
                });
            }

            const ids = await upsertV2MultiMessage(client, channel, oldIds, pages);
            general.set("ticket.mensagemId", ids[0]);
            general.set("ticket.mensagemIds", ids);
            const url = `https://discord.com/channels/${interaction.guild.id}/${channelId}/${ids[0]}`;
            return interaction.reply({ content: `\`<:certob:1492079602338762853> Painel sincronizado (Layout V2).\`\n${url}`, flags: 64 });
        }

        if (customId === "sincronizar_elite") {
            const channelId = general.get("ticket_elite.channelId");
            const mensagemId = general.get("ticket_elite.mensagemId");
            const mensagemIds = general.get("ticket_elite.mensagemIds") || [];
            const channel = client.channels.cache.get(channelId);

            if (!channel) {
                return interaction.reply({ content: "\`<a:X_:1138761844488671305> O canal salvo não existe mais. Por favor, poste novamente.\`", flags: 64 });
            }

            const funcoes = general.get("ticket_elite.funcoes") || [];
            const configBotao = general.get("ticket.botao") || { emoji: "1246953296321577020", style: 1 };
            const tipoEnviarMsg = general.get("ticket_elite.tipoenviarmsgtckt") || false;

            const oldIds = mensagemIds.length ? mensagemIds : (mensagemId ? [mensagemId] : []);
            let pages;
            if (tipoEnviarMsg) {
                const tipoMensagem = general.get("ticket_elite.tipomsg") || false;
                const options = funcoes.map(funcao => ({
                    label: funcao.nome,
                    description: funcao.preDescricao,
                    value: `elite_ticket_${funcao.nome}`,
                    emoji: getSafeEmoji(funcao.emoji || configBotao.emoji)
                }));
                pages = tipoMensagem
                    ? buildTicketSelectPanelV2({
                        titulo: null,
                        descricao: general.get("ticket_elite.aparencia.content") || "Selecione uma opção abaixo para abrir ticket",
                        cor: general.get("bot.cor") || "#00FFFF",
                        selectCustomId: "ticket_select_elite",
                        placeholder: "Clique aqui para ver as opções de atendimento",
                        options,
                        thumbnailUrl: general.get("ticket_elite.aparencia.miniatura") || null,
                        bannerUrl: general.get("ticket_elite.aparencia.banner") || null,
                        bannerPosition: "above"
                    })
                    : buildTicketSelectPanelV2({
                        titulo: general.get("ticket_elite.aparencia.titulo") || "Central de atendimento",
                        descricao: general.get("ticket_elite.aparencia.descricao") || "Selecione uma função no menu abaixo para abrir um ticket Elite.",
                        cor: general.get("ticket_elite.aparencia.cor") || (general.get("bot.cor") || "#00FFFF"),
                        selectCustomId: "ticket_select_elite",
                        placeholder: "Clique aqui para ver as opções de atendimento",
                        options,
                        thumbnailUrl: general.get("ticket_elite.aparencia.miniatura") || null,
                        bannerUrl: general.get("ticket_elite.aparencia.banner") || null,
                        bannerPosition: "above"
                    });
            } else {
                pages = buildTicketPanelV2({
                    titulo: general.get("ticket_elite.aparencia.titulo") || "Central de atendimento",
                    descricao: general.get("ticket_elite.aparencia.descricao") || "Selecione uma função abaixo para abrir um ticket Elite.",
                    cor: general.get("bot.cor") || "#00FFFF",
                    funcoes,
                    buttonStyle: configBotao.style || 2,
                    buttonEmoji: configBotao.emoji || null,
                    prefixCustomId: "elite_ticket_",
                    thumbnailUrl: general.get("ticket_elite.aparencia.miniatura") || null,
                    bannerUrl: general.get("ticket_elite.aparencia.banner") || null,
                    bannerPosition: "above"
                });
            }

            const ids = await upsertV2MultiMessage(client, channel, oldIds, pages);
            general.set("ticket_elite.mensagemId", ids[0]);
            general.set("ticket_elite.mensagemIds", ids);
            const url = `https://discord.com/channels/${interaction.guild.id}/${channelId}/${ids[0]}`;
            return interaction.reply({ content: `\`<:certob:1492079602338762853> Painel Elite sincronizado (Layout V2).\`\n${url}`, flags: 64 });
        }
        

        async function verFuncoes(interaction, client) {
            const funcoesConfiguradas = general.get("ticket.funcoes") || [];
        
            if (funcoesConfiguradas.length === 0) {
                return interaction.reply({
                    content: "\`<a:X_:1138761844488671305> Nenhuma função configurada.\`",
                    flags: 64
                });
            }

            const function244 = funcoesConfiguradas.map((funcao, index) => `**${index + 1}.** \`${funcao.emoji ? `${funcao.emoji} - ` : ""}${funcao.nome}\``).join('\n')

        
            await interaction.reply({
                content: `# 📌 Categorias Existentes\n\n${function244}`,
                flags: 64
            });
        }

        
        if (customId === "ver_funcoes") {

            verFuncoes(interaction, client)

        }
        
    }
};
