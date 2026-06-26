const { ApplicationCommandType, ActionRowBuilder, StringSelectMenuBuilder } = require("discord.js");
const { general } = require("../../DataBaseJson");
const { owner } = require("../../config.json");

const ownerIds = String(owner || "")
  .split(/[,;\s]+/)
  .map(s => s.trim())
  .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

module.exports = {
  name: "testautomsg",
  description: "[ <:config:1492064799167877240> Staff ] Testar envio de mensagem automática",
  type: ApplicationCommandType.ChatInput,
  run: async (client, interaction) => {
    try {
      const idCargoStaff = general.get("ticket.definicoes.cargostaff");
      const hasStaffRole = Array.isArray(idCargoStaff)
        ? idCargoStaff.some(id => interaction.member.roles.cache.has(id))
        : interaction.member.roles.cache.has(idCargoStaff);
      if (!(isOwner(interaction.user.id) || hasStaffRole)) {
        return interaction.reply({ content: "`<a:X_:1138761844488671305> | Somente membros da equipe (staff).`", flags: 64 });
      }

      const lista = general.get("auto.mensagens") || [];
      if (!lista.length) return interaction.reply({ content: "`<a:X_:1138761844488671305> | Nenhuma mensagem automática cadastrada.`", flags: 64 });

      const options = lista.slice(0, 25).map((m, idx) => ({
        label: String(m.title || `Mensagem ${idx + 1}`).slice(0, 100),
        value: String(m.id),
        description: `Intervalo: ${Number(m.intervalMin) || 1} min`.slice(0, 100)
      }));
      const menu = new StringSelectMenuBuilder()
        .setCustomId(`testautomsg_select_${interaction.user.id}`)
        .setPlaceholder("Selecione a mensagem que deseja testar")
        .setMinValues(1)
        .setMaxValues(1)
        .addOptions(options);
      const row = new ActionRowBuilder().addComponents(menu);
      return interaction.reply({
        content: "Escolha qual mensagem automática você quer testar:",
        components: [row],
        flags: 64
      });
    } catch (error) {
      return interaction.reply({ content: "`<a:X_:1138761844488671305> | Ocorreu um erro ao testar a mensagem automática.`", flags: 64 });
    }
  }
};
