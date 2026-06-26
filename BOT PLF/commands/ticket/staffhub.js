const { ActionRowBuilder, StringSelectMenuBuilder, ApplicationCommandType } = require("discord.js");
const { owner } = require("../../config.json");
const { tickets, general } = require("../../DataBaseJson/index");

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

module.exports = {
    name: "staffhub",
    description: "[ 👨‍💼 Staff ] Abra o Painel De Atendimento Staff",
    type: ApplicationCommandType.ChatInput,
    run: async (client, interaction) => {
        const ticketInfo = tickets.get(`${interaction.channel.id}`);
        if (!ticketInfo) {
            return interaction.reply({ content: '`<a:X_:1138761844488671305> | Este comando pode ser utilizado somente dentro de um ticket.`', flags: 64 });
        }

        try {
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
        
                const options = [
                    {
                        label: 'Criar Call',
                        value: 'criar_call',
                        emoji: '1218966570458550343'
                    },
                    {
                        label: 'Gerenciar Call',
                        value: 'gerenciarcall',
                        emoji: '1246954849719816284'
                    }
                ];

                if (functions.poker) {
                    options.push({
                        label: 'Notificar Membro',
                        value: 'painelstaffpoker',
                        emoji: '1218964993601699970'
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
                        .setPlaceholder('Selecione uma opção')
                        .addOptions(options)
                );
        
                await interaction.reply({ embeds: [], components: [row], flags: 64 });
            } else {
                return interaction.reply({ content: '`<a:X_:1138761844488671305> | Você não tem permissão para utilizar este comando!`', flags: 64 });
            }
        } catch (error) {
            return interaction.reply({ content: '`<a:X_:1138761844488671305> | Ocorreu um erro ao Abrir o painel staff`', flags: 64 });
        }  // Este ponto e vírgula não é necessário após o fechamento do bloco `catch`, mas o erro original não era causado por isso.

    }  // Certifique-se de fechar a função `run` aqui.

}  // Certifique-se de fechar o módulo `exports` aqui.
