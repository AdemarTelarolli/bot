const { ApplicationCommandType, ModalBuilder, TextInputBuilder, ActionRowBuilder, TextInputStyle, ChannelSelectMenuBuilder, RoleSelectMenuBuilder, UserSelectMenuBuilder, ChannelType, ButtonBuilder, Routes, PermissionFlagsBits } = require("discord.js");
const { owner } = require("../../config.json");
const { general } = require("../../DataBaseJson");
const { config, configuracoes, configticket, ticketConfigMenu, aparencia, personalizar, gerenciarpainelElite, eliteConfigMenu, protecao, atualizarProtecaoPainel, configCallRank, configSetPainelRank, configSugestoes, configPrefix, configPrefixP, configPrefixNick, configBlacklist } = require("../../Functions/painel");
const { updateRankForGuild, resetGuildRank, adjustUserTime, updateSetPainelRankForGuild, resetSetPainelRank } = require("../../Functions/callrank");
const { configbotao, configfuncoes, painelticket, aparenciaElite, configbotaoElite } = require("../../Functions/restante");
const { v2Card, v2Divider, v2RowWithButton, sendV2Message, respondInteractionV2, sendDMV2 } = require("../../Functions/uiV2");
const { buildPanel: buildDevolutivaPanel, setState: setDevolutivaState, resolveState: getDevolutivaState, clearState: clearDevolutivaState, applyTemplate: applyDevolutivaTemplate } = require("../../Functions/devolutiva");

module.exports = {
    name: "interactionCreate",
    run: async (interaction, client) => {
        const { customId } = interaction;
        if (!customId) return;

        if (customId === "config_blacklist") {
            return configBlacklist(interaction, client);
        }

        if (customId === "blacklist_toggle") {
            const status = general.get("blacklist.status") || false;
            general.set("blacklist.status", !status);
            return configBlacklist(interaction, client);
        }

        if (customId === "blacklist_set_log_add") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("blacklist_select_log_add")
                .setPlaceholder("Selecione o canal para logs de adição")
                .addChannelTypes(ChannelType.GuildText)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione o canal para logs de **Adição à Blacklist**:", components: [row], flags: 64 });
        }

        if (customId === "blacklist_select_log_add") {
            const canalId = interaction.values[0];
            general.set("blacklist.logs_add", canalId);
            await interaction.deferUpdate().catch(() => null);
            return configBlacklist(interaction, client);
        }

        if (customId === "blacklist_set_log_try") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("blacklist_select_log_try")
                .setPlaceholder("Selecione o canal para logs de tentativas")
                .addChannelTypes(ChannelType.GuildText)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione o canal para logs de **Tentativas/Remoção de Blacklist**:", components: [row], flags: 64 });
        }

        if (customId === "blacklist_select_log_try") {
            const canalId = interaction.values[0];
            general.set("blacklist.logs_try", canalId);
            await interaction.deferUpdate().catch(() => null);
            return configBlacklist(interaction, client);
        }

        if (customId === "blacklist_set_roles_add") {
            const select = new RoleSelectMenuBuilder()
                .setCustomId("blacklist_select_roles_add")
                .setPlaceholder("Selecione cargos que podem adicionar")
                .setMinValues(1)
                .setMaxValues(10);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione os cargos permitidos para **Adicionar** à Blacklist:", components: [row], flags: 64 });
        }

        if (customId === "blacklist_select_roles_add") {
            general.set("blacklist.roles_add", interaction.values);
            await interaction.deferUpdate().catch(() => null);
            return configBlacklist(interaction, client);
        }

        if (customId === "blacklist_set_roles_rem") {
            const select = new RoleSelectMenuBuilder()
                .setCustomId("blacklist_select_roles_rem")
                .setPlaceholder("Selecione cargos que podem remover")
                .setMinValues(1)
                .setMaxValues(10);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione os cargos permitidos para **Remover** da Blacklist:", components: [row], flags: 64 });
        }

        if (customId === "blacklist_select_roles_rem") {
            general.set("blacklist.roles_rem", interaction.values);
            await interaction.deferUpdate().catch(() => null);
            return configBlacklist(interaction, client);
        }

        if (customId === "abrir_modal_blacklist") {
            const modal = new ModalBuilder()
                .setCustomId('modal_add_blacklist')
                .setTitle('Adicionar à Blacklist');

            const idDcInput = new TextInputBuilder()
                .setCustomId('id_dc')
                .setLabel('ID do Discord')
                .setStyle(TextInputStyle.Short)
                .setPlaceholder('Ex: 123456789012345678')
                .setRequired(true);

            const idJogoInput = new TextInputBuilder()
                .setCustomId('id_jogo')
                .setLabel('ID no Jogo')
                .setStyle(TextInputStyle.Short)
                .setPlaceholder('Ex: 550')
                .setRequired(true);

            const provaInput = new TextInputBuilder()
                .setCustomId('provas')
                .setLabel('Provas (Link/Texto)')
                .setStyle(TextInputStyle.Paragraph)
                .setPlaceholder('Link da imagem ou vídeo da prova')
                .setRequired(true);

            const motivoInput = new TextInputBuilder()
                .setCustomId('motivo')
                .setLabel('Motivo')
                .setStyle(TextInputStyle.Paragraph)
                .setPlaceholder('Descreva o motivo do banimento')
                .setRequired(true);

            modal.addComponents(
                new ActionRowBuilder().addComponents(idDcInput),
                new ActionRowBuilder().addComponents(idJogoInput),
                new ActionRowBuilder().addComponents(motivoInput),
                new ActionRowBuilder().addComponents(provaInput)
            );
            return interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && customId === "modal_add_blacklist") {
            const id_dc = interaction.fields.getTextInputValue('id_dc').trim();
            const id_jogo = interaction.fields.getTextInputValue('id_jogo').trim();
            const motivo = interaction.fields.getTextInputValue('motivo').trim();
            const provas = interaction.fields.getTextInputValue('provas').trim();
            
            if (!/^\d{17,20}$/.test(id_dc)) {
                return interaction.reply({ content: "`❌` ID do Discord inválido.", flags: 64 });
            }

            const bl = general.get("blacklist_global") || {};
            bl[id_dc] = {
                id_jogo,
                motivo,
                provas,
                executor: interaction.user.id,
                data: Date.now()
            };
            general.set("blacklist_global", bl);

            // Tentar remover cargos do usuário no servidor se ele estiver presente
            const member = await interaction.guild.members.fetch(id_dc).catch(() => null);
            if (member) {
                try {
                    const rolesToRemove = member.roles.cache.filter(r => r.id !== interaction.guild.id);
                    if (rolesToRemove.size > 0) {
                        await member.roles.remove(rolesToRemove, "Usuário adicionado à Blacklist");
                    }
                } catch (e) {
                    console.error("[Blacklist] Erro ao remover cargos:", e);
                }
            }
 
            // Enviar Log V2
            const logChannelId = general.get("blacklist.logs_add");
            if (logChannelId) {
                const logChannel = client.channels.cache.get(logChannelId) || await client.channels.fetch(logChannelId).catch(() => null);
                
                if (logChannel) {
                    const card = v2Card({
                        title: "USUARIO ADICIONADO A BLACK LIST",
                        description: null,
                        accentColor: "#800080", // ROXO solicitado
                        thumbnailUrl: member ? member.displayAvatarURL({ dynamic: true }) : null,
                        fields: [
                            { name: "USUÁRIO", value: `<@${id_dc}> - \`${id_dc}\`` },
                            { name: "ID NO JOGO", value: `\`${id_jogo}\`` },
                            { name: "MOTIVO", value: motivo },
                            { name: "PROVAS", value: provas },
                            { name: "EXECUTOR", value: `${interaction.user.username} / <@${interaction.user.id}>` }
                        ]
                    });
                    await sendV2Message(client, logChannelId, card);
                }
            }

            return interaction.reply({ content: `<:certob:1492079602338762853> Usuário <@${id_dc}> adicionado à Blacklist com sucesso.`, flags: 64 });
        }

        if (customId.startsWith("testautomsg_select_")) {
            const ownerId = customId.replace("testautomsg_select_", "");
            if (ownerId !== interaction.user.id) {
                    return interaction.reply({ content: "`❌` Este seletor não é seu.", flags: 64 }).catch(() => null);
            }
            await interaction.deferUpdate().catch(() => null);
            const msgId = interaction.values?.[0];
            const lista = general.get("auto.mensagens") || [];
            const item = lista.find(m => String(m.id) === String(msgId));
            if (!item) {
                    return interaction.followUp({ content: "`❌` Mensagem automática não encontrada.", flags: 64 }).catch(() => null);
            }
            const destinos = Array.isArray(item.channels) ? item.channels.filter(Boolean) : [];
            const targetId = destinos[0] || null;
            if (!targetId) {
                    return interaction.followUp({ content: "`❌` Defina pelo menos 1 canal nesta mensagem automática.", flags: 64 }).catch(() => null);
            }
            const channel = client.channels.cache.get(targetId) || await client.channels.fetch(targetId).catch(() => null);
            if (!channel?.isTextBased?.()) {
                    return interaction.followUp({ content: "`❌` Canal inválido ou inacessível.", flags: 64 }).catch(() => null);
            }
            const me = interaction.guild.members.me || await interaction.guild.members.fetchMe().catch(() => null);
            if (me) {
                const perms = channel.permissionsFor(me);
                const missing = [];
                if (!perms?.has(PermissionFlagsBits.ViewChannel)) missing.push("Ver Canal");
                if (!perms?.has(PermissionFlagsBits.SendMessages)) missing.push("Enviar Mensagens");
                if (channel.isThread?.() && !perms?.has(PermissionFlagsBits.SendMessagesInThreads)) missing.push("Enviar Mensagens em Tópicos");
                if (missing.length) {
                        return interaction.followUp({ content: `\`❌ Sem permissão no canal: ${missing.join(", ")}.\``, flags: 64 }).catch(() => null);
                }
            }
            const toApiEmoji = (raw) => {
                const s = String(raw || "").trim();
                if (!s) return null;
                const m = s.match(/^<(?<anim>a?):(?<name>[A-Za-z0-9_]{2,32}):(?<id>\d{17,20})>$/);
                if (m?.groups?.id) return { id: m.groups.id, name: m.groups.name, animated: m.groups.anim === "a" };
                if (/^\d{17,20}$/.test(s)) return { id: s };
                // unicode emoji simples
                if (!s.includes(":")) return { name: s };
                return null;
            };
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
            const components = [...card];
            if (buttonMode !== "no_button") {
                if (buttonMode === "custom_link" && /^https?:\/\/\S+/i.test(String(item.buttonUrl || ""))) {
                    const row = {
                        type: 1,
                        components: [
                            {
                                type: 2,
                                style: 5,
                                label: String(item.buttonLabel || "Abrir").slice(0, 80),
                                url: String(item.buttonUrl).trim(),
                                ...(toApiEmoji(item.buttonEmoji) ? { emoji: toApiEmoji(item.buttonEmoji) } : {})
                            }
                        ]
                    };
                    components.push(row);
                } else {
                    components.push({
                        type: 1,
                        components: [
                            {
                                type: 2,
                                style: 2,
                                label: "Mensagem automática",
                                custom_id: `auto_disabled_${item.id}`,
                                disabled: true
                            }
                        ]
                    });
                }
            }
            let sent = null;
            try {
                sent = await client.rest.post(Routes.channelMessages(channel.id), {
                    body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components }
                });
            } catch (e) {
                const code = e?.code ? ` (code: ${e.code})` : "";
                const msg = String(e?.message || "Erro desconhecido").slice(0, 160);
                return interaction.followUp({ content: `\`❌ Falha ao enviar: ${msg}${code}\``, flags: 64 }).catch(() => null);
            }
            if (!sent) return interaction.followUp({ content: "`❌` Falha ao enviar o teste no canal selecionado.", flags: 64 }).catch(() => null);
            return interaction.followUp({ content: `<:certob:1492079602338762853> Teste enviado para <#${channel.id}>.`, flags: 64 }).catch(() => null);
        }

        if (customId === '' && interaction.values.includes('')) { };

        if (customId === "statusticket") {
            const status = general.get("ticket.status");
            const statusset = !status;
            general.set("ticket.status", statusset);
            config(interaction, client);
        };

        

        if (customId === "gerenciatipo") {
            const status = general.get("ticket.tipomsg");
            const statusset = !status;
            general.set("ticket.tipomsg", statusset);
            aparencia(interaction, client);
        };

        if (customId === "configbotao") {
            configbotao(interaction, client);
        };
        if (customId === "configbotao_elite") {
            configbotaoElite(interaction, client);
        };

        
        if (customId === "configuracoes") {
            configuracoes(interaction, client);
        };
    
        if (customId === "voltar00") {
            config(interaction, client);
        };

        if (customId === "ticketconfig2024") {
            configticket(interaction, client);
        };

        if (customId === "config_callrank") {
            return configCallRank(interaction, client);
        }
        if (customId === "callrank_back") {
            return config(interaction, client);
        }
        if (customId === "callrank_set_rank_channel") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("callrank_select_rank_channel")
                .setPlaceholder("Selecione o canal do rank (texto)")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione o canal onde o rank será postado/atualizado:", components: [row], flags: 64 });
        }
        if (customId === "callrank_set_logs_channel") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("callrank_select_logs_channel")
                .setPlaceholder("Selecione o canal de logs (texto)")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione o canal onde os logs de call serão enviados:", components: [row], flags: 64 });
        }
        if (customId === "callrank_select_rank_channel") {
            const canalId = interaction.values?.[0];
            if (canalId) {
                const guildId = interaction.guild.id;
                const cfg = general.get(`callrank.${guildId}`) || {};
                cfg.rank_channel_id = canalId;
                general.set(`callrank.${guildId}`, cfg);
            }
            await interaction.deferUpdate().catch(() => null);
            return configCallRank(interaction, client);
        }
        if (customId === "callrank_select_logs_channel") {
            const canalId = interaction.values?.[0];
            if (canalId) {
                const guildId = interaction.guild.id;
                const cfg = general.get(`callrank.${guildId}`) || {};
                cfg.logs_channel_id = canalId;
                general.set(`callrank.${guildId}`, cfg);
            }
            await interaction.deferUpdate().catch(() => null);
            return configCallRank(interaction, client);
        }
        if (customId === "callrank_set_interval") {
            const guildId = interaction.guild.id;
            const cfg = general.get(`callrank.${guildId}`) || {};
            const intervalMsRaw = Number(cfg.interval_ms);
            const intervalMs = Number.isFinite(intervalMsRaw) && intervalMsRaw >= 60 * 1000 ? intervalMsRaw : 10 * 60 * 1000;
            const intervalMin = Math.max(1, Math.round(intervalMs / 60000));
            const modal = new ModalBuilder().setCustomId("callrank_modal_interval").setTitle("Atualização do Rank");
            const input = new TextInputBuilder()
                .setCustomId("callrank_interval_min")
                .setLabel("Atualizar a cada quantos minutos?")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(String(intervalMin));
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (customId === "callrank_set_ignored_channels") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("callrank_select_ignored_channels")
                .setPlaceholder("Selecione canais de voz para ignorar")
                .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
                .setMinValues(1)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione os canais de voz que **não** devem contar horas:", components: [row], flags: 64 });
        }
        if (customId === "callrank_select_ignored_channels") {
            const ids = Array.isArray(interaction.values) ? interaction.values : [];
            const guildId = interaction.guild.id;
            const cfg = general.get(`callrank.${guildId}`) || {};
            cfg.ignored_voice_channel_ids = ids;
            general.set(`callrank.${guildId}`, cfg);
            await interaction.deferUpdate().catch(() => null);
            return configCallRank(interaction, client);
        }
        if (customId === "callrank_clear_ignored_channels") {
            const guildId = interaction.guild.id;
            const cfg = general.get(`callrank.${guildId}`) || {};
            cfg.ignored_voice_channel_ids = [];
            general.set(`callrank.${guildId}`, cfg);
            await interaction.reply({ content: "<:certob:1492079602338762853> Canais ignorados limpos.", flags: 64 }).catch(() => null);
            return;
        }
        if (customId === "callrank_update_now") {
            try { await interaction.deferReply({ flags: 64 }).catch(() => null); } catch {}
            await updateRankForGuild(client, interaction.guild.id).catch(() => null);
            await interaction.editReply({ content: "<:certob:1492079602338762853> Rank atualizado agora." }).catch(() => null);
            return;
        }
        if (customId === "callrank_reset_month") {
            const guildId = interaction.guild.id;
            await resetGuildRank(client, guildId).catch(() => null);
            await interaction.reply({ content: "<:certob:1492079602338762853> Rank resetado (zerado geral).", flags: 64 }).catch(() => null);
            return;
        }
        if (customId === "callrank_adjust") {
            general.delete(`callrank_adjust.${interaction.user.id}`);
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("callrank_adj_add").setLabel("Adicionar").setEmoji("➕").setStyle(3),
                new ButtonBuilder().setCustomId("callrank_adj_remove").setLabel("Remover").setEmoji("➖").setStyle(4),
                new ButtonBuilder().setCustomId("callrank_adj_cancel").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            return interaction.reply({ content: "Deseja **adicionar** ou **remover** horas?", components: [row], flags: 64 });
        }
        if (customId === "callrank_adj_cancel") {
            general.delete(`callrank_adjust.${interaction.user.id}`);
            return configCallRank(interaction, client);
        }
        if (customId === "callrank_adj_add" || customId === "callrank_adj_remove") {
            const mode = customId === "callrank_adj_add" ? "add" : "remove";
            general.set(`callrank_adjust.${interaction.user.id}`, { mode });

            const select = new UserSelectMenuBuilder()
                .setCustomId("callrank_adj_user_select")
                .setPlaceholder("Selecione o usuário")
                .setMinValues(1)
                .setMaxValues(1);
            const row1 = new ActionRowBuilder().addComponents(select);
            const row2 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("callrank_adj_id").setLabel("Informar ID").setEmoji("🆔").setStyle(1),
                new ButtonBuilder().setCustomId("callrank_adj_cancel").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            return interaction.update({ content: `Modo: **${mode === "add" ? "Adicionar" : "Remover"}**\nSelecione o usuário:`, components: [row1, row2] });
        }
        if (customId === "callrank_adj_id") {
            const modal = new ModalBuilder().setCustomId("callrank_adj_id_modal").setTitle("Selecionar Usuário");
            const input = new TextInputBuilder()
                .setCustomId("callrank_adj_user_id")
                .setLabel("ID do usuário")
                .setStyle(TextInputStyle.Short)
                .setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (customId === "callrank_adj_user_select") {
            const temp = general.get(`callrank_adjust.${interaction.user.id}`) || {};
            const targetId = interaction.values?.[0];
            if (!temp.mode || !targetId) {
                return interaction.update({ content: "`❌` Selecione o modo e o usuário novamente.", components: [] });
            }
            general.set(`callrank_adjust.${interaction.user.id}`, { ...temp, targetId });
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("callrank_adj_amt_1").setLabel("1 HR").setStyle(1),
                new ButtonBuilder().setCustomId("callrank_adj_amt_7").setLabel("7 HR").setStyle(1),
                new ButtonBuilder().setCustomId("callrank_adj_amt_24").setLabel("24 HR").setStyle(1),
                new ButtonBuilder().setCustomId("callrank_adj_amt_custom").setLabel("Personalizado").setStyle(2)
            );
            const row2 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("callrank_adj_cancel").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            return interaction.update({ content: `Usuário selecionado: <@${targetId}> (\`${targetId}\`)\nEscolha a quantidade:`, components: [row, row2] });
        }
        if (interaction.isModalSubmit() && customId === "callrank_adj_id_modal") {
            const raw = String(interaction.fields.getTextInputValue("callrank_adj_user_id") || "").trim();
            const match = raw.match(/\d{17,20}/);
            const targetId = match ? match[0] : null;
            const temp = general.get(`callrank_adjust.${interaction.user.id}`) || {};
            if (!temp.mode || !targetId) {
                return interaction.reply({ content: "`❌` ID inválido ou modo não selecionado.", flags: 64 });
            }
            general.set(`callrank_adjust.${interaction.user.id}`, { ...temp, targetId });
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("callrank_adj_amt_1").setLabel("1 HR").setStyle(1),
                new ButtonBuilder().setCustomId("callrank_adj_amt_7").setLabel("7 HR").setStyle(1),
                new ButtonBuilder().setCustomId("callrank_adj_amt_24").setLabel("24 HR").setStyle(1),
                new ButtonBuilder().setCustomId("callrank_adj_amt_custom").setLabel("Personalizado").setStyle(2)
            );
            const row2 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("callrank_adj_cancel").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            return interaction.reply({ content: `Usuário selecionado: <@${targetId}> (\`${targetId}\`)\nEscolha a quantidade:`, components: [row, row2], flags: 64 });
        }
        if (customId === "callrank_adj_amt_custom") {
            const modal = new ModalBuilder().setCustomId("callrank_adj_custom_modal").setTitle("Quantidade Personalizada");
            const input = new TextInputBuilder()
                .setCustomId("callrank_adj_hours")
                .setLabel("Horas (ex: 3)")
                .setStyle(TextInputStyle.Short)
                .setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (customId === "callrank_adj_amt_1" || customId === "callrank_adj_amt_7" || customId === "callrank_adj_amt_24") {
            const temp = general.get(`callrank_adjust.${interaction.user.id}`) || {};
            const hours = customId === "callrank_adj_amt_1" ? 1 : (customId === "callrank_adj_amt_7" ? 7 : 24);
            const targetId = temp.targetId;
            if (!temp.mode || !targetId) {
                return interaction.update({ content: "`❌` Selecione o modo e o usuário novamente.", components: [] });
            }
            const deltaMs = hours * 60 * 60 * 1000 * (temp.mode === "remove" ? -1 : 1);
            const newMs = await adjustUserTime(client, interaction.guild.id, targetId, deltaMs);
            general.delete(`callrank_adjust.${interaction.user.id}`);
            await interaction.update({ content: `<:certob:1492079602338762853> Ajuste aplicado para <@${targetId}>. Total agora: \`${Math.floor(newMs/3600000)}h\``, components: [] }).catch(() => null);
            await updateRankForGuild(client, interaction.guild.id).catch(() => null);
            return;
        }
        if (interaction.isModalSubmit() && customId === "callrank_adj_custom_modal") {
            const temp = general.get(`callrank_adjust.${interaction.user.id}`) || {};
            const targetId = temp.targetId;
            const hours = parseInt(interaction.fields.getTextInputValue("callrank_adj_hours"), 10);
            if (!temp.mode || !targetId) {
                return interaction.reply({ content: "`❌` Selecione o modo e o usuário novamente.", flags: 64 });
            }
            if (!Number.isFinite(hours) || hours < 1 || hours > 720) {
                return interaction.reply({ content: "`❌` Valor inválido. Use horas entre 1 e 720.", flags: 64 });
            }
            const deltaMs = hours * 60 * 60 * 1000 * (temp.mode === "remove" ? -1 : 1);
            const newMs = await adjustUserTime(client, interaction.guild.id, targetId, deltaMs);
            general.delete(`callrank_adjust.${interaction.user.id}`);
            try { await interaction.deferReply({ flags: 64 }).catch(() => null); } catch {}
            await updateRankForGuild(client, interaction.guild.id).catch(() => null);
            await interaction.editReply({ content: `<:certob:1492079602338762853> Ajuste aplicado para <@${targetId}>. Total agora: \`${Math.floor(newMs/3600000)}h\`` }).catch(() => null);
            return;
        }
        if (interaction.isModalSubmit() && customId === "callrank_modal_interval") {
            const min = parseInt(interaction.fields.getTextInputValue("callrank_interval_min"), 10);
            if (!Number.isFinite(min) || min < 1 || min > 1440) {
                return interaction.reply({ content: "`❌` Valor inválido. Use minutos entre 1 e 1440.", flags: 64 });
            }
            const guildId = interaction.guild.id;
            const cfg = general.get(`callrank.${guildId}`) || {};
            cfg.interval_ms = min * 60 * 1000;
            general.set(`callrank.${guildId}`, cfg);
            await interaction.reply({ content: "<:certob:1492079602338762853> Atualização do rank configurada.", flags: 64 }).catch(() => null);
            return;
        }

        if (customId === "config_setpainelrank") {
            return configSetPainelRank(interaction, client);
        }
        if (customId === "config_sugestoes") {
            return configSugestoes(interaction, client);
        }
        if (customId === "config_prefix" || customId === "config_profile_p") {
            return configPrefix(interaction, client);
        }
        if (customId === "prefix_back") {
            return config(interaction, client);
        }
        if (customId === "prefix_open_p") {
            return configPrefixP(interaction, client);
        }
        if (customId === "prefix_open_nick") {
            return configPrefixNick(interaction, client);
        }

        const buildList = (arr, mapFn) => {
            const a = (Array.isArray(arr) ? arr : []).filter(Boolean);
            return a.length ? a.map(mapFn).join(" ⬢ ") : "`Nenhum definido`";
        };

        if (customId === "prefix_p_channels") {
            const list = general.get(`profilecmd.${interaction.guild.id}.channels`) || [];
            const ids = Array.isArray(list) ? list : [list].filter(Boolean);
            const cor = general.get("bot.cor") || "#00FFFF";
            const card = v2Card({
                title: "Prefix ⬢ !p ⬢ Canais",
                description: "-# Adicione ou remova canais permitidos para usar `!p`.",
                accentColor: cor,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                fields: [{ name: "Canais atuais", value: buildList(ids, id => `<#${id}>`) }],
                titleDivider: true
            });
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("prefix_p_channels_add").setLabel("Adicionar").setEmoji("➕").setStyle(3),
                new ButtonBuilder().setCustomId("prefix_p_channels_remove").setLabel("Remover").setEmoji("➖").setStyle(4),
                new ButtonBuilder().setCustomId("prefix_open_p").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            return respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
        }
        if (customId === "prefix_p_channels_add") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("prefix_p_channels_add_select")
                .setPlaceholder("Selecione canais para adicionar")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setMinValues(1)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione os canais para adicionar:", components: [row], flags: 64 });
        }
        if (customId === "prefix_p_channels_remove") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("prefix_p_channels_remove_select")
                .setPlaceholder("Selecione canais para remover")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setMinValues(1)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione os canais para remover:", components: [row], flags: 64 });
        }
        if (customId === "prefix_p_channels_add_select") {
            const prevRaw = general.get(`profilecmd.${interaction.guild.id}.channels`) || [];
            const prev = Array.isArray(prevRaw) ? prevRaw.filter(Boolean) : [prevRaw].filter(Boolean);
            const add = Array.isArray(interaction.values) ? interaction.values.filter(Boolean) : [];
            general.set(`profilecmd.${interaction.guild.id}.channels`, Array.from(new Set([...prev, ...add])));
            await interaction.deferUpdate().catch(() => null);
            return configPrefixP(interaction, client);
        }
        if (customId === "prefix_p_channels_remove_select") {
            const prevRaw = general.get(`profilecmd.${interaction.guild.id}.channels`) || [];
            const prev = Array.isArray(prevRaw) ? prevRaw.filter(Boolean) : [prevRaw].filter(Boolean);
            const rem = new Set((Array.isArray(interaction.values) ? interaction.values : []).filter(Boolean));
            general.set(`profilecmd.${interaction.guild.id}.channels`, prev.filter(id => !rem.has(id)));
            await interaction.deferUpdate().catch(() => null);
            return configPrefixP(interaction, client);
        }
        if (customId === "prefix_p_roles") {
            const list = general.get(`profilecmd.${interaction.guild.id}.roles`) || [];
            const ids = Array.isArray(list) ? list : [list].filter(Boolean);
            const cor = general.get("bot.cor") || "#00FFFF";
            const card = v2Card({
                title: "Prefix ⬢ !p ⬢ Cargos",
                description: "-# Cargos que podem usar `!p` em qualquer canal.",
                accentColor: cor,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                fields: [{ name: "Cargos atuais", value: buildList(ids, id => `<@&${id}>`) }],
                titleDivider: true
            });
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("prefix_p_roles_add").setLabel("Adicionar").setEmoji("➕").setStyle(3),
                new ButtonBuilder().setCustomId("prefix_p_roles_remove").setLabel("Remover").setEmoji("➖").setStyle(4),
                new ButtonBuilder().setCustomId("prefix_open_p").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            return respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
        }
        if (customId === "prefix_p_roles_add") {
            const select = new RoleSelectMenuBuilder()
                .setCustomId("prefix_p_roles_add_select")
                .setPlaceholder("Selecione cargos para adicionar")
                .setMinValues(1)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione os cargos para adicionar:", components: [row], flags: 64 });
        }
        if (customId === "prefix_p_roles_remove") {
            const select = new RoleSelectMenuBuilder()
                .setCustomId("prefix_p_roles_remove_select")
                .setPlaceholder("Selecione cargos para remover")
                .setMinValues(1)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione os cargos para remover:", components: [row], flags: 64 });
        }
        if (customId === "prefix_p_roles_add_select") {
            const prevRaw = general.get(`profilecmd.${interaction.guild.id}.roles`) || [];
            const prev = Array.isArray(prevRaw) ? prevRaw.filter(Boolean) : [prevRaw].filter(Boolean);
            const add = Array.isArray(interaction.values) ? interaction.values.filter(Boolean) : [];
            general.set(`profilecmd.${interaction.guild.id}.roles`, Array.from(new Set([...prev, ...add])));
            await interaction.deferUpdate().catch(() => null);
            return configPrefixP(interaction, client);
        }
        if (customId === "prefix_p_roles_remove_select") {
            const prevRaw = general.get(`profilecmd.${interaction.guild.id}.roles`) || [];
            const prev = Array.isArray(prevRaw) ? prevRaw.filter(Boolean) : [prevRaw].filter(Boolean);
            const rem = new Set((Array.isArray(interaction.values) ? interaction.values : []).filter(Boolean));
            general.set(`profilecmd.${interaction.guild.id}.roles`, prev.filter(id => !rem.has(id)));
            await interaction.deferUpdate().catch(() => null);
            return configPrefixP(interaction, client);
        }
        if (customId === "prefix_p_logs") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("prefix_p_logs_select")
                .setPlaceholder("Selecione o canal de logs do !p")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione o canal onde o bot vai enviar logs do comando `!p`:", components: [row], flags: 64 });
        }
        if (customId === "prefix_p_logs_select") {
            const chId = interaction.values?.[0] || null;
            if (chId) general.set(`profilecmd.${interaction.guild.id}.logs`, chId);
            await interaction.deferUpdate().catch(() => null);
            return configPrefixP(interaction, client);
        }

        if (customId === "prefix_nick_channels") {
            const list = general.get(`nickcmd.${interaction.guild.id}.channels`) || [];
            const ids = Array.isArray(list) ? list : [list].filter(Boolean);
            const cor = general.get("bot.cor") || "#00FFFF";
            const card = v2Card({
                title: "Prefix ⬢ !nick ⬢ Canais",
                description: "-# Adicione ou remova canais permitidos para usar `!nick`.",
                accentColor: cor,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                fields: [{ name: "Canais atuais", value: buildList(ids, id => `<#${id}>`) }],
                titleDivider: true
            });
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("prefix_nick_channels_add").setLabel("Adicionar").setEmoji("➕").setStyle(3),
                new ButtonBuilder().setCustomId("prefix_nick_channels_remove").setLabel("Remover").setEmoji("➖").setStyle(4),
                new ButtonBuilder().setCustomId("prefix_open_nick").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            return respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
        }
        if (customId === "prefix_nick_channels_add") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("prefix_nick_channels_add_select")
                .setPlaceholder("Selecione canais para adicionar")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setMinValues(1)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione os canais para adicionar:", components: [row], flags: 64 });
        }
        if (customId === "prefix_nick_channels_remove") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("prefix_nick_channels_remove_select")
                .setPlaceholder("Selecione canais para remover")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setMinValues(1)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione os canais para remover:", components: [row], flags: 64 });
        }
        if (customId === "prefix_nick_channels_add_select") {
            const prevRaw = general.get(`nickcmd.${interaction.guild.id}.channels`) || [];
            const prev = Array.isArray(prevRaw) ? prevRaw.filter(Boolean) : [prevRaw].filter(Boolean);
            const add = Array.isArray(interaction.values) ? interaction.values.filter(Boolean) : [];
            general.set(`nickcmd.${interaction.guild.id}.channels`, Array.from(new Set([...prev, ...add])));
            await interaction.deferUpdate().catch(() => null);
            return configPrefixNick(interaction, client);
        }
        if (customId === "prefix_nick_logs") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("prefix_nick_logs_select")
                .setPlaceholder("Selecione o canal de logs do !nick")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione o canal onde o bot vai enviar logs do comando `!nick`:", components: [row], flags: 64 });
        }
        if (customId === "prefix_nick_logs_select") {
            const chId = interaction.values?.[0] || null;
            if (chId) general.set(`nickcmd.${interaction.guild.id}.logs`, chId);
            await interaction.deferUpdate().catch(() => null);
            return configPrefixNick(interaction, client);
        }
        if (customId === "prefix_nick_channels_remove_select") {
            const prevRaw = general.get(`nickcmd.${interaction.guild.id}.channels`) || [];
            const prev = Array.isArray(prevRaw) ? prevRaw.filter(Boolean) : [prevRaw].filter(Boolean);
            const rem = new Set((Array.isArray(interaction.values) ? interaction.values : []).filter(Boolean));
            general.set(`nickcmd.${interaction.guild.id}.channels`, prev.filter(id => !rem.has(id)));
            await interaction.deferUpdate().catch(() => null);
            return configPrefixNick(interaction, client);
        }
        if (customId === "prefix_nick_roles") {
            const list = general.get(`nickcmd.${interaction.guild.id}.roles`) || [];
            const ids = Array.isArray(list) ? list : [list].filter(Boolean);
            const cor = general.get("bot.cor") || "#00FFFF";
            const card = v2Card({
                title: "Prefix ⬢ !nick ⬢ Cargos",
                description: "-# Cargos que podem usar `!nick` em qualquer canal.",
                accentColor: cor,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                fields: [{ name: "Cargos atuais", value: buildList(ids, id => `<@&${id}>`) }],
                titleDivider: true
            });
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("prefix_nick_roles_add").setLabel("Adicionar").setEmoji("➕").setStyle(3),
                new ButtonBuilder().setCustomId("prefix_nick_roles_remove").setLabel("Remover").setEmoji("➖").setStyle(4),
                new ButtonBuilder().setCustomId("prefix_open_nick").setLabel("Voltar").setEmoji("1246953097033416805").setStyle(2)
            );
            return respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "update" });
        }
        if (customId === "prefix_nick_roles_add") {
            const select = new RoleSelectMenuBuilder()
                .setCustomId("prefix_nick_roles_add_select")
                .setPlaceholder("Selecione cargos para adicionar")
                .setMinValues(1)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione os cargos para adicionar:", components: [row], flags: 64 });
        }
        if (customId === "prefix_nick_roles_remove") {
            const select = new RoleSelectMenuBuilder()
                .setCustomId("prefix_nick_roles_remove_select")
                .setPlaceholder("Selecione cargos para remover")
                .setMinValues(1)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione os cargos para remover:", components: [row], flags: 64 });
        }
        if (customId === "prefix_nick_roles_add_select") {
            const prevRaw = general.get(`nickcmd.${interaction.guild.id}.roles`) || [];
            const prev = Array.isArray(prevRaw) ? prevRaw.filter(Boolean) : [prevRaw].filter(Boolean);
            const add = Array.isArray(interaction.values) ? interaction.values.filter(Boolean) : [];
            general.set(`nickcmd.${interaction.guild.id}.roles`, Array.from(new Set([...prev, ...add])));
            await interaction.deferUpdate().catch(() => null);
            return configPrefixNick(interaction, client);
        }
        if (customId === "prefix_nick_roles_remove_select") {
            const prevRaw = general.get(`nickcmd.${interaction.guild.id}.roles`) || [];
            const prev = Array.isArray(prevRaw) ? prevRaw.filter(Boolean) : [prevRaw].filter(Boolean);
            const rem = new Set((Array.isArray(interaction.values) ? interaction.values : []).filter(Boolean));
            general.set(`nickcmd.${interaction.guild.id}.roles`, prev.filter(id => !rem.has(id)));
            await interaction.deferUpdate().catch(() => null);
            return configPrefixNick(interaction, client);
        }
        if (customId === "sugestoes_back") {
            return config(interaction, client);
        }
        if (customId === "sugestoes_set_panel_channel") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("sugestoes_select_panel_channel")
                .setPlaceholder("Selecione o canal do painel (texto)")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setMinValues(1)
                .setMaxValues(1);
            const row1 = new ActionRowBuilder().addComponents(select);
            const row2 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("sugestoes_set_panel_channel_id").setLabel("Informar ID").setEmoji("🆔").setStyle(1),
                new ButtonBuilder().setCustomId("sugestoes_cfg_close").setLabel("Fechar").setEmoji("<:fechar:1514439102563487894>").setStyle(2)
            );
            return interaction.reply({ content: "Definir **Canal do Painel**:\n- Selecione no menu ou clique em **Informar ID**.", components: [row1, row2], flags: 64 });
        }
        if (customId === "sugestoes_set_panel_channel_id") {
            const modal = new ModalBuilder().setCustomId("sugestoes_modal_set_panel_channel").setTitle("Canal do Painel");
            const input = new TextInputBuilder()
                .setCustomId("sugestoes_panel_channel_id")
                .setLabel("ID do canal (ex: 123...)")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(30);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (customId === "sugestoes_set_target_channel") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("sugestoes_select_target_channel")
                .setPlaceholder("Selecione o canal das sugestões (texto)")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setMinValues(1)
                .setMaxValues(1);
            const row1 = new ActionRowBuilder().addComponents(select);
            const row2 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("sugestoes_set_target_channel_id").setLabel("Informar ID").setEmoji("🆔").setStyle(1),
                new ButtonBuilder().setCustomId("sugestoes_set_target_other_ids").setLabel("Outro Servidor").setEmoji("🌐").setStyle(1),
                new ButtonBuilder().setCustomId("sugestoes_cfg_close").setLabel("Fechar").setEmoji("<:fechar:1514439102563487894>").setStyle(2)
            );
            return interaction.reply({ content: "Definir **Canal das Sugestões**:\n- Selecione no menu ou clique em **Informar ID**.", components: [row1, row2], flags: 64 });
        }
        if (customId === "sugestoes_cfg_close") {
            return interaction.update({ content: "<:certob:1492079602338762853> Ok.", components: [] }).catch(() => null);
        }
        if (customId === "sugestoes_set_target_channel_id") {
            const modal = new ModalBuilder().setCustomId("sugestoes_modal_set_target_channel").setTitle("Canal das Sugestões");
            const input = new TextInputBuilder()
                .setCustomId("sugestoes_target_channel_id")
                .setLabel("ID do canal (ex: 123...)")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(30);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (customId === "sugestoes_set_target_other_ids") {
            const modal = new ModalBuilder().setCustomId("sugestoes_modal_set_target_other").setTitle("Destino (Outro Servidor)");
            const guildInput = new TextInputBuilder()
                .setCustomId("sugestoes_target_guild_id")
                .setLabel("ID do servidor destino")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(30);
            const channelInput = new TextInputBuilder()
                .setCustomId("sugestoes_target_channel_id")
                .setLabel("ID do canal destino")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(30);
            modal.addComponents(
                new ActionRowBuilder().addComponents(guildInput),
                new ActionRowBuilder().addComponents(channelInput)
            );
            return interaction.showModal(modal);
        }
        if (customId === "sugestoes_select_panel_channel") {
            const canalId = interaction.values?.[0];
            if (canalId) {
                general.set(`sugestoes.${interaction.guild.id}.panelChannelId`, canalId);
            }
            await interaction.deferUpdate().catch(() => null);
            return configSugestoes(interaction, client);
        }
        if (customId === "sugestoes_select_target_channel") {
            const canalId = interaction.values?.[0];
            if (canalId) {
                general.set(`sugestoes.${interaction.guild.id}.targetChannelId`, canalId);
                general.set(`sugestoes.${interaction.guild.id}.targetGuildId`, interaction.guild.id);
            }
            await interaction.deferUpdate().catch(() => null);
            return configSugestoes(interaction, client);
        }
        if (customId === "sugestoes_post_panel") {
            const panelChannelId =
                general.get(`sugestoes.${interaction.guild.id}.panelChannelId`) ||
                general.get(`sugestoes.${interaction.guild.id}.channelId`) ||
                general.get("sugestoes.channelId") ||
                null;
            const targetChannelId =
                general.get(`sugestoes.${interaction.guild.id}.targetChannelId`) ||
                general.get(`sugestoes.${interaction.guild.id}.channelId`) ||
                general.get("sugestoes.channelId") ||
                null;
            if (!panelChannelId) {
                return interaction.reply({ content: "❌ Defina o canal do painel primeiro.", flags: 64 });
            }
            if (!targetChannelId) {
                return interaction.reply({ content: "❌ Defina o canal das sugestões primeiro.", flags: 64 });
            }
            const ch =
                interaction.guild.channels.cache.get(panelChannelId) ||
                await interaction.guild.channels.fetch(panelChannelId).catch(() => null);
            if (!ch?.isTextBased?.()) {
                return interaction.reply({ content: "❌ Canal inválido para enviar o painel.", flags: 64 });
            }
            const cor = general.get("bot.cor") || "#00FFFF";
            const bannerUrl = general.get("ticket.aparencia.banner") || null;
            const miniaturaUrl = general.get("ticket.aparencia.miniatura") || null;
            const card = v2Card({
                title: "💡 Envie sua sugestão!",
                description: [
                    "Tem alguma ideia para melhorar o servidor? Sua opinião é muito importante pra gente!",
                    "",
                    "Use este espaço para enviar sugestões, melhorias, novas ideias ou qualquer feedback que possa ajudar a comunidade a crescer cada vez mais.",
                    "",
                    "• Seja claro e objetivo na sua sugestão.",
                    "• Evite spam ou mensagens sem sentido.",
                    "• Todas as sugestões serão analisadas pela equipe.",
                    "",
                    "🤝 Juntos podemos deixar tudo ainda melhor!"
                ].join("\n"),
                accentColor: cor,
                thumbnailUrl: miniaturaUrl || null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                bannerUrl: bannerUrl || null,
                bannerPosition: "below",
                fields: [],
                titleDivider: false
            });
            card[0].components.push(
                v2Divider(),
                v2RowWithButton({
                    content: "Clique para enviar sua sugestão",
                    customId: "sugestoes_open_modal",
                    label: "Enviar Sugestão",
                    style: 1,
                    emoji: "💡"
                })
            );
            await sendV2Message(client, ch.id, card).catch(() => null);
            return interaction.reply({ content: "<:certob:1492079602338762853> Painel de sugestões enviado.", flags: 64 });
        }
        if (customId === "sugestoes_open_modal") {
            const modal = new ModalBuilder().setCustomId("sugestoes_modal_submit").setTitle("Enviar Sugestão");
            const input = new TextInputBuilder()
                .setCustomId("sugestoes_texto")
                .setLabel("Qual sua sugestão?")
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(true)
                .setMaxLength(1900);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && customId === "sugestoes_modal_set_panel_channel") {
            const raw = String(interaction.fields.getTextInputValue("sugestoes_panel_channel_id") || "").trim();
            const match = raw.match(/\d{17,20}/);
            const channelId = match ? match[0] : null;
            if (!channelId) {
                return interaction.reply({ content: "❌ ID inválido.", flags: 64 });
            }
            const ch =
                interaction.guild.channels.cache.get(channelId) ||
                await interaction.guild.channels.fetch(channelId).catch(() => null);
            if (!ch?.isTextBased?.()) {
                return interaction.reply({ content: "❌ Canal inválido para painel.", flags: 64 });
            }
            general.set(`sugestoes.${interaction.guild.id}.panelChannelId`, channelId);
            return configSugestoes(interaction, client);
        }
        if (interaction.isModalSubmit() && customId === "sugestoes_modal_set_target_channel") {
            const raw = String(interaction.fields.getTextInputValue("sugestoes_target_channel_id") || "").trim();
            const match = raw.match(/\d{17,20}/);
            const channelId = match ? match[0] : null;
            if (!channelId) {
                return interaction.reply({ content: "❌ ID inválido.", flags: 64 });
            }
            const ch =
                interaction.guild.channels.cache.get(channelId) ||
                await interaction.guild.channels.fetch(channelId).catch(() => null);
            if (!ch?.isTextBased?.()) {
                return interaction.reply({ content: "❌ Canal inválido para sugestões.", flags: 64 });
            }
            general.set(`sugestoes.${interaction.guild.id}.targetChannelId`, channelId);
            general.set(`sugestoes.${interaction.guild.id}.targetGuildId`, interaction.guild.id);
            return configSugestoes(interaction, client);
        }
        if (interaction.isModalSubmit() && customId === "sugestoes_modal_set_target_other") {
            const rawGuild = String(interaction.fields.getTextInputValue("sugestoes_target_guild_id") || "").trim();
            const rawChannel = String(interaction.fields.getTextInputValue("sugestoes_target_channel_id") || "").trim();
            const guildMatch = rawGuild.match(/\d{17,20}/);
            const channelMatch = rawChannel.match(/\d{17,20}/);
            const targetGuildId = guildMatch ? guildMatch[0] : null;
            const targetChannelId = channelMatch ? channelMatch[0] : null;
            if (!targetGuildId || !targetChannelId) {
                return interaction.reply({ content: "❌ IDs inválidos.", flags: 64 });
            }
            const guild =
                client.guilds.cache.get(targetGuildId) ||
                await client.guilds.fetch(targetGuildId).catch(() => null);
            if (!guild) {
                return interaction.reply({ content: "❌ Não estou nesse servidor destino.", flags: 64 });
            }
            const ch =
                guild.channels.cache.get(targetChannelId) ||
                await guild.channels.fetch(targetChannelId).catch(() => null);
            if (!ch?.isTextBased?.()) {
                return interaction.reply({ content: "❌ Canal destino inválido (precisa ser canal de texto).", flags: 64 });
            }
            general.set(`sugestoes.${interaction.guild.id}.targetGuildId`, targetGuildId);
            general.set(`sugestoes.${interaction.guild.id}.targetChannelId`, targetChannelId);
            return configSugestoes(interaction, client);
        }
        if (interaction.isModalSubmit() && customId === "sugestoes_modal_submit") {
            const texto = String(interaction.fields.getTextInputValue("sugestoes_texto") || "").trim();
            if (!texto) {
                return interaction.reply({ content: "❌ Escreva uma sugestão válida.", flags: 64 });
            }
            const channelId =
                general.get(`sugestoes.${interaction.guild.id}.targetChannelId`) ||
                general.get(`sugestoes.${interaction.guild.id}.channelId`) ||
                general.get("sugestoes.channelId") ||
                null;
            const targetGuildId =
                general.get(`sugestoes.${interaction.guild.id}.targetGuildId`) ||
                interaction.guild.id;
            if (!channelId) {
                return interaction.reply({ content: "❌ Canal de sugestões não configurado.", flags: 64 });
            }
            const guild =
                client.guilds.cache.get(targetGuildId) ||
                await client.guilds.fetch(targetGuildId).catch(() => null);
            if (!guild) {
                return interaction.reply({ content: "❌ Não estou no servidor destino configurado.", flags: 64 });
            }
            const ch =
                guild.channels.cache.get(channelId) ||
                await guild.channels.fetch(channelId).catch(() => null);
            if (!ch?.isTextBased?.()) {
                return interaction.reply({ content: "❌ Canal de sugestões inválido.", flags: 64 });
            }
            const cor = general.get("bot.cor") || "#00FFFF";
            const bannerUrl = general.get("ticket.aparencia.banner") || null;
            const miniaturaUrl = interaction.user.displayAvatarURL?.({ dynamic: true, size: 256 }) || null;
            const msg = v2Card({
                title: "Nova Sugestão",
                description: texto,
                accentColor: cor,
                thumbnailUrl: miniaturaUrl || null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                bannerUrl: bannerUrl || null,
                bannerPosition: "below",
                fields: [
                    { name: "Autor", value: `${interaction.user} (\`${interaction.user.id}\`)` },
                    { name: "Servidor de origem", value: `\`${interaction.guild.id}\`` }
                ],
                titleDivider: true
            });
            await sendV2Message(client, ch.id, msg).catch(() => null);
            return interaction.reply({ content: "<:certob:1492079602338762853> Sugestão enviada com sucesso!", flags: 64 });
        }

        if (customId === "devolutiva_set_user_id") {
            const modal = new ModalBuilder().setCustomId("devolutiva_modal_user").setTitle("ID do Player");
            const current = getDevolutivaState(interaction.user.id);
            const input = new TextInputBuilder()
                .setCustomId("devolutiva_user_id")
                .setLabel("ID do player")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(30)
                .setValue(current?.targetId ? String(current.targetId) : "");
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && customId === "devolutiva_modal_user") {
            const raw = String(interaction.fields.getTextInputValue("devolutiva_user_id") || "").trim();
            const m = raw.match(/\d{17,20}/);
            const userId = m ? m[0] : null;
            if (!userId) {
                return interaction.reply({ content: "❌ ID inválido.", flags: 64 });
            }
            setDevolutivaState(interaction.user.id, { targetId: userId });
            const components = buildDevolutivaPanel({ guildName: interaction.guild.name, client, staffId: interaction.user.id });
            await respondInteractionV2(interaction, { components, ephemeral: true, mode: "reply" });
            return;
        }
        if (interaction.isStringSelectMenu && interaction.isStringSelectMenu() && customId === "devolutiva_template_select") {
            const key = interaction.values?.[0];
            if (key) applyDevolutivaTemplate(interaction.user.id, key);
            const components = buildDevolutivaPanel({ guildName: interaction.guild.name, client, staffId: interaction.user.id });
            await respondInteractionV2(interaction, { components, ephemeral: true, mode: "update" }).catch(() => null);
            return;
        }
        if (customId === "devolutiva_edit") {
            const current = getDevolutivaState(interaction.user.id);
            const modal = new ModalBuilder().setCustomId("devolutiva_modal_edit").setTitle("Editar Devolutiva");
            const titleInput = new TextInputBuilder()
                .setCustomId("devolutiva_title")
                .setLabel("Título")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(200)
                .setValue(String(current?.title || "Devolutiva"));
            const bodyInput = new TextInputBuilder()
                .setCustomId("devolutiva_message")
                .setLabel("Mensagem")
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(true)
                .setMaxLength(1800)
                .setValue(String(current?.message || ""));
            modal.addComponents(
                new ActionRowBuilder().addComponents(titleInput),
                new ActionRowBuilder().addComponents(bodyInput)
            );
            return interaction.showModal(modal);
        }
        if (customId === "devolutiva_motivo") {
            const current = getDevolutivaState(interaction.user.id);
            const modal = new ModalBuilder().setCustomId("devolutiva_modal_motivo").setTitle("Motivo (Opcional)");
            const input = new TextInputBuilder()
                .setCustomId("devolutiva_motivo_texto")
                .setLabel("Motivo (ou digite 'remover')")
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(true)
                .setMaxLength(900)
                .setValue(String(current?.motive || ""));
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && customId === "devolutiva_modal_edit") {
            const title = String(interaction.fields.getTextInputValue("devolutiva_title") || "").trim();
            const message = String(interaction.fields.getTextInputValue("devolutiva_message") || "").trim();
            if (!title || !message) {
                return interaction.reply({ content: "❌ Preencha título e mensagem.", flags: 64 });
            }
            setDevolutivaState(interaction.user.id, { templateKey: "custom", title, message });
            const components = buildDevolutivaPanel({ guildName: interaction.guild.name, client, staffId: interaction.user.id });
            await respondInteractionV2(interaction, { components, ephemeral: true, mode: "reply" });
            return;
        }
        if (interaction.isModalSubmit() && customId === "devolutiva_modal_motivo") {
            const raw = String(interaction.fields.getTextInputValue("devolutiva_motivo_texto") || "").trim();
            const motive = ["remover", "remover motivo", "off", "reset", "resetar"].includes(raw.toLowerCase()) ? null : raw;
            setDevolutivaState(interaction.user.id, { motive });
            const components = buildDevolutivaPanel({ guildName: interaction.guild.name, client, staffId: interaction.user.id });
            await respondInteractionV2(interaction, { components, ephemeral: true, mode: "reply" });
            return;
        }
        if (customId === "devolutiva_cancel") {
            clearDevolutivaState(interaction.user.id);
            return interaction.update({ content: "<:certob:1492079602338762853> Devolutiva cancelada.", components: [] }).catch(() => null);
        }
        if (customId === "devolutiva_send") {
            const state = getDevolutivaState(interaction.user.id);
            if (!state?.targetId || !state?.title || !state?.message) {
                return interaction.reply({ content: "❌ Defina o ID do player e escolha/edite o modelo primeiro.", flags: 64 });
            }
            await interaction.deferReply({ flags: 64 }).catch(() => null);
            const user = await client.users.fetch(state.targetId).catch(() => null);
            if (!user) {
                return interaction.editReply({ content: "❌ Não consegui encontrar esse usuário." }).catch(() => null);
            }
            const cor = general.get("bot.cor") || "#00FFFF";
            const bannerUrl = general.get("ticket.aparencia.banner") || null;
            const finalMessage = state.motive
                ? `${state.message}\n\n**Motivo:** ${state.motive}`
                : state.message;
            const components = v2Card({
                title: state.title,
                description: finalMessage,
                accentColor: cor,
                thumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
                bannerUrl: bannerUrl || null,
                bannerPosition: "below",
                titleDivider: false
            });
            const sent = await sendDMV2(client, user, { components }).catch(() => null);
            if (!sent) {
                return interaction.editReply({ content: "❌ Não consegui enviar PV (provavelmente o player está com DM fechada)." }).catch(() => null);
            }
            clearDevolutivaState(interaction.user.id);
            return interaction.editReply({ content: `<:certob:1492079602338762853> Mensagem enviada no PV de <@${user.id}>.` }).catch(() => null);
        }
        if (customId === "setpainelrank_back") {
            return config(interaction, client);
        }
        if (customId === "setpainelrank_set_rank_channel") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("setpainelrank_select_rank_channel")
                .setPlaceholder("Selecione o canal do rank (texto)")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Selecione o canal onde o rank será postado/atualizado:", components: [row], flags: 64 });
        }
        if (customId === "setpainelrank_select_rank_channel") {
            const canalId = interaction.values?.[0];
            if (canalId) {
                const guildId = interaction.guild.id;
                const cfg = general.get(`setpainelrank.${guildId}`) || {};
                cfg.rank_channel_id = canalId;
                general.set(`setpainelrank.${guildId}`, cfg);
            }
            await interaction.deferUpdate().catch(() => null);
            return configSetPainelRank(interaction, client);
        }
        if (customId === "setpainelrank_set_interval") {
            const guildId = interaction.guild.id;
            const cfg = general.get(`setpainelrank.${guildId}`) || {};
            const intervalMsRaw = Number(cfg.interval_ms);
            const intervalMs = Number.isFinite(intervalMsRaw) && intervalMsRaw >= 60 * 1000 ? intervalMsRaw : 10 * 60 * 1000;
            const intervalMin = Math.max(1, Math.round(intervalMs / 60000));
            const modal = new ModalBuilder().setCustomId("setpainelrank_modal_interval").setTitle("Atualização do Rank SetPainel");
            const input = new TextInputBuilder()
                .setCustomId("setpainelrank_interval_min")
                .setLabel("Atualizar a cada quantos minutos?")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(String(intervalMin));
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.isModalSubmit() && customId === "setpainelrank_modal_interval") {
            const min = parseInt(interaction.fields.getTextInputValue("setpainelrank_interval_min"), 10);
            if (!Number.isFinite(min) || min < 1 || min > 1440) {
                return interaction.reply({ content: "`❌` Valor inválido. Use minutos entre 1 e 1440.", flags: 64 });
            }
            const guildId = interaction.guild.id;
            const cfg = general.get(`setpainelrank.${guildId}`) || {};
            cfg.interval_ms = min * 60 * 1000;
            general.set(`setpainelrank.${guildId}`, cfg);
            await interaction.reply({ content: "<:certob:1492079602338762853> Atualização do rank configurada.", flags: 64 }).catch(() => null);
            return;
        }
        if (customId === "setpainelrank_update_now") {
            try { await interaction.deferReply({ flags: 64 }).catch(() => null); } catch {}
            await updateSetPainelRankForGuild(client, interaction.guild.id).catch(() => null);
            await interaction.editReply({ content: "<:certob:1492079602338762853> Rank SetPainel atualizado agora." }).catch(() => null);
            return;
        }
        if (customId === "setpainelrank_reset") {
            await resetSetPainelRank(client, interaction.guild.id).catch(() => null);
            await interaction.reply({ content: "<:certob:1492079602338762853> Rank SetPainel resetado (zerado geral).", flags: 64 }).catch(() => null);
            return;
        }

        if (customId === "gerenciarpainelElite") {
            gerenciarpainelElite(interaction, client);
        };

        if (customId === "painel_elite_back") {
            gerenciarpainelElite(interaction, client);
        };

        
        

        if (customId === "protecao") {
            protecao(interaction, client);
        };
        if (customId === "protecao_relatorio") {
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
            const punicaoCfg = String(general.get("protecao.punicao") || "roles");
            const punicaoLabel = punicaoCfg === "ban"
                ? "Banir"
                : (punicaoCfg === "kick" ? "Expulsar" : (punicaoCfg === "none" ? "Nenhuma" : "Remover cargos"));
            const limiteChannelDelete = Number.isFinite(Number(limitesCfg.channelDelete)) ? Number(limitesCfg.channelDelete) : 3;
            const limiteBanKick = Number.isFinite(Number(limitesCfg.banKick)) ? Number(limitesCfg.banKick) : 3;
            const limiteRoleRemovals = Number.isFinite(Number(limitesCfg.roleRemovals)) ? Number(limitesCfg.roleRemovals) : 10;
            const formatRoleList = (ids) => {
                const arr = Array.isArray(ids) ? ids : [ids].filter(Boolean);
                return arr.length ? arr.map(id => `<@&${id}>`).join(" ⬢ ") : "Nenhum";
            };
            const formatUserList = (ids) => {
                const arr = Array.isArray(ids) ? ids : [ids].filter(Boolean);
                return arr.length ? arr.map(id => `<@${id}>`).join(" ⬢ ") : "Nenhum";
            };
            const lines = [];
            lines.push(`PROTEÇÃO - RELATÓRIO (${interaction.guild?.name || "Servidor"})`);
            lines.push(`Gerado em: ${new Date().toISOString()}`);
            lines.push("");
            lines.push(`Status: ${status ? "Online" : "Offline"}`);
            lines.push(`Canal de logs: ${canalLogs ? `#${canalLogs}` : "Não configurado"}`);
            lines.push(`Janela: ${Math.round(janelaMs / 60000)} min`);
            lines.push(`Punição: ${punicaoLabel}`);
            lines.push(`Limites: channelDelete=${limiteChannelDelete} banKick=${limiteBanKick} roleRemovals=${limiteRoleRemovals}`);
            lines.push("");
            lines.push(`ROLE GUARD: ${roleGuardStatus ? "Online" : "Offline"}`);
            lines.push(`Log setagem (setar tudo): ${logSetAll ? "Online" : "Offline"}`);
            lines.push("");
            lines.push(`Bypass cargos: ${formatRoleList(bypassRoles)}`);
            lines.push(`Bypass usuários: ${formatUserList(bypassUsers)}`);
            lines.push("");
            lines.push("Regras (Cargo -> Pode dar):");
            if (!regras || typeof regras !== "object" || !Object.keys(regras).length) {
                lines.push("- Nenhuma regra configurada");
            } else {
                for (const cargoId of Object.keys(regras)) {
                    const allowedRaw = regras?.[cargoId]?.allowed || [];
                    const allowed = Array.from(new Set((Array.isArray(allowedRaw) ? allowedRaw : [allowedRaw].filter(Boolean)).filter(id => id && id !== cargoId)));
                    lines.push(`- ${cargoId} -> ${allowed.length ? allowed.join(", ") : "Nenhum"}`);
                }
            }
            const report = lines.join("\n");
            const buf = Buffer.from(report, "utf8");
            return interaction.reply({
                content: "`<:certob:1492079602338762853>` Relatório gerado.",
                files: [{ attachment: buf, name: "protecao-relatorio.txt" }],
                flags: 64
            }).catch(() => null);
        };
        if (customId === "protecao_toggle") {
            const status = general.get("protecao.status") || false;
            general.set("protecao.status", !status);
            protecao(interaction, client);
        };
        if (customId === "protecao_set_logs") {
            const select = new ChannelSelectMenuBuilder()
                .setCustomId("protecao_select_logs")
                .setPlaceholder("Selecione o canal de logs (texto)")
                .addChannelTypes(ChannelType.GuildText)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            await interaction.reply({ content: "Selecione o canal de logs da proteção:", components: [row], flags: 64 });
        };
        if (customId === "protecao_select_logs") {
            const canalId = interaction.values[0];
            general.set("protecao.logs_channel", canalId);
            protecao(interaction, client);
        };

        if (customId === "protecao_cfg_limites") {
            const cfg = general.get("protecao.limites") || {};
            const modal = new ModalBuilder().setCustomId("modal_protecao_limites").setTitle("Limites da Proteção");
            const c = new TextInputBuilder()
                .setCustomId("lim_channelDelete")
                .setLabel("Exclusão de canais (limite)")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(String(Number.isFinite(Number(cfg.channelDelete)) ? Number(cfg.channelDelete) : 3));
            const b = new TextInputBuilder()
                .setCustomId("lim_banKick")
                .setLabel("Ban/Kick (limite)")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(String(Number.isFinite(Number(cfg.banKick)) ? Number(cfg.banKick) : 3));
            const r = new TextInputBuilder()
                .setCustomId("lim_roleRemovals")
                .setLabel("Cargos removidos (limite)")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(String(Number.isFinite(Number(cfg.roleRemovals)) ? Number(cfg.roleRemovals) : 10));
            modal.addComponents(
                new ActionRowBuilder().addComponents(c),
                new ActionRowBuilder().addComponents(b),
                new ActionRowBuilder().addComponents(r)
            );
            return interaction.showModal(modal);
        };
        if (interaction.isModalSubmit() && customId === "modal_protecao_limites") {
            const channelDelete = parseInt(interaction.fields.getTextInputValue("lim_channelDelete"), 10);
            const banKick = parseInt(interaction.fields.getTextInputValue("lim_banKick"), 10);
            const roleRemovals = parseInt(interaction.fields.getTextInputValue("lim_roleRemovals"), 10);
            if (![channelDelete, banKick, roleRemovals].every(n => Number.isFinite(n) && n >= 1 && n <= 999)) {
                return interaction.reply({ content: "`❌` Valores inválidos. Use números entre 1 e 999.", flags: 64 });
            }
            general.set("protecao.limites", { channelDelete, banKick, roleRemovals });
            await atualizarProtecaoPainel(client, interaction.guild.id);
            return interaction.reply({ content: "`<:certob:1492079602338762853> Limites atualizados.`", flags: 64 });
        };
        if (customId === "protecao_cfg_janela") {
            const msCfg = Number(general.get("protecao.janela_ms"));
            const ms = Number.isFinite(msCfg) && msCfg > 0 ? msCfg : 10 * 60 * 1000;
            const modal = new ModalBuilder().setCustomId("modal_protecao_janela").setTitle("Janela da Proteção");
            const m = new TextInputBuilder()
                .setCustomId("janela_min")
                .setLabel("Janela (minutos)")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setValue(String(Math.max(1, Math.round(ms / 60000))));
            modal.addComponents(new ActionRowBuilder().addComponents(m));
            return interaction.showModal(modal);
        };
        if (interaction.isModalSubmit() && customId === "modal_protecao_janela") {
            const minutos = parseInt(interaction.fields.getTextInputValue("janela_min"), 10);
            if (!Number.isFinite(minutos) || minutos < 1 || minutos > 1440) {
                return interaction.reply({ content: "`❌` Janela inválida. Use minutos entre 1 e 1440.", flags: 64 });
            }
            general.set("protecao.janela_ms", minutos * 60 * 1000);
            await atualizarProtecaoPainel(client, interaction.guild.id);
            return interaction.reply({ content: "`<:certob:1492079602338762853> Janela atualizada.`", flags: 64 });
        };
        if (customId === "protecao_cfg_punicao") {
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("protecao_punicao_roles").setLabel("Remover cargos").setEmoji("🧹").setStyle(1),
                new ButtonBuilder().setCustomId("protecao_punicao_kick").setLabel("Expulsar").setEmoji("👢").setStyle(1),
                new ButtonBuilder().setCustomId("protecao_punicao_ban").setLabel("Banir").setEmoji("🔨").setStyle(4),
                new ButtonBuilder().setCustomId("protecao_punicao_none").setLabel("Nenhuma").setEmoji("➖").setStyle(2)
            );
            return interaction.reply({ content: "Selecione a punição da Proteção:", components: [row], flags: 64 });
        };
        if (customId === "protecao_punicao_roles") {
            general.set("protecao.punicao", "roles");
            await atualizarProtecaoPainel(client, interaction.guild.id);
            return interaction.update({ content: "`<:certob:1492079602338762853> Punição: remover cargos.`", components: [] });
        };
        if (customId === "protecao_punicao_kick") {
            general.set("protecao.punicao", "kick");
            await atualizarProtecaoPainel(client, interaction.guild.id);
            return interaction.update({ content: "`<:certob:1492079602338762853> Punição: expulsar.`", components: [] });
        };
        if (customId === "protecao_punicao_ban") {
            general.set("protecao.punicao", "ban");
            await atualizarProtecaoPainel(client, interaction.guild.id);
            return interaction.update({ content: "`<:certob:1492079602338762853> Punição: banir.`", components: [] });
        };
        if (customId === "protecao_punicao_none") {
            general.set("protecao.punicao", "none");
            await atualizarProtecaoPainel(client, interaction.guild.id);
            return interaction.update({ content: "`<:certob:1492079602338762853> Punição: nenhuma.`", components: [] });
        };

        if (customId === "role_guard_toggle") {
            const status = general.get("role_guard.status") || false;
            general.set("role_guard.status", !status);
            protecao(interaction, client);
        };
        if (customId === "role_guard_toggle_log_set_all") {
            const status = general.get("role_guard.log_set_all") || false;
            general.set("role_guard.log_set_all", !status);
            protecao(interaction, client);
        };
        if (customId === "role_guard_addcargo") {
            const select = new RoleSelectMenuBuilder()
                .setCustomId("role_guard_addcargo_select_cargo")
                .setPlaceholder("Selecione o cargo")
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            await interaction.reply({ content: "Selecione o cargo que vai poder setar:", components: [row], flags: 64 });
        };
        if (customId === "role_guard_addcargo_select_cargo") {
            const cargoId = interaction.values?.[0];
            if (!cargoId) return interaction.update({ content: "`❌` Cargo inválido.", components: [] });
            general.set(`role_guard.pending.${interaction.user.id}`, { cargoId });
            const select = new RoleSelectMenuBuilder()
                .setCustomId("role_guard_addcargo_select_permitidos")
                .setPlaceholder("Selecione cargos permitidos")
                .setMinValues(1)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(select);
            await interaction.update({ content: `Cargo selecionado: <@&${cargoId}>\nAgora selecione os cargos que ele pode dar:`, components: [row] });
        };
        if (customId === "role_guard_addcargo_select_permitidos") {
            const pend = general.get(`role_guard.pending.${interaction.user.id}`) || {};
            const cargoId = pend.cargoId;
            if (!cargoId) return interaction.update({ content: "`❌` Fluxo expirou. Clique em Add Cargo novamente.", components: [] });
            const allowedRaw = interaction.values || [];
            const allowed = Array.from(new Set(allowedRaw.filter(id => id && id !== cargoId)));
            if (!allowed.length) {
                general.delete(`role_guard.pending.${interaction.user.id}`);
                return interaction.update({ content: "`❌` Selecione pelo menos 1 cargo permitido (diferente do cargo configurado).", components: [] });
            }
            const rules = general.get("role_guard.rules") || {};
            rules[cargoId] = { allowed: allowed };
            general.set("role_guard.rules", rules);
            general.delete(`role_guard.pending.${interaction.user.id}`);
            await atualizarProtecaoPainel(client, interaction.guild.id);
            await interaction.update({ content: "`<:certob:1492079602338762853> Configurado com sucesso.`", components: [] });
        };
        if (customId === "role_guard_editcargo") {
            const select = new RoleSelectMenuBuilder()
                .setCustomId("role_guard_editcargo_select")
                .setPlaceholder("Selecione o cargo para editar")
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            await interaction.reply({ content: "Selecione o cargo que vai poder setar (editar regra):", components: [row], flags: 64 });
        };
        if (customId === "role_guard_editcargo_select") {
            const cargoId = interaction.values?.[0];
            const rules = general.get("role_guard.rules") || {};
            if (!cargoId || !rules || typeof rules !== "object" || !rules[cargoId]) {
                return interaction.update({ content: "`❌` Esse cargo não está configurado. Use Add Cargo.", components: [] });
            }
            general.set(`role_guard.pending_edit.${interaction.user.id}`, { cargoId });
            const allowedAtual = Array.isArray(rules?.[cargoId]?.allowed) ? rules[cargoId].allowed : (rules?.[cargoId]?.allowed ? [rules[cargoId].allowed] : []);
            const allowedTxt = allowedAtual.length ? allowedAtual.map(id => `<@&${id}>`).join(" ⬢ ") : "`Nenhum`";
            const select = new RoleSelectMenuBuilder()
                .setCustomId("role_guard_editcargo_select_permitidos")
                .setPlaceholder("Selecione novos cargos permitidos")
                .setMinValues(1)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(select);
            await interaction.update({ content: `Editando: <@&${cargoId}>\nPermitidos atuais: ${allowedTxt}\nSelecione os novos cargos permitidos:`, components: [row] });
        };
        if (customId === "role_guard_editcargo_select_permitidos") {
            const pend = general.get(`role_guard.pending_edit.${interaction.user.id}`) || {};
            const cargoId = pend.cargoId;
            if (!cargoId) return interaction.update({ content: "`❌` Fluxo expirou. Clique em Editar Cargo novamente.", components: [] });
            const allowedRaw = interaction.values || [];
            const allowed = Array.from(new Set(allowedRaw.filter(id => id && id !== cargoId)));
            if (!allowed.length) {
                general.delete(`role_guard.pending_edit.${interaction.user.id}`);
                return interaction.update({ content: "`❌` Selecione pelo menos 1 cargo permitido.", components: [] });
            }
            const rules = general.get("role_guard.rules") || {};
            rules[cargoId] = { allowed: allowed };
            general.set("role_guard.rules", rules);
            general.delete(`role_guard.pending_edit.${interaction.user.id}`);
            await atualizarProtecaoPainel(client, interaction.guild.id);
            await interaction.update({ content: "`<:certob:1492079602338762853> Regra editada com sucesso.`", components: [] });
        };
        if (customId === "role_guard_removercargo") {
            const regras = general.get("role_guard.rules") || {};
            const ids = regras && typeof regras === "object" ? Object.keys(regras) : [];
            if (!ids.length) return interaction.reply({ content: "`❌` Não há cargos configurados.", flags: 64 });
            const select = new RoleSelectMenuBuilder()
                .setCustomId("role_guard_removercargo_select")
                .setPlaceholder("Selecione o cargo para remover")
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(select);
            await interaction.reply({ content: "Selecione o cargo que deseja remover da regra:", components: [row], flags: 64 });
        };
        if (customId === "role_guard_removercargo_select") {
            const cargoId = interaction.values?.[0];
            const rules = general.get("role_guard.rules") || {};
            if (rules && typeof rules === "object") {
                delete rules[cargoId];
                general.set("role_guard.rules", rules);
            }
            await atualizarProtecaoPainel(client, interaction.guild.id);
            await interaction.update({ content: "`<:certob:1492079602338762853> Cargo removido da regra.`", components: [] });
        };
        if (customId === "role_guard_set_bypass") {
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("role_guard_bypass_roles").setLabel("Bypass Cargos").setEmoji("🛡️").setStyle(1),
                new ButtonBuilder().setCustomId("role_guard_bypass_users").setLabel("Bypass Usuários").setEmoji("<:addMembro:1514439029041397860>").setStyle(1)
            );
            await interaction.reply({ content: "O que deseja configurar no bypass?", components: [row], flags: 64 });
        };
        if (customId === "role_guard_bypass_roles") {
            const select = new RoleSelectMenuBuilder()
                .setCustomId("role_guard_select_bypass_roles")
                .setPlaceholder("Selecione cargos com bypass (opcional)")
                .setMinValues(0)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(select);
            await interaction.update({ content: "Selecione os cargos com bypass:", components: [row] });
        };
        if (customId === "role_guard_select_bypass_roles") {
            general.set("role_guard.bypass_roles", interaction.values || []);
            await atualizarProtecaoPainel(client, interaction.guild.id);
            await interaction.update({ content: "`<:certob:1492079602338762853> Bypass (cargos) atualizado.`", components: [] });
        };
        if (customId === "role_guard_bypass_users") {
            const select = new UserSelectMenuBuilder()
                .setCustomId("role_guard_select_bypass_users")
                .setPlaceholder("Selecione usuários com bypass (opcional)")
                .setMinValues(0)
                .setMaxValues(25);
            const row = new ActionRowBuilder().addComponents(select);
            await interaction.update({ content: "Selecione os usuários com bypass:", components: [row] });
        };
        if (customId === "role_guard_select_bypass_users") {
            general.set("role_guard.bypass_users", interaction.values || []);
            await atualizarProtecaoPainel(client, interaction.guild.id);
            await interaction.update({ content: "`<:certob:1492079602338762853> Bypass (usuários) atualizado.`", components: [] });
        };

        if (customId === "personalizarbot") {
            personalizar(interaction, client);
        };

        if (customId === "configaparencia") {
            aparencia(interaction, client);
        };
        if (customId === "aparencia_elite") {
            aparenciaElite(interaction, client);
        };

        if (customId === "funcoesticket") {
            configfuncoes(interaction, client);
        };

        if (customId === "configticket") {
            painelticket(interaction, client);
        };

        if (customId === "ticketcfg_menu") {
            ticketConfigMenu(interaction, client);
        };

        if (customId === "ticketconfigElite") {
            const { painelticketElite } = require("../../Functions/restante");
            painelticketElite(interaction, client);
        };

        if (customId === "elite_config_menu") {
            eliteConfigMenu(interaction, client);
        };

        

        

        if (customId === "resetarconfigs") {
            
            if (await general.get("ticket")) {
                general.delete("ticket");
            } else { };

            if (await general.get("auto")) {
                general.delete("auto");
            } else { };

            if (await general.get("semi")) {
                general.delete("semi");
            } else { };


            await interaction.update({ components: [], embeds: [], content: "\`<:certob:1492079602338762853> Configurações resetadas com êxito.\`" })
        }

        
        if (customId === "cancelarresetconfigs") {

            await interaction.update({ content: `\`❌ Resetação cancelada com êxito.\``, embeds: [], components: [] })
        }
    }
};
