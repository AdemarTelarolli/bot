const { 
    ApplicationCommandType, 
    ModalBuilder, 
    TextInputBuilder, 
    ActionRowBuilder, 
    TextInputStyle, 
    ChannelSelectMenuBuilder, 
    ChannelType, 
    ButtonBuilder, 
    RoleSelectMenuBuilder,
    StringSelectMenuBuilder
} = require("discord.js");

const { owner } = require("../../config.json");
const { general, tickets } = require("../../DataBaseJson");
const { config, configuracoes, configticket, aparencia, personalizar } = require("../../Functions/painel");
const fetch = require("node-fetch");
const { configbotao, configfuncoes } = require("../../Functions/restante");

module.exports = {
    name: "interactionCreate",
    run: async (interaction, client) => {
        const { customId } = interaction;
        if (!customId) return;

        const safeEphemeralResponse = async (payload) => {
            const body = payload && typeof payload === "object" ? payload : { content: String(payload ?? "") };
            if (body.flags === undefined && body.ephemeral === undefined) body.flags = 64;
            try {
                if (interaction.deferred || interaction.replied) {
                    return await interaction.editReply(body);
                }
                return await interaction.reply(body);
            } catch (err) {
                if (err?.code === 10062 || err?.status === 404) return null;
                try {
                    return await interaction.followUp(body);
                } catch (_) {
                    return null;
                }
            }
        };

        const ensureDeferredEphemeral = async () => {
            if (interaction.deferred || interaction.replied) return true;
            try {
                await interaction.deferReply({ flags: 64 });
                return true;
            } catch (err) {
                if (err?.code === 10062 || err?.status === 404) return false;
                return false;
            }
        };

        if (customId === "gerenciaraparencia") {
            const status = general.get("ticket.tipomsg") || false;

            if (status) {
                const modal = new ModalBuilder()
                    .setCustomId('gerenciarContent')
                    .setTitle('Gerenciando Content');

                const contentInput = new TextInputBuilder()
                    .setCustomId('novoContent')
                    .setLabel("Qual a nova Content?")
                    .setValue(general.get("ticket.aparencia.content") || `👌 | Olá, utilize o botão abaixo para abrir um ticket`)
                    .setMaxLength(2500)
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(true);

                const bannerInput = new TextInputBuilder()
                    .setCustomId('novoBanner')
                    .setLabel("Qual o novo banner? (Opcional)")
                    .setPlaceholder("https:// (ou digite 'remover' para retirar)")
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false);

                const row1 = new ActionRowBuilder().addComponents(contentInput);
                const row2 = new ActionRowBuilder().addComponents(bannerInput);
                
                modal.addComponents(row1, row2);
                await interaction.showModal(modal);

            } else {
                const modal = new ModalBuilder()
                    .setCustomId('gerenciarDesign')
                    .setTitle('Gerenciando Design');

                const tituloInput = new TextInputBuilder()
                    .setCustomId('novoTitulo')
                    .setLabel("Qual o novo título?")
                    .setPlaceholder("Atendimento ao Membro")
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true);

                const descricaoInput = new TextInputBuilder()
                    .setCustomId('novaDescricao')
                    .setLabel("Qual a nova descrição? (Opcional)")
                    .setPlaceholder("EX: Horário de atendimento - 10:00/00:00")
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(false);

                const corInput = new TextInputBuilder()
                    .setCustomId('novaCor')
                    .setLabel("Qual a nova cor para Embed? (Opcional)")
                    .setPlaceholder("#000000")
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false);

                const bannerInput = new TextInputBuilder()
                    .setCustomId('novoBanner')
                    .setLabel("Qual o novo banner? (Opcional)")
                    .setPlaceholder("https:// (ou digite 'remover' para retirar)")
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false);

                const miniaturaInput = new TextInputBuilder()
                    .setCustomId('novaMiniatura')
                    .setLabel("Qual a nova miniatura? (Opcional)")
                    .setPlaceholder("https:// (ou digite 'remover' para retirar)")
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false);

                const row1 = new ActionRowBuilder().addComponents(tituloInput);
                const row2 = new ActionRowBuilder().addComponents(descricaoInput);
                const row3 = new ActionRowBuilder().addComponents(corInput);
                const row4 = new ActionRowBuilder().addComponents(bannerInput);
                const row5 = new ActionRowBuilder().addComponents(miniaturaInput);

                modal.addComponents(row1, row2, row3, row4, row5);
                await interaction.showModal(modal);
            }
        }

        if (interaction.isModalSubmit()) {
            if (interaction.customId === 'gerenciarContent') {
                const novoConteudo = interaction.fields.getTextInputValue('novoContent');
                const novoBanner = interaction.fields.getTextInputValue('novoBanner');
        
                if (novoConteudo) general.set("ticket.aparencia.content", novoConteudo);
        
                if (novoBanner && novoBanner.toLowerCase() !== 'remover') {
                    if (validarUrlImagem(novoBanner)) {
                        general.set("ticket.aparencia.banner", novoBanner);
                    } else {
                        await safeEphemeralResponse({
                            content: '\`<a:X_:1138761844488671305> O banner inserido não é uma URL válida de imagem!\`',
                            flags: 64
                        });
                        return;
                    }
                } else if (novoBanner.toLowerCase() === 'remover') {
                    general.delete("ticket.aparencia.banner");
                }
        
                aparencia(interaction, client);
            }
        
            if (interaction.customId === 'gerenciarDesign') {
                const novoTitulo = interaction.fields.getTextInputValue('novoTitulo');
                const novaDescricao = interaction.fields.getTextInputValue('novaDescricao');
                const novaCor = interaction.fields.getTextInputValue('novaCor');
                const novoBanner = interaction.fields.getTextInputValue('novoBanner');
                const novaMiniatura = interaction.fields.getTextInputValue('novaMiniatura');
        
                if (novoTitulo) general.set("ticket.aparencia.titulo", novoTitulo);
                if (novaDescricao) general.set("ticket.aparencia.descricao", novaDescricao);
                if (novaCor) general.set("ticket.aparencia.cor", novaCor);
        
                if (novoBanner && novoBanner.toLowerCase() !== 'remover') {
                    if (validarUrlImagem(novoBanner)) {
                        general.set("ticket.aparencia.banner", novoBanner);
                    } else {
                        await safeEphemeralResponse({
                            content: '\`<a:X_:1138761844488671305> O banner inserido não é uma URL válida de imagem!\`',
                            flags: 64
                        });
                        return;
                    }
                } else if (novoBanner.toLowerCase() === 'remover') {
                    general.delete("ticket.aparencia.banner");
                }
        
                if (novaMiniatura && novaMiniatura.toLowerCase() !== 'remover') {
                    if (validarUrlImagem(novaMiniatura)) {
                        general.set("ticket.aparencia.miniatura", novaMiniatura);
                    } else {
                        await safeEphemeralResponse({
                            content: '\`<a:X_:1138761844488671305> A miniatura inserida não é uma URL válida de imagem!\`',
                            flags: 64
                        });
                        return;
                    }
                } else if (novaMiniatura.toLowerCase() === 'remover') {
                    general.delete("ticket.aparencia.miniatura");
                }
        
                await safeEphemeralResponse({
                    content: '\`<:certob:1492079602338762853> Mudanças feitas com sucesso!\`',
                    flags: 64
                });
            }
        }
        
        function validarUrlImagem(url) {
            const extensoesValidas = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
            const urlSemParametros = url.split('?')[0];
        
            return url.startsWith('https://') && extensoesValidas.some(ext => urlSemParametros.toLowerCase().endsWith(ext));
        }
        
        function isValidImageUrl(url) {
            const extensoesValidas = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
            const urlSemParametros = url.split('?')[0];
        
            return extensoesValidas.some(ext => urlSemParametros.toLowerCase().endsWith(ext));
        }

        if (customId === "alterarnomebot") {
            const modal = new ModalBuilder()
                .setCustomId('modalAlterarNomeBot')
                .setTitle('Alterar Nome do Bot');

            const nomeInput = new TextInputBuilder()
                .setCustomId('novoNomeBot')
                .setLabel("Novo nome")
                .setStyle(TextInputStyle.Short)
                .setRequired(true);

            const row = new ActionRowBuilder().addComponents(nomeInput);
            modal.addComponents(row);
            await interaction.showModal(modal);
        }

        if (customId === "alteraravatarbot") {
            const modal = new ModalBuilder()
                .setCustomId('modalAlterarAvatarBot')
                .setTitle('Alterar Foto de Perfil');

            const urlInput = new TextInputBuilder()
                .setCustomId('urlAvatarBot')
                .setLabel("URL da imagem (https)")
                .setStyle(TextInputStyle.Short)
                .setRequired(true);

            const row = new ActionRowBuilder().addComponents(urlInput);
            modal.addComponents(row);
            await interaction.showModal(modal);
        }

        if (customId === "alterarbannerpainel") {
            const modal = new ModalBuilder()
                .setCustomId('modalAlterarBannerPainel')
                .setTitle('Definir Banner do Painel');

            const urlInput = new TextInputBuilder()
                .setCustomId('urlBannerPainel')
                .setLabel("URL do banner (https) ou 'remover'")
                .setStyle(TextInputStyle.Short)
                .setRequired(true);

            const row = new ActionRowBuilder().addComponents(urlInput);
            modal.addComponents(row);
            await interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modalAlterarNomeBot') {
            await ensureDeferredEphemeral();
            const novoNome = interaction.fields.getTextInputValue('novoNomeBot');
            try {
                await client.user.setUsername(novoNome);
                await safeEphemeralResponse({ content: '\`<:certob:1492079602338762853>\` Nome do bot atualizado.', flags: 64 });
            } catch (e) {
                await safeEphemeralResponse({ content: '\`<a:X_:1138761844488671305>\` Não foi possível alterar o nome agora.', flags: 64 });
            }
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modalAlterarAvatarBot') {
            const deferred = await ensureDeferredEphemeral();
            const url = interaction.fields.getTextInputValue('urlAvatarBot');
            try {
                if (!validarUrlImagem(url)) {
                    if (deferred) await safeEphemeralResponse({ content: '\`<a:X_:1138761844488671305>\` URL inválida de imagem.', flags: 64 });
                    return;
                }
                const res = await fetch(url);
                const buf = await res.buffer();
                await client.user.setAvatar(buf);
                await safeEphemeralResponse({ content: '\`<:certob:1492079602338762853>\` Foto de perfil atualizada.', flags: 64 });
            } catch (e) {
                await safeEphemeralResponse({ content: '\`<a:X_:1138761844488671305>\` Não foi possível alterar a foto de perfil.', flags: 64 });
            }
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modalAlterarBannerPainel') {
            const url = interaction.fields.getTextInputValue('urlBannerPainel');
            if (url.toLowerCase() === 'remover') {
                general.delete("ticket.aparencia.banner");
                await safeEphemeralResponse({ content: '\`<:certob:1492079602338762853>\` Banner removido.', flags: 64 });
                return;
            }
            if (!validarUrlImagem(url)) {
                await safeEphemeralResponse({ content: '\`<a:X_:1138761844488671305>\` URL inválida de imagem.', flags: 64 });
                return;
            }
            general.set("ticket.aparencia.banner", url);
            await safeEphemeralResponse({ content: '\`<:certob:1492079602338762853>\` Banner do painel atualizado.', flags: 64 });
        }

        if (customId === "alterarcorbot") {
            const modal = new ModalBuilder()
                .setCustomId('modalAlterarCorBot')
                .setTitle('Definir Cor dos Embeds');

            const corInput = new TextInputBuilder()
                .setCustomId('hexCorBot')
                .setLabel("Cor HEX (#RRGGBB)")
                .setPlaceholder("#00FFFF")
                .setStyle(TextInputStyle.Short)
                .setRequired(true);

            const row = new ActionRowBuilder().addComponents(corInput);
            modal.addComponents(row);
            await interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === 'modalAlterarCorBot') {
            const hex = interaction.fields.getTextInputValue('hexCorBot').trim();
            const regex = /^#([0-9a-fA-F]{6})$/;
            if (!regex.test(hex)) {
                return interaction.reply({ content: '\`<a:X_:1138761844488671305>\` Informe uma cor no formato #RRGGBB.', flags: 64 });
            }
            general.set("bot.cor", hex);
            personalizar(interaction, client);
        }

        if (customId === "alterarcategoriaticket") {
            const channelSelectMenu = new ChannelSelectMenuBuilder()
                .setCustomId("categoriaticket")
                .setPlaceholder("📌 Opções")
                .addChannelTypes(ChannelType.GuildCategory)
                .setMinValues(1)
                .setMaxValues(1);
            const row = new ActionRowBuilder().addComponents(channelSelectMenu);
            const row4 = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId("ticketconfig2024")
                    .setEmoji("1246953097033416805")
                    .setStyle(2),
            );
            await interaction.update({
                content: "",
                embeds: [],
                components: [row, row4]
            });
        }

        if (customId === "categoriaticket") {
            const categoriaselecionada = interaction.values[0];
            general.set("ticket.definicoes.categoriaticket", categoriaselecionada)
            configticket(interaction, client)
        }
        

        if (customId === "alterarlogs") {
            const channelSelectMenu = new ChannelSelectMenuBuilder()
                .setCustomId("canallogs")
                .setPlaceholder("📫 Opções")
                .addChannelTypes(0)
                .setMinValues(1)
                .setMaxValues(1)

            const row = new ActionRowBuilder().addComponents(channelSelectMenu);

            const row4 = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                .setCustomId("ticketconfig2024")
                .setEmoji("1246953097033416805")
                .setStyle(2),
            )

            await interaction.update({
                content: "",
                embeds: [],
                components: [row, row4]
            });
        }

        if (customId === "canallogs") {
            const canalselecionado = interaction.values[0];
            general.set("ticket.definicoes.logsstaff", canalselecionado)
            configticket(interaction, client)
        }

        if (customId === "alterarcargostaff") {
            const roleselect2024 = new RoleSelectMenuBuilder()
                .setCustomId("cargostaffs")
                .setPlaceholder("👷 Opções")
                .setMinValues(1)
                .setMaxValues(5)

            const row = new ActionRowBuilder().addComponents(roleselect2024);

            const row4 = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                .setCustomId("ticketconfig2024")
                .setEmoji("1246953097033416805")
                .setStyle(2),
            )

            await interaction.update({
                content: "",
                embeds: [],
                components: [row, row4]
            });
        }

        if (customId === "cargostaffs") {
            const cargosSelecionados = interaction.values;
            general.set("ticket.definicoes.cargostaff", cargosSelecionados)
            configticket(interaction, client)
        }

        if (customId === "configemojibotao") {
            const modal = new ModalBuilder()
                .setCustomId('sgahsahsah')
                .setTitle('Configurar Emoji do Botão');

            const emojiInput = new TextInputBuilder()
                .setCustomId('sagsayesagmojishashsahsahInput')
                .setLabel("Insira o emoji para o botão")
                .setPlaceholder("Ex: 😊")
                .setStyle(TextInputStyle.Short)
                .setRequired(true);

            const row = new ActionRowBuilder().addComponents(emojiInput);
            modal.addComponents(row);

            await interaction.showModal(modal);
        }

        if (interaction.isModalSubmit()) {
            if (interaction.customId === 'sgahsahsah') {
                const emoji = interaction.fields.getTextInputValue('sagsayesagmojishashsahsahInput');
        
                const emojiRegex = /^(\p{Emoji}|<a?:\w+:\d+>)$/u;
                const emojivalido = emojiRegex.test(emoji);
        
                if (emojivalido) {
                    general.set("ticket.botao.emoji", emoji);
        
                    configbotao(interaction, client);
                } else {
                    await interaction.reply({
                        content: "\`<a:X_:1138761844488671305> O emoji inserido não é válido. Por favor, insira um emoji padrão ou um emoji válido.\`",
                        flags: 64
                    });
                }
            }
        }
        
        if (customId === "configcorbotao") {

            const linhaBotoes = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId("cor_azul")
                    .setLabel("Azul")
                    .setStyle(1),
                new ButtonBuilder()
                    .setCustomId("cor_cinza")
                    .setLabel("Cinza")
                    .setStyle(2),
                new ButtonBuilder()
                    .setCustomId("cor_verde")
                    .setLabel("Verde")
                    .setStyle(3),
                new ButtonBuilder()
                    .setCustomId("cor_vermelho")
                    .setLabel("Vermelho")
                    .setStyle(4),
                    new ButtonBuilder()
                    .setCustomId("configbotao")
                    .setEmoji("1246953097033416805")
                    .setStyle(2),
            );

            await interaction.update({
                components: [linhaBotoes],
                content: ""
            });
        }

        if (customId.startsWith("cor_")) {
            let corSelecionada;
            let estiloBotao;

            switch (customId) {
                case "cor_azul":
                    corSelecionada = "Azul";
                    estiloBotao = 1;
                    break;
                case "cor_verde":
                    corSelecionada = "Verde";
                    estiloBotao = 3;
                    break;
                case "cor_vermelho":
                    corSelecionada = "Vermelho";
                    estiloBotao = 4;
                    break;
                case "cor_cinza":
                    corSelecionada = "Cinza";
                    estiloBotao = 2;
                    break;
            }

            general.set("ticket.botao.style", estiloBotao);

          configbotao(interaction, client)
        }


        

        if (interaction.isStringSelectMenu() && interaction.customId === 'configuracoesFuncoes') {
            const selectedFunction = interaction.values[0];
            let statusAtual;
        
            switch (selectedFunction) {
                case 'opt_renomear':
                    statusAtual = general.get("ticket.functions.renomear") || false;
                    general.set("ticket.functions.renomear", !statusAtual);
                    break;
                case 'opt_remover_usuario':
                    statusAtual = general.get("ticket.functions.remover_usuario") || false;
                    general.set("ticket.functions.remover_usuario", !statusAtual);
                    break;
                case 'opt_adicionar_usuario':
                    statusAtual = general.get("ticket.functions.adicionar_usuario") || false;
                    general.set("ticket.functions.adicionar_usuario", !statusAtual);
                    break;
                case 'opt_poker':
                    statusAtual = general.get("ticket.functions.poker") || false;
                    general.set("ticket.functions.poker", !statusAtual);
                    break;
                case 'opt_mover_ticket':
                    statusAtual = general.get("ticket.functions.mover_ticket") || false;
                    general.set("ticket.functions.mover_ticket", !statusAtual);
                    break;
                case 'opt_criar_call':
                    statusAtual = general.get("ticket.functions.criar_call") || false;
                    general.set("ticket.functions.criar_call", !statusAtual);
                    break;
                case 'opt_obs_interna':
                    statusAtual = general.get("ticket.functions.obs_interna") || false;
                    general.set("ticket.functions.obs_interna", !statusAtual);
                    break;
                case 'opt_assumir':
                    statusAtual = general.get("ticket.functions.assumir") || false;
                    general.set("ticket.functions.assumir", !statusAtual);
                    break;
                case 'opt_saudar':
                    statusAtual = general.get("ticket.functions.saudar") || false;
                    general.set("ticket.functions.saudar", !statusAtual);
                    break;
                case 'opt_finalizar':
                    statusAtual = general.get("ticket.functions.finalizar") || false;
                    general.set("ticket.functions.finalizar", !statusAtual);
                    break;
                case 'opt_consideracoes':
                    statusAtual = general.get("ticket.functions.consideracoes") || false;
                    general.set("ticket.functions.consideracoes", !statusAtual);
                    break;
                default:
                    await interaction.reply({
                        content: "\`<a:X_:1138761844488671305> Função inválida.\`",
                    flags: 64,
                    });
                    return;
            }
    

            await configfuncoes(interaction, client);
        }
        
    }
};
