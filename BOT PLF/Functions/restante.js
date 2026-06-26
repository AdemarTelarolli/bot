const { ApplicationCommandType, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder } = require("discord.js");
const { general } = require("../DataBaseJson");
const { v2Card, respondInteractionV2 } = require("./uiV2");

async function configbotao(interaction, client) {
  const config = general.get("ticket.botao") || [];
  const row24 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("Button Preview")
      .setCustomId("configbotaoteste2024random")
      .setEmoji(config.emoji || "1240863968042418247")
      .setStyle(config.style || 2)
      .setDisabled(true)
  );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("configemojibotao")
      .setLabel("Emoji Button")
      .setEmoji("1246955047280185385")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("configcorbotao")
      .setLabel("Style Button")
      .setEmoji("1294425656796381219")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("configaparencia")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );

  interaction.update({
    content: `O que deseja personalizar no botão de atendimento?`,
    components: [row24, row]
  });
}

async function configinteligenciaartifial(interaction, client) {
  const status = await general.get("ticket.statusgermine") || false;
  const prompt = await general.get("ticket.germine.prompt") || "🔴 Não configurado.";

  const card = v2Card({
    title: `${interaction.guild.name} - Assistente Virtual ( IA )`,
    description: `-# Olá ${interaction.user}, Bem-vindo ao Painel de Gerenciamento da sua Assistente Virtual ( IA )\n\nObservação: Caso um usuário faça uma pergunta, como por exemplo, sobre "Nitro" ou algo do tipo, é necessário que uma resposta associada a esse tema tenha sido previamente configurada. A Assistente Virtual ( IA ) responderá automaticamente com a mensagem associada ao prompt configurado.`,
    accentColor: general.get("bot.cor") || "#00FFFF",
    thumbnailUrl: null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    fields: [
      { name: "AI System", value: `${status ? '🟢 | Online' : '🔴 | Offline'}` },
      { name: "Prompt Atual", value: `\`${prompt}\`` }
    ]
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("statusgermine")
      .setLabel(status ? 'Online' : 'Offline')
      .setEmoji(status ? "1236021048470933575" : "1236021106662707251")
      .setStyle(status ? 3 : 4),
    new ButtonBuilder()
      .setCustomId("configurarprompt")
      .setLabel("Configurar Prompt")
      .setEmoji("1302020615192187031")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("voltar00")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row.toJSON()], mode: "update" });
}

async function configfuncoes(interaction, client) {
  const statusRenomear = general.get("ticket.functions.renomear") || false;
  const statusRemoverUsuario = general.get("ticket.functions.remover_usuario") || false;
  const statusAdicionarUsuario = general.get("ticket.functions.adicionar_usuario") || false;
  const statusPoker = general.get("ticket.functions.poker") || false;
  const statusMoverTicket = general.get("ticket.functions.mover_ticket") || false;
  const statusCriarCall = general.get("ticket.functions.criar_call") || false;
  const statusObsInterna = general.get("ticket.functions.obs_interna") || false;
  const statusAssumir = general.get("ticket.functions.assumir") || false;
  const statusSaudar = general.get("ticket.functions.saudar") || false;
  const statusFinalizar = general.get("ticket.functions.finalizar") || false;
  const statusConsideracoes = general.get("ticket.functions.consideracoes") || false;

  const card = v2Card({
    title: `${interaction.guild.name} - Funções Ticket`,
    description: `-# Olá ${interaction.user}, Bem-vindo ao Painel de Gerenciamento das Funções do seu Ticket. Utilize os botões abaixo para configurar.`,
    accentColor: general.get("bot.cor") || "#00FFFF",
    thumbnailUrl: null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
  });

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId('configuracoesFuncoes')
    .setPlaceholder('Habilitar/Desabilitar Funções')
    .addOptions(
      {
        label: 'Notificar User',
        description: `${statusPoker ? '🟢 Habilitado' : '🔴 Desabilitado'}`,
        emoji: "1302020863339663370",
        value: 'opt_poker',
      },
      {
        label: 'Renomear',
        description: `${statusRenomear ? '🟢 Habilitado' : '🔴 Desabilitado'}`,
        emoji: "1284680830043557888",
        value: 'opt_renomear',
      },
      {
        label: 'Adicionar Usuário',
        description: `${statusAdicionarUsuario ? '🟢 Habilitado' : '🔴 Desabilitado'}`,
        emoji: "1284680870497620009",
        value: 'opt_adicionar_usuario',
      },
      {
        label: 'Remover Usuário',
        description: `${statusRemoverUsuario ? '🟢 Habilitado' : '🔴 Desabilitado'}`,
        emoji: "1277488588442828830",
        value: 'opt_remover_usuario',
      },
      {
        label: 'Mover Ticket',
        description: `${statusMoverTicket ? '🟢 Habilitado' : '🔴 Desabilitado'}`,
        emoji: "1302020493779402872",
        value: 'opt_mover_ticket',
      },
      {
        label: 'Criar Call',
        description: `${statusCriarCall ? '🟢 Habilitado' : '🔴 Desabilitado'}`,
        emoji: "1302021790599479356",
        value: 'opt_criar_call',
      },
      {
        label: 'Obs. Interna',
        description: `${statusObsInterna ? '🟢 Habilitado' : '🔴 Desabilitado'}`,
        emoji: "<:renomearTicket:1391510356597149716>",
        value: 'opt_obs_interna',
      },
      {
        label: 'Assumir Atendimento',
        description: `${statusAssumir ? '🟢 Habilitado' : '🔴 Desabilitado'}`,
        emoji: "1302020615192187031",
        value: 'opt_assumir',
      },
      {
        label: 'Saudar Atendimento',
        description: `${statusSaudar ? '🟢 Habilitado' : '🔴 Desabilitado'}`,
        emoji: "👋",
        value: 'opt_saudar',
      },
      {
        label: 'Finalizar Ticket',
        description: `${statusFinalizar ? '🟢 Habilitado' : '🔴 Desabilitado'}`,
        emoji: "<:certob:1492079602338762853>",
        value: 'opt_finalizar',
      },
      {
        label: 'Considerações Finais',
        description: `${statusConsideracoes ? '🟢 Habilitado' : '🔴 Desabilitado'}`,
        emoji: "📋",
        value: 'opt_consideracoes',
      }
    );

  const row4 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticketconfig2024")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );

  const row = new ActionRowBuilder().addComponents(selectMenu);

  await respondInteractionV2(interaction, { components: [...card, row.toJSON(), row4.toJSON()], mode: "update" });
}

async function painelticket(interaction, client) {
  const funcoesConfiguradas = await general.get("ticket.funcoes") || [];

  const tipomsg = general.get("ticket.tipoenviarmsgtckt") || false;
  const statusabertura = general.get("ticket.statusabertura") || false;

  const card = v2Card({
    title: `${interaction.guild.name} - Gerenciamento Sistema Ticket`,
    description: `-# Olá ${interaction.user}, Utilize os botoes abaixo para configurar o sistema do seu Ticket`,
    accentColor: general.get("bot.cor") || "#00FFFF",
    thumbnailUrl: null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    fields: [
      { name: "Categorias", value: `\`x${funcoesConfiguradas.length}\`` },
      { name: "Abertura", value: `\`${tipomsg ? "Select Menu" : "Botões"}\`` },
      { name: "Ticket Mode", value: `\`${statusabertura ? "Tópico" : "Categoria"}\`` }
    ]
  });

  const rowOrder1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("add_funcao")
      .setLabel("Adicionar Categoria")
      .setStyle(3)
      .setEmoji("1246953350067388487"),
    new ButtonBuilder()
      .setCustomId("editar_funcao")
      .setLabel("Editar Categoria")
      .setStyle(2)
      .setEmoji("1246953149009367173")
      .setDisabled(funcoesConfiguradas.length === 0),
    new ButtonBuilder()
      .setCustomId("remover_funcao")
      .setLabel("Deletar Categoria")
      .setStyle(4)
      .setEmoji("1246953338541441036")
      .setDisabled(funcoesConfiguradas.length === 0),
    new ButtonBuilder()
      .setCustomId("ver_funcoes")
      .setLabel("Ver Categoria")
      .setStyle(1)
      .setDisabled(funcoesConfiguradas.length === 0)
      .setEmoji("1246954883182100490")
  );
 
  const rowOrder2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("trocarselect")
      .setLabel(tipomsg ? "Usar Botão" : "Usar Select")
      .setEmoji("1246953228655132772")
      .setStyle(3),
    new ButtonBuilder()
      .setCustomId("trocaraberturaticket2024")
      .setLabel(statusabertura ? "Modo Tópicos" : "Modo Categoria")
      .setEmoji("1302019349296713769")
      .setStyle(3),
  );
 
  const rowBack = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticketconfig2024")
      .setStyle(2)
      .setEmoji("1246953097033416805")
  );

  await respondInteractionV2(interaction, { components: [...card, rowOrder1.toJSON(), rowOrder2.toJSON(), rowBack.toJSON()], mode: "update" });
}

async function painelticketElite(interaction, client) {
  const funcoesConfiguradas = await general.get("ticket_elite.funcoes") || [];

  const tipomsg = general.get("ticket_elite.tipoenviarmsgtckt") || false;
  const statusabertura = general.get("ticket_elite.statusabertura") || false;

  const card = v2Card({
    title: `${interaction.guild.name} - Gerenciamento Sistema Ticket (Elite)`,
    description: `-# Olá ${interaction.user}, Utilize os botões abaixo para configurar o sistema de Ticket Elite (somente por botões)`,
    accentColor: general.get("bot.cor") || "#00FFFF",
    thumbnailUrl: null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    fields: [
      { name: "Categorias (Elite)", value: `\`x${funcoesConfiguradas.length}\`` },
      { name: "Abertura (Elite)", value: `\`${tipomsg ? "Select Menu" : "Botões"}\`` },
      { name: "Ticket Mode", value: `\`${statusabertura ? "Tópico" : "Categoria"}\`` }
    ]
  });

  const rowOrder1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("add_funcao_elite")
      .setLabel("Adicionar Categoria")
      .setStyle(3)
      .setEmoji("1246953350067388487"),
    new ButtonBuilder()
      .setCustomId("editar_funcao_elite")
      .setLabel("Editar Categoria")
      .setStyle(2)
      .setEmoji("1246953149009367173")
      .setDisabled(funcoesConfiguradas.length === 0),
    new ButtonBuilder()
      .setCustomId("remover_funcao_elite")
      .setLabel("Deletar Categoria")
      .setStyle(4)
      .setEmoji("1246953338541441036")
      .setDisabled(funcoesConfiguradas.length === 0),
    new ButtonBuilder()
      .setCustomId("ver_funcoes_elite")
      .setLabel("Ver Categoria")
      .setStyle(1)
      .setDisabled(funcoesConfiguradas.length === 0)
      .setEmoji("1246954883182100490")
  );
 
  const rowOrder2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("trocarselect_elite")
      .setLabel(tipomsg ? "Usar Botão" : "Usar Select")
      .setEmoji("1246953228655132772")
      .setStyle(3),
    new ButtonBuilder()
      .setCustomId("trocaraberturaticket2024_elite")
      .setLabel(statusabertura ? "Modo Tópicos" : "Modo Categoria")
      .setEmoji("1302019349296713769")
      .setStyle(3),
    new ButtonBuilder()
      .setCustomId("sincronizar_elite")
      .setLabel("Sincronizar")
      .setStyle(2)
      .setDisabled(funcoesConfiguradas.length === 0),
    new ButtonBuilder()
      .setCustomId("postar_elite")
      .setLabel("Postar")
      .setStyle(1)
      .setDisabled(funcoesConfiguradas.length === 0)
      .setEmoji("1302021031866929224")
  );
 
  const rowBack = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticketconfigElite")
      .setStyle(2)
      .setEmoji("1246953097033416805")
  );

  await respondInteractionV2(interaction, { components: [...card, rowOrder1.toJSON(), rowOrder2.toJSON(), rowBack.toJSON()], mode: "update" });
}

 

async function aparenciaElite(interaction, client) {
  const status = general.get("ticket_elite.tipomsg") || false;
  const bannerUrl = general.get("ticket_elite.aparencia.banner") || null;
  const miniaturaUrl = general.get("ticket_elite.aparencia.miniatura") || null;
  const cor = general.get("bot.cor") || "#00FFFF";

  const fields = [];
  if (status) {
    fields.push(
      { name: "Mode Send", value: "\`🎨 Content\`" },
      { name: "Mensagem", value: `\`\`\`${general.get("ticket_elite.aparencia.content") || "Abra seu ticket Elite pelo botão abaixo"}\`\`\`` },
      { name: "Banner", value: bannerUrl ? `[Abrir Imagem](<${bannerUrl}>)` : "\`🔴 Não configurado.\`" }
    );
  } else {
    fields.push(
      { name: "Mode Send", value: "\`🎨 Embed\`" },
      { name: "Informações", value: `**Título:** \`${general.get("ticket_elite.aparencia.titulo") || "Central de atendimento"}\`\n**Descrição:** \`${general.get("ticket_elite.aparencia.descricao") || "Bem-vindo à central de Ticket"}\`\n**Color:** \`${general.get("ticket_elite.aparencia.cor") || "#000000"}\`` },
      { name: "Imagens", value: `**Banner:** ${bannerUrl ? `[Abrir Imagem](<${bannerUrl}>)` : "\`🔴 Não configurado.\`"}\n**Miniatura:** ${miniaturaUrl ? `[Abrir Imagem](<${miniaturaUrl}>)` : "\`🔴 Não configurado.\`"}` }
    );
  }
  const card = v2Card({
    title: `${interaction.guild.name} - Personalizar (Elite)`,
    description: `Painel de personalização do Elite`,
    accentColor: cor,
    thumbnailUrl: miniaturaUrl || null,
    defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null,
    bannerUrl: bannerUrl || null,
    bannerPosition: "below",
    fields
  });

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("elite_set_title")
      .setLabel("Alterar Título")
      .setEmoji("<:edit:1470268420305190924>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("elite_set_desc")
      .setLabel("Alterar Descrição")
      .setEmoji("<:renomearTicket:1391510356597149716>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("elite_set_btn_label")
      .setLabel("Nome do Botão")
      .setEmoji("<:stockedit:1492066640836169822>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("elite_set_btn_emoji")
      .setLabel("Emoji do Botão")
      .setEmoji("😄")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("elite_set_btn_style")
      .setLabel("Cor do Botão")
      .setEmoji("🎨")
      .setStyle(1)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("elite_set_color")
      .setLabel("Cor do Embed")
      .setEmoji("🎨")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("elite_set_banner")
      .setLabel("Banner")
      .setEmoji("<:imgedit:1492064504899571803>")
      .setStyle(1),
    new ButtonBuilder()
      .setCustomId("elite_set_miniatura")
      .setLabel("Miniatura")
      .setEmoji("<:imgedit:1492064504899571803>")
      .setStyle(1)
  );

  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("painel_elite_back")
      .setLabel("Voltar")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );

  await respondInteractionV2(interaction, { components: [...card, row1.toJSON(), row2.toJSON(), row3.toJSON()], mode: "update" });
}

async function configbotaoElite(interaction, client) {
  const config = general.get("ticket_elite.botao") || {};
  const row24 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("Button Preview")
      .setCustomId("preview_elite_btn")
      .setEmoji(config.emoji || "1240863968042418247")
      .setStyle(config.style || 2)
      .setDisabled(true)
  );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticketconfig2024")
      .setEmoji("1246953097033416805")
      .setStyle(2)
  );

  interaction.update({
    content: `Configuração de botão do painel Elite`,
    components: [row24, row]
  });
}

 
module.exports = {
  configbotao,
  configinteligenciaartifial,
  configfuncoes,
  painelticket,
  painelticketElite,
  aparenciaElite,
  configbotaoElite
};
