const { ActionRowBuilder, ButtonBuilder, StringSelectMenuBuilder } = require("discord.js");
const { general } = require("../DataBaseJson");
const { v2Card } = require("./uiV2");

function getTemplates() {
  return {
    sugestao_aceita: {
      label: "Sugestão aceita",
      title: "💡 Sugestão aceita!",
      message: [
        "Sua sugestão foi **aceita** pela equipe!",
        "",
        "Obrigado por contribuir com o servidor. Em breve vamos aplicar essa melhoria.",
        "",
        "-# THE ANGELS"
      ].join("\n")
    },
    sugestao_negada: {
      label: "Sugestão negada",
      title: "💡 Sugestão negada",
      message: [
        "Sua sugestão foi analisada, porém **não será aplicada no momento**.",
        "",
        "Mesmo assim, agradecemos muito pelo feedback. Continue enviando ideias!",
        "",
        "-# THE ANGELS"
      ].join("\n")
    },
    ticket_aceito: {
      label: "Ticket aceito",
      title: "🎫 Ticket aceito!",
      message: [
        "Seu ticket foi **aceito** e está sendo atendido pela equipe.",
        "",
        "Se precisar adicionar alguma informação, responda por aqui.",
        "",
        "-# THE ANGELS"
      ].join("\n")
    },
    ticket_negado: {
      label: "Ticket negado",
      title: "🎫 Ticket negado",
      message: [
        "Seu ticket foi analisado e **não foi aprovado**.",
        "",
        "Se achar que houve algum engano, você pode abrir um novo ticket com mais detalhes.",
        "",
        "-# THE ANGELS"
      ].join("\n")
    },
    aguardando_analise: {
      label: "Aguardando análise",
      title: "⏳ Aguardando análise",
      message: [
        "Recebemos sua solicitação e ela está **em análise** pela equipe.",
        "",
        "Assim que tivermos um retorno, entraremos em contato.",
        "",
        "-# THE ANGELS"
      ].join("\n")
    }
  };
}

function safePreview(text, max = 260) {
  const s = String(text || "").trim();
  if (!s) return "`Não definido`";
  return s.length > max ? `${s.slice(0, max - 3)}...` : s;
}

function resolveState(staffId) {
  const base = general.get(`devolutiva_temp.${staffId}`) || {};
  return {
    targetId: base.targetId || null,
    templateKey: base.templateKey || null,
    title: base.title || null,
    message: base.message || null,
    motive: base.motive || null
  };
}

function setState(staffId, patch) {
  const prev = resolveState(staffId);
  const next = { ...prev, ...(patch || {}) };
  general.set(`devolutiva_temp.${staffId}`, next);
  return next;
}

function clearState(staffId) {
  general.delete(`devolutiva_temp.${staffId}`);
}

function applyTemplate(staffId, templateKey) {
  const templates = getTemplates();
  const tpl = templates?.[templateKey] || null;
  if (!tpl) return resolveState(staffId);
  return setState(staffId, { templateKey, title: tpl.title, message: tpl.message });
}

function buildPanel({ guildName, client, staffId }) {
  const cor = general.get("bot.cor") || "#00FFFF";
  const bannerUrl = general.get("ticket.aparencia.banner") || null;
  const miniaturaUrl = general.get("ticket.aparencia.miniatura") || null;
  const state = resolveState(staffId);
  const templates = getTemplates();
  const templateLabel = state.templateKey && templates[state.templateKey]?.label ? templates[state.templateKey].label : "Não definido";
  const canSend = !!(state.targetId && state.title && state.message);

  const card = v2Card({
    title: `${guildName} - Devolutiva`,
    description: "-# Envie uma mensagem no PV do player usando modelos prontos.",
    accentColor: cor,
    thumbnailUrl: miniaturaUrl || null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    bannerUrl: bannerUrl || null,
    bannerPosition: "below",
    fields: [
      { name: "Player", value: state.targetId ? `<@${state.targetId}> (\`${state.targetId}\`)` : "`Não definido`" },
      { name: "Modelo", value: `\`${templateLabel}\`` },
      { name: "Título", value: safePreview(state.title, 80) },
      { name: "Mensagem (prévia)", value: safePreview(state.message, 350) },
      { name: "Motivo (opcional)", value: safePreview(state.motive, 180) }
    ],
    titleDivider: true
  });

  const rowTop = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("devolutiva_set_user_id").setLabel("ID do Player").setEmoji("🆔").setStyle(1),
    new ButtonBuilder().setCustomId("devolutiva_motivo").setLabel("Motivo").setEmoji("📝").setStyle(1),
    new ButtonBuilder().setCustomId("devolutiva_edit").setLabel("Editar").setEmoji("<:edit:1470268420305190924>").setStyle(1),
    new ButtonBuilder().setCustomId("devolutiva_send").setLabel("Enviar").setEmoji("📨").setStyle(3).setDisabled(!canSend),
    new ButtonBuilder().setCustomId("devolutiva_cancel").setLabel("Cancelar").setEmoji("✖️").setStyle(2)
  );

  const select = new StringSelectMenuBuilder()
    .setCustomId("devolutiva_template_select")
    .setPlaceholder("Escolha um modelo")
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(
      { label: "Sugestão aceita", value: "sugestao_aceita" },
      { label: "Sugestão negada", value: "sugestao_negada" },
      { label: "Ticket aceito", value: "ticket_aceito" },
      { label: "Ticket negado", value: "ticket_negado" },
      { label: "Aguardando análise", value: "aguardando_analise" }
    );
  const rowSelect = new ActionRowBuilder().addComponents(select);

  return [...card, rowSelect.toJSON(), rowTop.toJSON()];
}

module.exports = {
  getTemplates,
  resolveState,
  setState,
  clearState,
  applyTemplate,
  buildPanel
};
