const { SlashCommandBuilder } = require('discord.js');
const { owner } = require('../../config.json'); // Obtém o ID do proprietário do bot

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

module.exports = {
    data: new SlashCommandBuilder()
        .setName('closeall')
        .setDescription('Exclui todos os Tickets'),
    async execute(interaction) {
        // Verifica se o usuário que executou o comando é o proprietário
        if (!isOwner(interaction.user.id)) {
            return interaction.reply({
                content: '🚫 | Você não tem permissão para usar este comando.',
                flags: 64
            });
        }

        // Envia mensagem inicial informando que os tickets estão sendo excluídos
        await interaction.reply({ content: '<:atthierarquia:1492065126508134451> | Excluindo todos os Tickets', flags: 64 });

        // Filtra todos os canais no servidor que começam com " 🎫・"
        const channelsToDelete = interaction.guild.channels.cache.filter(channel =>
            channel.name.startsWith("🎫・")
        );

        let deletedCount = 0;

        // Loop para deletar os canais encontrados
        for (const channel of channelsToDelete.values()) {
            try {
                // Se for um canal de texto, tentamos deletá-lo
                await channel.delete();
                deletedCount++;
            } catch (error) {
                console.error(`Não foi possível excluir o canal ${channel.name}:`, error);
            }
        }

        // Envia mensagem de sucesso após exclusão
        if (deletedCount > 0) {
            await interaction.editReply({ content: '🎉 | Todos os Tickets foram excluídos com sucesso' });
        } else {
            await interaction.editReply({ content: '⚠️ | Nenhum Ticket encontrado para excluir' });
        }
    },
};
