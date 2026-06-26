const { ApplicationCommandType, ActionRowBuilder, ButtonBuilder } = require("discord.js");
const { owner } = require("../../config.json");

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

module.exports = {
    name: "estatisticas",
    description: "Visualizar estatísticas do bot",
    type: ApplicationCommandType.ChatInput,
    run: async (client, interaction) => {
        if (!isOwner(interaction.user.id)) {
            return interaction.reply({ content: '<a:X_:1138761844488671305> | Você não tem permissão para utilizar este comando', flags: 64 });
        }

        const envUrl = String(process.env.TRANSCRIPT_SITE_URL || "").trim();
        const cleanedUrl = envUrl
            ? envUrl
                .replace(/[`"'"]/g, "")
                .replace(/\s+/g, "")
                .replace(/\/(?:transcript|stats)\/?$/i, "")
            : "";
        const baseUrl = cleanedUrl
            ? (/^https?:\/\//i.test(cleanedUrl) ? cleanedUrl : `https://${cleanedUrl}`).replace(/\/+$/, "")
            : "";
        const url = baseUrl ? `${baseUrl}/stats` : null;
        if (!url) {
            return interaction.reply({ content: "`⚠️` Configure a variável `TRANSCRIPT_SITE_URL` para gerar o link do painel.", flags: 64 });
        }

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setLabel("Abrir Painel de Estatísticas")
                .setStyle(5)
                .setURL(url),
            new ButtonBuilder()
                .setCustomId("stats_reset_open")
                .setLabel("Zerar estatísticas")
                .setEmoji("🗑️")
                .setStyle(4)
        );
        return interaction.reply({ content: "`📊` Clique no botão abaixo para abrir o painel web.", components: [row.toJSON()], flags: 64 }).catch(() => null);
    }
};
