const { ApplicationCommandType, ActionRowBuilder, ButtonBuilder } = require("discord.js");
const { general } = require("../../DataBaseJson");
const { owner } = require("../../config.json")
const { v2Card, respondInteractionV2 } = require("../../Functions/uiV2");

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));


module.exports = {
    name:"rdefaults", 
    description:"[ 🔒 Owner] Realizar um reset nas configurações do sistema.", 
    type: ApplicationCommandType.ChatInput,
    run: async(client, interaction) => { 

        if(!isOwner(interaction.user.id)) {
            return interaction.reply({ content: '\`<a:X_:1138761844488671305> Você não tem permissão para isso\`', flags: 64 })
        }

        const card = v2Card({
            title: `${interaction.guild.name} - Reset Configurations`,
            description: `Confirmação de Reset das Configurações\n\nAtenção: Esta ação irá redefinir completamente o banco de dados e todos os dados armazenados no sistema atual.\n\nClique em **Confirmar** para prosseguir ou **Cancelar** para interromper a ação.`,
            accentColor: general.get("bot.cor") || "#00FFFF",
            thumbnailUrl: null,
            defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
        });

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
            .setCustomId("resetarconfigs")
            .setLabel("Confirmar")
            .setEmoji("1303149098135982212")
            .setStyle(3),
            new ButtonBuilder()
            .setCustomId("cancelarresetconfigs")
            .setLabel("Cancelar")
            .setEmoji("1303149111742038128")
            .setStyle(4),
        )

        await respondInteractionV2(interaction, { components: [...card, row.toJSON()], ephemeral: true, mode: "reply" });

    }
};
