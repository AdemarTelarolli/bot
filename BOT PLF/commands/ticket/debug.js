const { ApplicationCommandType, ActionRowBuilder, ButtonBuilder } = require("discord.js");
const { general } = require("../../DataBaseJson");
const { owner } = require("../../config.json");
const { v2Card, respondInteractionV2 } = require("../../Functions/uiV2");

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

module.exports = {
    name: "debug",
    description: "[ 🔒 Owner ] Verifica Erros no código do Bot",
    type: ApplicationCommandType.ChatInput,
    run: async (client, interaction) => {
        if (!isOwner(interaction.user.id)) {
            return interaction.reply({ content: '`<a:X_:1138761844488671305> | Você não tem permissão para isso.`', flags: 64 });
        }

        const erros = [];

        try {
            const cargoStaff = general.get("ticket.definicoes.cargostaff");
            if (!cargoStaff) {
                erros.push("`<a:X_:1138761844488671305> Cargo de staff não configurado.`");
            }

            const logsStaff = general.get("ticket.definicoes.logsstaff");
            if (!logsStaff) {
                erros.push("`<a:X_:1138761844488671305> Canal de logs de staff não configurado.`");
            }

            const categoriaTicket = general.get("ticket.definicoes.categoriaticket");
            if (!categoriaTicket) {
                erros.push("`<a:X_:1138761844488671305> Categoria de tickets não configurada.`");
            }

            const banner = general.get("ticket.aparencia.banner");
            if (banner && !isValidImageUrl(banner)) {
                erros.push("`<a:X_:1138761844488671305> URL de banner inválida.`");
            }

            const miniatura = general.get("ticket.aparencia.miniatura");
            if (miniatura && !isValidImageUrl(miniatura)) {
                erros.push("`<a:X_:1138761844488671305> URL de miniatura inválida.`");
            }

            const emojiBotao = general.get("ticket.botao.emoji");
            if (emojiBotao && !isValidEmoji(emojiBotao)) {
                erros.push("`<a:X_:1138761844488671305> Emoji do botão inválido.`");
            }

            const mensagemTicket = general.get("ticket.aparencia.content");
            if (!mensagemTicket || mensagemTicket.trim() === "") {
                erros.push("`<a:X_:1138761844488671305> A mensagem do painel de ticket não está configurada.`");
            }

            const tituloTicket = general.get("ticket.aparencia.titulo");
            if (!tituloTicket || tituloTicket.trim() === "") {
                erros.push("`<a:X_:1138761844488671305> O título do ticket não está configurado.`");
            }

            const descricaoTicket = general.get("ticket.aparencia.descricao");
            if (!descricaoTicket || descricaoTicket.trim() === "") {
                erros.push("`<a:X_:1138761844488671305> A descrição do ticket não está configurada.`");
            }

            const funcoes = general.get("ticket.funcoes") || [];
            funcoes.forEach((funcao, index) => {
                if (!funcao.nome) {
                    erros.push(`\`<a:X_:1138761844488671305> A função número ${index + 1} não tem um nome configurado.\``);
                }
                if (!funcao.preDescricao) {
                    erros.push(`\`<a:X_:1138761844488671305> A função "${funcao.nome}" não tem uma pré-descrição configurada.\``);
                }
                if (funcao.emoji && !isValidEmoji(funcao.emoji)) {
                    erros.push(`\`<a:X_:1138761844488671305> O emoji da função "${funcao.nome}" é inválido.\``);
                }
                if (funcao.banner && !isValidImageUrl(funcao.banner)) {
                    erros.push(`\`<a:X_:1138761844488671305> O banner da função "${funcao.nome}" é uma URL inválida.\``);
                }
            });

            if (typeof general.get !== 'function') {
                erros.push("`<a:X_:1138761844488671305> A função de obtenção de dados da database está incorreta.`");
            }

            if (!client || !client.user) {
                erros.push("`<a:X_:1138761844488671305> Erro ao obter o Membro ou usuário do bot.`");
            }

        } catch (error) {
            erros.push("`<a:X_:1138761844488671305> Erro inesperado ao verificar as configurações.`");
        }

        if (erros.length === 0) {
            return interaction.reply({
                content: "`<:certob:1492079602338762853> Nenhum erro encontrado. Todas as configurações estão corretas.`",
                flags: 64
            });
        }

        const card = v2Card({
            title: `${interaction.guild.name} - Sistema Debug`,
            description: `🔴 | Verificação de Erros\n\n${erros.map(erro => `- ${erro}`).join("\n")}`,
            accentColor: general.get("bot.cor") || "#00FFFF",
            thumbnailUrl: null,
            defaultThumbnailUrl: client.user.displayAvatarURL?.({ dynamic: true }) || null
        });

        await respondInteractionV2(interaction, {
            components: [
                ...card,
                new ActionRowBuilder()
                    .addComponents(
                        new ButtonBuilder()
                            .setCustomId(`ErrorsLength`)
                            .setLabel(`Errors: x${erros.length}`)
                            .setStyle(2)
                            .setDisabled(true)
                    ).toJSON()
            ],
            ephemeral: true,
            mode: "reply"
        });
        return;

        function isValidImageUrl(url) {
            const validExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
            const urlWithoutParams = url.split('?')[0];
            return validExtensions.some(ext => urlWithoutParams.toLowerCase().endsWith(ext));
        }

        function isValidEmoji(emoji) {
            const emojiRegex = /^<a?:\w+:\d+>$|^[\p{Emoji}]$/u;
            return emojiRegex.test(emoji);
        }
    }
};
