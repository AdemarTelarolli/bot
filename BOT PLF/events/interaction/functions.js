const {
    ApplicationCommandType,
    ModalBuilder,
    TextInputBuilder,
    ActionRowBuilder,
    TextInputStyle,
    ChannelSelectMenuBuilder,
    ChannelType,
    ButtonBuilder,
    Routes,
    RoleSelectMenuBuilder,
    PermissionsBitField,
    UserSelectMenuBuilder,
    StringSelectMenuBuilder
} = require("discord.js");

const { owner } = require("../../config.json");
const { general, tickets } = require("../../DataBaseJson");
const { v2Card } = require("../../Functions/uiV2");
const { resetAllStats } = require("../../Functions/stats");

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

module.exports = {
    name: "interactionCreate",
    run: async (interaction, client) => {
        const { customId } = interaction;
        if (!customId) return;

        if (interaction.isButton() && (customId === "stats_reset_open" || customId === "stats_reset_confirm" || customId === "stats_reset_cancel")) {
            if (!isOwner(interaction.user.id)) {
                return interaction.reply({ content: "<a:X_:1138761844488671305> | Você não tem permissão para utilizar isso", flags: 64 }).catch(() => null);
            }

            if (customId === "stats_reset_open") {
                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder().setCustomId("stats_reset_confirm").setLabel("Confirmar").setEmoji("✅").setStyle(4),
                    new ButtonBuilder().setCustomId("stats_reset_cancel").setLabel("Cancelar").setEmoji("❌").setStyle(2)
                );
                return interaction.reply({
                    content: "⚠️ Tem certeza que deseja zerar as estatísticas do site? Isso apaga os números atuais.",
                    components: [row.toJSON()],
                    flags: 64
                }).catch(() => null);
            }

            if (customId === "stats_reset_cancel") {
                return interaction.update({ content: "`❌` Ação cancelada.", components: [] }).catch(() => null);
            }

            try {
                resetAllStats();
                return interaction.update({ content: "`<:certob:1492079602338762853>` Estatísticas zeradas com sucesso.", components: [] }).catch(() => null);
            } catch {
                return interaction.update({ content: "`⚠️` Não foi possível zerar as estatísticas.", components: [] }).catch(() => null);
            }
        }

        if (interaction.isModalSubmit()) {
            if (interaction.customId === 'renomearTicketModal') {
                await interaction.deferReply({ flags: 64 }).catch(() => null);
                const channel = interaction.channel;
                const ticketname = interaction.fields.getTextInputValue('ticketNameInput');
                const seq = (await tickets.get(`${channel.id}.seq`)) || 1;
                const numeroStr = String(seq).padStart(3, '0');
                const slug = String(ticketname || '')
                    .toLowerCase()
                    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, '');
                const novo = `✏️・${slug}-${numeroStr}`;
                try {
                    await channel.setName(novo);
                    const raw = String(general.get("bot.cor") || "#00FFFF").trim();
                    const hex = raw.startsWith("#") ? raw.slice(1) : raw;
                    const accent = /^[0-9a-fA-F]{6}$/.test(hex) ? parseInt(hex, 16) : 0;
                    await client.rest.post(Routes.channelMessages(channel.id), {
                        body: {
                            flags: 32768,
                            content: null,
                            embeds: null,
                            poll: null,
                            stickers: null,
                            components: [
                                {
                                    type: 17,
                                    accent_color: accent,
                                    components: [
                                        { type: 10, content: "# :pencil2: ALTERAÇÃO DO NOME" },
                                        { type: 14, divider: true, spacing: 1 },
                                        { type: 10, content: `O STAFF ${interaction.member} MUDOU O NOME DO CANAL PARA \`${novo}\`` }
                                    ]
                                }
                            ]
                        }
                    }).catch(() => null);
                    await interaction.editReply({ content: "<:certob:1492079602338762853> Nome alterado.", components: [] }).catch(() => null);
                } catch {
                    await interaction.editReply({ content: "\`⚠️ Não foi possível alterar o nome do ticket.\`", components: [] }).catch(() => null);
                }
            }
        }



        if (interaction.isUserSelectMenu()) {
            if (interaction.customId === 'userSelectMenu2443434') {
                const channel = interaction.channel;
                const selectedUsers = interaction.values;

                try {
                    if (channel.isThread()) {
                        for (const userId of selectedUsers) {
                            const user = interaction.guild.members.cache.get(userId);
                            if (user) {
                                await channel.members.add(user);
                            }
                        }
                    } else {
                        for (const userId of selectedUsers) {
                            const user = interaction.guild.members.cache.get(userId);
                            if (user) {
                                await channel.permissionOverwrites.create(user, { ViewChannel: true });
                            }
                        }
                    }

                    interaction.update({ content: "`<:certob:1492079602338762853> Usuários adicionados ao ticket com sucesso.`", components: [] });
                } catch (error) {
                    interaction.update({ content: "`⚠️ Ocorreu um erro ao adicionar os usuários ao ticket.`", components: [] });
                }
            }
        }

        if (interaction.isModalSubmit() && interaction.customId === 'removerUsuarioModal') {
            const channel = interaction.channel;
            const userId = interaction.fields.getTextInputValue('userIdInput');

            try {
                const user = interaction.guild.members.cache.get(userId);

                if (user) {
                    if (channel.isThread()) {
                        await channel.members.remove(userId);
                    } else {
                        await channel.permissionOverwrites.delete(userId);
                    }

                    interaction.reply({ content: "`<:certob:1492079602338762853> Usuário removido do ticket com sucesso.`", components: [], flags: 64 });
                } else {
                    interaction.reply({ content: "`⚠️ Usuário não encontrado.`", components: [], flags: 64 });
                }
            } catch (error) {
                interaction.reply({ content: "`⚠️ Ocorreu um erro ao remover o usuário do ticket.`", flags: 64 });
            }
        }


        if (interaction.isChannelSelectMenu() && interaction.customId === 'selecionarcategoriacriarcall2024') {
            const categori24a = interaction.guild.channels.cache.get(interaction.values[0]);
            const donoTicket = tickets.get(`${interaction.channel.id}.dono`);
            const yyy24 = interaction.guild.members.cache.get(donoTicket);
            const isSetTicket = tickets.get(`${interaction.channel.id}.isset`) === true;
            const isEliteTicket = tickets.get(`${interaction.channel.id}.elite`) === true;
            const cargoStaff = isSetTicket
                ? general.get("setpainel.definicoes.cargostaff")
                : (isEliteTicket ? general.get("ticket_elite.definicoes.cargostaff") : general.get("ticket.definicoes.cargostaff"));

            if (!categori24a || categori24a.type !== 4) {
                return interaction.update({ content: '`<a:X_:1138761844488671305> Categoria não encontrada.`' });
            }

            const canal2024 = interaction.guild.channels.cache.find(channel =>
                channel.name === `📞・${yyy24.user.username}・${interaction.channel.id}`
            );

            if (canal2024) {
                return interaction.update({ content: '`<a:X_:1138761844488671305> Esse Ticket ja tem uma call criada.`', components: [] });
            }

            try {
                const permissionOverwrites = [
                    {
                        id: interaction.guild.id,
                        allow: [PermissionsBitField.Flags.Stream, PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.Speak],
                    },
                    {
                        id: donoTicket,
                        allow: [PermissionsBitField.Flags.Stream, PermissionsBitField.Flags.Speak, PermissionsBitField.Flags.Connect],
                    }
                ];

                const staffIds = Array.isArray(cargoStaff) ? cargoStaff : (cargoStaff ? [cargoStaff] : []);
                for (const rid of staffIds) {
                    if (interaction.guild.roles.cache.has(rid)) {
                        permissionOverwrites.push({
                            id: rid,
                            allow: [PermissionsBitField.Flags.Stream, PermissionsBitField.Flags.Speak, PermissionsBitField.Flags.Connect, PermissionsBitField.Flags.MoveMembers],
                        });
                    }
                }

                const voiceChannel = await interaction.guild.channels.create({
                    name: `📞・${yyy24.user.username}・${interaction.channel.id}`,
                    type: ChannelType.GuildVoice,
                    parent: categori24a,
                    userLimit: 99,
                    permissionOverwrites: permissionOverwrites,
                });

                tickets.set(`${interaction.channel.id}.callvoz`, voiceChannel.id);

                const mentionStaff = staffIds.filter(id => interaction.guild.roles.cache.has(id)).map(id => `<@&${id}>`).join(' ');
                const content = `||${yyy24}${mentionStaff ? ` - ${mentionStaff}` : ``}||`;

                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setURL(`https://discord.com/channels/${interaction.guild.id}/${voiceChannel.id}`)
                        .setLabel("Logar na Call")
                        .setEmoji("1302021790599479356")
                        .setStyle(5)
                );

                const card = v2Card({
                    title: `${interaction.user.username} - Gerenciamento Call Atendimento`,
                    description: `-# \`📞\` Gerenciamento da **call atendimento**.\n\n-# **Call Name:** \`${voiceChannel.name}\``,
                    accentColor: "#00FF00",
                    thumbnailUrl: interaction.user.displayAvatarURL({ dynamic: true }),
                    fields: [
                        { name: "Membro", value: `${yyy24 || "\`Não encontrado.\`"}` },
                        { name: "Staffs", value: `${mentionStaff || `\`Não encontrado.\``}` }
                    ]
                });
                const components = [...card, row.toJSON()];
                await client.rest.post(Routes.channelMessages(interaction.channel.id), {
                    body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components }
                });
                return interaction.update({ content: '`<:certob:1492079602338762853> Canal de voz criado com êxito.`', components: [] });
            } catch (error) {
                return interaction.update({ content: '`<a:X_:1138761844488671305> Não foi possivel criar a call.`', components: [] });
            };
        }



        if (interaction.isButton() && interaction.customId.includes('_apagar')) {
            const callId = interaction.customId.split('_')[0];
            const channel = interaction.guild.channels.cache.get(callId);

            if (!channel) {
                return interaction.reply({ content: '`<a:X_:1138761844488671305> Canal De Voz não encontrado.`', flags: 64 });
            }

            try {
                await channel.delete();
                return interaction.update({ content: '`<:certob:1492079602338762853> Canal de voz deletado com sucesso.`', embeds: [], components: [] });
            } catch (error) {
                return interaction.reply({ content: '`<a:X_:1138761844488671305> Erro ao deletar a call.`', flags: 64 });
            }
        }

        if (interaction.isButton() && interaction.customId.includes('_resetarcall')) {
            const callId = interaction.customId.split('_')[0];
            const channel = interaction.guild.channels.cache.get(tickets.get(`${interaction.channel.id}.callvoz`));

            if (!channel) {
                return interaction.reply({ content: '`<a:X_:1138761844488671305> Canal de voz não encontrado.`', flags: 64 });
            }

            if (channel.type === ChannelType.GuildVoice) {
                try {
                    const membersToDisconnect = channel.members;

                    if (!membersToDisconnect || membersToDisconnect.size === 0) {
                        return interaction.reply({ content: '`<a:X_:1138761844488671305> Não há membros na call para remover.`', flags: 64 });
                    }

                    for (const [memberID, member] of membersToDisconnect) {
                        try {
                            await member.voice.disconnect();
                        } catch (error) {
                        }
                    }

                    return interaction.reply({ content: '`<:certob:1492079602338762853> Todos os membros foram removidos da call.`', flags: 64 });
                } catch (error) {
                    return interaction.reply({ content: '`<a:X_:1138761844488671305> Erro ao remover os membros da call.`', flags: 64 });
                }
            } else {
                return interaction.reply({ content: '`<a:X_:1138761844488671305> O canal selecionado não é um canal de voz.`', flags: 64 });
            }
        }



        if (interaction.isButton() && interaction.customId.includes('_addusuario')) {
            const callId = interaction.customId.split('_')[0];
            const channel = interaction.guild.channels.cache.get(callId);

            if (!channel) {
                return interaction.reply({ content: '`<a:X_:1138761844488671305> Canal não encontrado.`', flags: 64 });
            }

            const userSelectMenu = new ActionRowBuilder().addComponents(
                new UserSelectMenuBuilder()
                    .setCustomId(`${callId}_selectusers`)
                    .setPlaceholder('Selecione até 4 usuários')
                    .setMaxValues(4)
            );

            return interaction.reply({ content: '`<:addMembro:1514439029041397860> Selecione os usuários para adicionar.`', components: [userSelectMenu], flags: 64 });
        }

        if (interaction.isButton() && interaction.customId.includes('_remusuario')) {
            const callId = interaction.customId.split('_')[0];
            const modal = new ModalBuilder()
                .setCustomId(`${callId}_543245removerUsuarioModal2343254`)
                .setTitle('Remover Usuário')
                .addComponents(
                    new ActionRowBuilder().addComponents(
                        new TextInputBuilder()
                            .setCustomId('userIdInput')
                            .setLabel('ID do Usuário')
                            .setStyle(TextInputStyle.Short)
                            .setPlaceholder('Digite o ID do usuário')
                            .setRequired(true)
                    )
                );

            return interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId.includes('_543245removerUsuarioModal2343254')) {
            const userId = interaction.fields.getTextInputValue('userIdInput');
            const callId = interaction.customId.split('_')[0];
            const channel = interaction.guild.channels.cache.get(callId);

            if (!channel) {
                return interaction.reply({ content: '`<a:X_:1138761844488671305> Canal De Voz não encontrado.`', flags: 64 });
            }

            try {
                await channel.permissionOverwrites.delete(userId);
                return interaction.reply({ content: '`<:certob:1492079602338762853> Permissão de entrar na call removida com sucesso.`', flags: 64 });
            } catch (error) {
                return interaction.reply({ content: '`<a:X_:1138761844488671305> Erro ao remover o usuário da call.`', flags: 64 });
            }
        }

        if (interaction.isUserSelectMenu() && interaction.customId.includes('_selectusers')) {
            const callId = interaction.customId.split('_')[0];
            const channel = interaction.guild.channels.cache.get(callId);

            if (!channel) {
                return interaction.reply({ content: '`<a:X_:1138761844488671305> Canal não encontrado.`', flags: 64 });
            }

            const selectedUsers = interaction.values;

            try {
                for (const userId of selectedUsers) {
                    await channel.permissionOverwrites.create(userId, {
                        Connect: true,
                        Speak: true,
                    });
                }
                return interaction.reply({ content: '`<:certob:1492079602338762853> Permissão adicionada para os usuarios entrar na call.`', flags: 64 });
            } catch (error) {
                return interaction.reply({ content: '`<a:X_:1138761844488671305> Erro ao adicionar os usuários à call.`', flags: 64 });
            }
        }




    }
};
