const { ModalBuilder, TextInputBuilder, ActionRowBuilder, TextInputStyle, StringSelectMenuBuilder } = require("discord.js");
const { general } = require("../../DataBaseJson");
const { owner } = require("../../config.json");
const { atualizarHierarquia } = require("../../Functions/hierarquia");

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

function extractUserId(input) {
    const s = String(input || "").trim();
    return s.match(/\d{17,20}/)?.[0] || null;
}

function extractUserIds(input) {
    const s = String(input || "").trim();
    const ids = s.match(/\d{17,20}/g) || [];
    return Array.from(new Set(ids));
}

function normalizeList(v) {
    const arr = Array.isArray(v) ? v : (v ? [v] : []);
    return arr.map(x => String(x).match(/\d{17,20}/)?.[0]).filter(Boolean);
}

module.exports = {
    name: "interactionCreate",
    run: async (interaction, client) => {
        const customId = interaction?.customId;
        if (!customId) return;

        if (customId.startsWith("bh_") && !isOwner(interaction.user.id)) {
            return interaction.reply({ content: "<a:X_:1138761844488671305> | Você não tem permissão para isso.", flags: 64 }).catch(() => null);
        }

        if (interaction.isButton() && (customId === "bh_remove" || customId === "bh_add")) {
            const action = customId === "bh_remove" ? "remove" : "add";
            const modal = new ModalBuilder()
                .setCustomId(`bh_modal_${action}`)
                .setTitle(action === "remove" ? "Remover da Hierarquia" : "Adicionar na Hierarquia");

            const input = new TextInputBuilder()
                .setCustomId("bh_user")
                .setLabel("IDs/@ separados por vírgula")
                .setStyle(TextInputStyle.Short)
                .setRequired(true);

            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && customId.startsWith("bh_modal_")) {
            const action = customId.endsWith("_remove") ? "remove" : "add";
            const raw = interaction.fields.getTextInputValue("bh_user");
            const targetIds = extractUserIds(raw);
            if (!targetIds.length) {
                return interaction.reply({ content: "`<a:X_:1138761844488671305>` ID inválido.", flags: 64 }).catch(() => null);
            }

            general.set(`hierarquia.black_temp.${interaction.user.id}`, { action, targetIds });

            const select = new StringSelectMenuBuilder()
                .setCustomId("bh_select_tipo")
                .setPlaceholder("Selecione a categoria da hierarquia")
                .addOptions(
                    { label: "Gerência", value: "gerencia" },
                    { label: "Elite", value: "elite" },
                    { label: "Call", value: "call" },
                    { label: "Recrutamento", value: "recrutamento" },
                    { label: "Feminina", value: "feminina" }
                )
                .setMinValues(1)
                .setMaxValues(1);

            const row = new ActionRowBuilder().addComponents(select);
            return interaction.reply({ content: "Em qual hierarquia?", components: [row], flags: 64 });
        }

        if (interaction.isStringSelectMenu() && customId === "bh_select_tipo") {
            const tipo = interaction.values?.[0];
            const tiposValidos = ["gerencia", "elite", "call", "recrutamento", "feminina"];
            if (!tiposValidos.includes(tipo)) {
                return interaction.update({ content: "`<a:X_:1138761844488671305>` Categoria inválida.", components: [] }).catch(() => null);
            }

            const temp = general.get(`hierarquia.black_temp.${interaction.user.id}`);
            const action = temp?.action;
            const targetIds = Array.isArray(temp?.targetIds) ? temp.targetIds : extractUserIds(temp?.targetIds);
            if (!action || !targetIds.length) {
                return interaction.update({ content: "`<a:X_:1138761844488671305>` Sessão expirada. Use /blackherarquia novamente.", components: [] }).catch(() => null);
            }

            const key = `hierarquia.blacklist.${tipo}`;
            const current = normalizeList(general.get(key));
            let next;

            if (action === "remove") {
                next = Array.from(new Set([...current, ...targetIds]));
                general.set(key, next);
                await atualizarHierarquia(client, tipo);
                general.delete(`hierarquia.black_temp.${interaction.user.id}`);
                return interaction.update({ content: `\`<:certob:1492079602338762853>\` ${targetIds.length} membro(s) removido(s) da hierarquia **${tipo}**.`, components: [] }).catch(() => null);
            }

            next = current.filter(id => !targetIds.includes(id));
            general.set(key, next);
            await atualizarHierarquia(client, tipo);
            general.delete(`hierarquia.black_temp.${interaction.user.id}`);
            return interaction.update({ content: `\`<:certob:1492079602338762853>\` ${targetIds.length} membro(s) voltou(aram) a aparecer na hierarquia **${tipo}** (conforme cargos).`, components: [] }).catch(() => null);
        }
    }
};
