const { ApplicationCommandType, ActionRowBuilder, ButtonBuilder } = require("discord.js");
const { owner } = require("../../config.json");

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

module.exports = {
    name: "blackherarquia",
    description: "[ 🔒 Owner ] Remover/Adicionar membros da hierarquia (blacklist)",
    type: ApplicationCommandType.ChatInput,
    run: async (client, interaction) => {
        if (!isOwner(interaction.user.id)) {
            return interaction.reply({ content: "<a:X_:1138761844488671305> | Você não tem permissão para utilizar este comando", flags: 64 });
        }

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("bh_remove")
                .setLabel("Remover da Hierarquia")
                .setEmoji("🚫")
                .setStyle(4),
            new ButtonBuilder()
                .setCustomId("bh_add")
                .setLabel("Adicionar na Hierarquia")
                .setEmoji("➕")
                .setStyle(3)
        );

        return interaction.reply({
            content: "Gerencie quem aparece na hierarquia. Use **Remover** para bloquear e **Adicionar** para reativar.",
            components: [row],
            flags: 64
        });
    }
};
