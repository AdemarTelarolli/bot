const { 
    ModalBuilder, 
    TextInputBuilder, 
    ActionRowBuilder, 
    TextInputStyle, 
    StringSelectMenuBuilder, 
    ButtonBuilder, 
    ChannelSelectMenuBuilder,
    RoleSelectMenuBuilder,
    ComponentType
} = require("discord.js");

const { general } = require("../../DataBaseJson");
const { owner } = require("../../config.json");
const { Routes } = require("discord.js");
const { buildNotifyConfigPanelV2, v2Card, respondInteractionV2, sendDMV2 } = require("../../Functions/uiV2");

const allowedRoles = ["1471637378283077766", "1310731764666335271"];

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

function canUseNotify(interaction) {
    if (!interaction?.user) return false;
    if (isOwner(interaction.user.id)) return true;
    const member = interaction.member || interaction.guild?.members?.cache?.get?.(interaction.user.id);
    if (!member?.roles?.cache) return false;
    return allowedRoles.some(r => member.roles.cache.has(r));
}

module.exports = {
    name: "interactionCreate",
    run: async (interaction, client) => {
        const { customId, user } = interaction;
        if (!customId) return;

        // Se o usuário não for o dono e estiver tentando usar comandos de notificação
        if (customId.startsWith("notify_") && !canUseNotify(interaction)) {
            return interaction.reply({ content: "❌ | Você não tem permissão para isso.", flags: 64 });
        }

        const config = general.get(`notificacao_temp.${user.id}`) || {
            titulo: "The Angels On na PLF",
            descricao: "Clã top 1 , venha dominar com a gente e se divertir !!",
            banner: general.get("ticket.aparencia.banner") || null,
            miniatura: general.get("ticket.aparencia.miniatura") || null,
            cta_label: "JOGUE AGORA",
            cta_url: "https://discord.gg/E2SRYkY5VA",
            tipo: "embed"
        };

        const updateNotifyV2Panel = async (mode = "update", feedbackText = null) => {
            const pages = buildNotifyConfigPanelV2({
                guildName: interaction.guild?.name || "Servidor",
                cor: general.get("bot.cor") || "#00FFFF",
                config
            });
            const comps = Array.isArray(pages?.[0]) ? JSON.parse(JSON.stringify(pages[0])) : [];
            const msg = String(feedbackText || "").trim();
            if (msg && comps.length) {
                const first = comps[0];
                if (first?.type === 17 && Array.isArray(first.components)) {
                    const idx = first.components.findIndex(c => c?.type === 10 && typeof c?.content === "string");
                    if (idx !== -1) {
                        const prev = String(first.components[idx].content || "");
                        first.components[idx].content = `${msg}\n\n${prev}`.slice(0, 3900);
                    }
                }
            }
            await respondInteractionV2(interaction, { components: comps.length ? comps : pages[0], ephemeral: true, mode });
        };

        if (customId === "notify_edit_title") {
            const modal = new ModalBuilder().setCustomId("notify_modal_title").setTitle("Editar Título");
            const input = new TextInputBuilder().setCustomId("title_input").setLabel("Título").setStyle(TextInputStyle.Short).setRequired(true).setValue(config.titulo);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }

        if (customId === "notify_modal_title") {
            config.titulo = interaction.fields.getTextInputValue("title_input");
            general.set(`notificacao_temp.${user.id}`, config);
            return await updateNotifyV2Panel("reply", "<:certob:1492079602338762853> Título atualizado.");
        }

        if (customId === "notify_edit_desc") {
            const modal = new ModalBuilder().setCustomId("notify_modal_desc").setTitle("Editar Descrição");
            const input = new TextInputBuilder().setCustomId("desc_input").setLabel("Descrição").setStyle(TextInputStyle.Paragraph).setRequired(true).setValue(config.descricao);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }

        if (customId === "notify_modal_desc") {
            config.descricao = interaction.fields.getTextInputValue("desc_input");
            general.set(`notificacao_temp.${user.id}`, config);
            return await updateNotifyV2Panel("reply", "<:certob:1492079602338762853> Descrição atualizada.");
        }

        if (customId === "notify_edit_banner") {
            const modal = new ModalBuilder().setCustomId("notify_modal_banner").setTitle("Editar Banner");
            const input = new TextInputBuilder().setCustomId("banner_input").setLabel("URL do Banner").setStyle(TextInputStyle.Short).setRequired(false).setPlaceholder("https://...").setValue(config.banner || "");
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }

        if (customId === "notify_modal_banner") {
            config.banner = interaction.fields.getTextInputValue("banner_input") || null;
            general.set(`notificacao_temp.${user.id}`, config);
            return await updateNotifyV2Panel("reply", "<:certob:1492079602338762853> Banner atualizado.");
        }

        if (customId === "notify_edit_mini") {
            const modal = new ModalBuilder().setCustomId("notify_modal_mini").setTitle("Editar Miniatura");
            const input = new TextInputBuilder().setCustomId("mini_input").setLabel("URL da Miniatura").setStyle(TextInputStyle.Short).setRequired(false).setPlaceholder("https://...").setValue(config.miniatura || "");
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }

        if (customId === "notify_modal_mini") {
            config.miniatura = interaction.fields.getTextInputValue("mini_input") || null;
            general.set(`notificacao_temp.${user.id}`, config);
            return await updateNotifyV2Panel("reply", "<:certob:1492079602338762853> Miniatura atualizada.");
        }

        if (customId === "notify_toggle_type") {
            config.tipo = config.tipo === "embed" ? "normal" : "embed";
            general.set(`notificacao_temp.${user.id}`, config);
            await interaction.deferUpdate().catch(() => null);
            await updateNotifyV2Panel();
            return;
        }

        if (customId === "notify_use_default") {
            config.banner = general.get("ticket.aparencia.banner") || null;
            config.miniatura = general.get("ticket.aparencia.miniatura") || null;
            config.titulo = "The Angels On na PLF";
            config.descricao = "Clã top 1 , venha dominar com a gente e se divertir !!";
            config.cta_label = "JOGUE AGORA";
            config.cta_url = "https://discord.com/channels/1310731764666335262/1478277215954141264";
            general.set(`notificacao_temp.${user.id}`, config);
            await interaction.deferUpdate().catch(() => null);
            await updateNotifyV2Panel();
            return;
        }

        if (customId === "notify_edit_cta_url") {
            const modal = new ModalBuilder().setCustomId("notify_modal_cta_url").setTitle("Editar Link do Botão");
            const input = new TextInputBuilder()
                .setCustomId("cta_url_input")
                .setLabel("URL do Botão (CTA)")
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setPlaceholder("https://discord.com/channels/...")
                .setValue(String(config.cta_url || "").slice(0, 4000));
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }

        if (customId === "notify_modal_cta_url") {
            config.cta_url = interaction.fields.getTextInputValue("cta_url_input") || null;
            general.set(`notificacao_temp.${user.id}`, config);
            return await updateNotifyV2Panel("reply", "<:certob:1492079602338762853> Link atualizado.");
        }

        if (customId === "notify_next_roles") {
            const select = new RoleSelectMenuBuilder()
                .setCustomId("notify_select_roles")
                .setPlaceholder("Selecione os cargos para enviar a notificação")
                .setMinValues(1)
                .setMaxValues(10);

            const row = new ActionRowBuilder().addComponents(select);
            const row2 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("notify_back_to_config").setLabel("Voltar").setEmoji("⬅️").setStyle(2)
            );

            return interaction.reply({ content: "Selecione os cargos alvo abaixo:", components: [row, row2], flags: 64 });
        }

        if (customId === "notify_back_to_config") {
            return interaction.update({ content: "\`<:certob:1492079602338762853>\`", embeds: [], components: [] });
        }

        if (customId === "notify_select_roles") {
            const roleIds = interaction.values;
            config.roles = roleIds;
            general.set(`notificacao_temp.${user.id}`, config);

            const rolesMentions = roleIds.map(id => `<@&${id}>`).join(", ");
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId("notify_confirm_send").setLabel("Confirmar e Enviar").setEmoji("<:certob:1492079602338762853>").setStyle(3),
                new ButtonBuilder().setCustomId("notify_next_roles").setLabel("Voltar para Cargos").setEmoji("⬅️").setStyle(2)
            );
            const card = v2Card({
                title: "Confirmar Envio",
                description: `Você está prestes a enviar uma notificação para todos os membros que possuem os seguintes cargos:\n\n${rolesMentions}\n\n**Atenção:** Esta ação pode demorar dependendo da quantidade de membros.`,
                accentColor: general.get("bot.cor") || "#00FFFF",
                thumbnailUrl: config.miniatura || null,
                defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
            });
            await respondInteractionV2(interaction, { components: [...card, row.toJSON()], mode: "update" });
        }

        if (customId === "notify_confirm_send") {
            const roleIds = config.roles || [];
            if (roleIds.length === 0) return interaction.reply({ content: "❌ | Nenhum cargo selecionado.", flags: 64 });

            try {
                const lockCard = v2Card({
                    title: "Confirmar Envio",
                    description: "Envio iniciado. Aguarde o processamento.",
                    accentColor: general.get("bot.cor") || "#00FFFF",
                    thumbnailUrl: config.miniatura || null,
                    bannerUrl: config.banner || null,
                    bannerPosition: "below",
                    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
                });
                await respondInteractionV2(interaction, { components: lockCard, mode: "update" });
            } catch {
                await interaction.deferUpdate().catch(() => null);
            }
            await interaction.followUp({ content: "<:hourglass:1423778275943256206> | Coletando membros e iniciando o envio... Por favor, aguarde.", flags: 64 }).catch(() => null);

            const members = new Set();
            try {
                // Garantir que os membros estejam cacheados/buscados
                await interaction.guild.members.fetch().catch(() => null);
                
                for (const roleId of roleIds) {
                    const role = interaction.guild.roles.cache.get(roleId);
                    if (role) {
                        role.members.forEach(m => members.add(m));
                    }
                }
            } catch (e) {
                console.error("Erro ao buscar membros:", e);
                await interaction.followUp({ content: "❌ | Ocorreu um erro ao buscar todos os membros. Vou continuar usando apenas os membros já em cache.", flags: 64 }).catch(() => null);
            }

            let success = 0;
            let failure = 0;
            const total = members.size;

            if (total === 0) {
                return interaction.followUp({ content: "❌ | Nenhum membro encontrado nos cargos selecionados.", flags: 64 });
            }

            const sendText = `**${config.titulo}**\n\n${config.descricao}`;
            const ctaUrl = String(config.cta_url || "https://discord.com/channels/1310731764666335262/1478277215954141264").trim();
            const ctaLabel = String(config.cta_label || "JOGUE AGORA").trim();
            const ctaRow = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setStyle(5)
                    .setLabel(ctaLabel || "JOGUE AGORA")
                    .setURL(/^https?:\/\//i.test(ctaUrl) ? ctaUrl : "https://discord.com/channels/1310731764666335262/1478277215954141264")
            );

            // Envio sequencial para evitar rate limits agressivos e problemas de memória
            const membersArray = Array.from(members);
            for (let i = 0; i < membersArray.length; i++) {
                const member = membersArray[i];
                if (member.user.bot) continue;
                
                try {
                    const card = v2Card({
                        title: config.titulo,
                        description: config.tipo === "embed"
                            ? String(config.descricao || "")
                            : sendText,
                        accentColor: general.get("bot.cor") || "#00FFFF",
                        thumbnailUrl: config.miniatura || null,
                        bannerUrl: config.banner || null,
                        bannerPosition: "below"
                    });
                    await sendDMV2(client, member.user, { components: [...card, ctaRow.toJSON()] }).catch(() => null);
                    success++;
                } catch (err) {
                    failure++;
                }

                // Atualizar o status a cada 10 membros para dar feedback ao usuário
                if (i > 0 && i % 10 === 0) {
                    await interaction.followUp({ content: `<:hourglass:1423778275943256206> | Enviando... (\`${i}/${total}\`) membros processados.`, flags: 64 }).catch(() => null);
                }
            }

            const reportText = [
                "<:certob:1492079602338762853> | Processo concluído! Relatório:",
                `📊 Total: \`${total}\``,
                `✅ Sucesso: \`${success}\``,
                `❌ Falha: \`${failure}\``
            ].join("\n");
            await interaction.followUp({ content: reportText, flags: 64 }).catch(() => null);
            
            // Limpar dados temporários
            general.delete(`notificacao_temp.${user.id}`);
        }
    }
};
