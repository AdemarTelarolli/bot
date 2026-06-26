const { ApplicationCommandType } = require("discord.js");
const { owner } = require("../../config.json");
const { general } = require("../../DataBaseJson");
const { respondInteractionV2 } = require("../../Functions/uiV2");
const { buildPanel, setState } = require("../../Functions/devolutiva");

const allowedRoles = ["1471637378283077766", "1310731764666335271"];

const ownerIds = String(owner || "")
  .split(/[,;\s]+/)
  .map(s => s.trim())
  .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

module.exports = {
  name: "devolutiva",
  description: "[ 👨‍💼 Staff ] Enviar devolutiva no PV do player usando modelos.",
  type: ApplicationCommandType.ChatInput,
  allowRoles: allowedRoles,
  run: async (client, interaction) => {
    const member = interaction.member || interaction.guild?.members?.cache?.get?.(interaction.user.id);
    const hasRole = !!(member?.roles?.cache && allowedRoles.some(r => member.roles.cache.has(r)));
    if (!isOwner(interaction.user.id) && !hasRole) {
      return interaction.reply({ content: '<a:X_:1138761844488671305> | Você não tem permissão para utilizar este comando', flags: 64 });
    }

    general.delete(`devolutiva_temp.${interaction.user.id}`);
    setState(interaction.user.id, { targetId: null, templateKey: null, title: null, message: null });

    const components = buildPanel({ guildName: interaction.guild.name, client, staffId: interaction.user.id });
    await respondInteractionV2(interaction, { components, ephemeral: true, mode: "reply" });
  }
};
