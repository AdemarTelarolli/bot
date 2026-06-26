const { ApplicationCommandType } = require("discord.js");
const { owner } = require("../../config.json");
const { general } = require("../../DataBaseJson");
const { buildNotifyConfigPanelV2, respondInteractionV2 } = require("../../Functions/uiV2");

const allowedRoles = ["1471637378283077766", "1310731764666335271"];

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

module.exports = {
    name: "notificacao",
    description: "[ 🔒 Owner ] Enviar uma notificação personalizada para cargos específicos no PV.",
    type: ApplicationCommandType.ChatInput,
    allowRoles: allowedRoles,
    run: async (client, interaction) => {
        const member = interaction.member || interaction.guild?.members?.cache?.get?.(interaction.user.id);
        const hasRole = !!(member?.roles?.cache && allowedRoles.some(r => member.roles.cache.has(r)));
        if (!isOwner(interaction.user.id) && !hasRole) {
            return interaction.reply({ content: '<a:X_:1138761844488671305> | Você não tem permissão para utilizar este comando', flags: 64 });
        }

        const cor = general.get("bot.cor") || "#00FFFF";
        const bannerDefault = general.get("ticket.aparencia.banner") || null;
        const miniDefault = general.get("ticket.aparencia.miniatura") || null;

        // Configuração inicial padrão
        const config = {
            titulo: "The Angels On na PLF",
            descricao: "Clã top 1 , venha dominar com a gente e se divertir !!",
            banner: bannerDefault,
            miniatura: miniDefault,
            cta_label: "JOGUE AGORA",
            cta_url: "https://discord.com/channels/1310731764666335262/1478277215954141264",
            tipo: "embed" // ou "normal"
        };

        // Salvar temporariamente para este usuário no banco (ou passar via customId/interaction)
        // Usaremos general.json para facilitar o acesso em outros arquivos de evento
        general.set(`notificacao_temp.${interaction.user.id}`, config);

        if (!interaction.channel || !interaction.channel.isTextBased()) {
            return interaction.reply({ content: "\`<a:X_:1138761844488671305>\` Use este comando em um canal de texto.", flags: 64 });
        }

        const pages = buildNotifyConfigPanelV2({
            guildName: interaction.guild.name,
            cor,
            config
        });
        await respondInteractionV2(interaction, { components: pages[0], ephemeral: true, mode: "reply" });
        return;
    }
};
