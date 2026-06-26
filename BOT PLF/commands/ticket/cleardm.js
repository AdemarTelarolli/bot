const { ApplicationCommandType } = require("discord.js");
const { owner } = require("../../config.json");

module.exports = {
    name: "cleardm",
    description: "[ 👋🏻 Public ] Limpe Seu Cache de Mensagens da DM do bot",
    type: ApplicationCommandType.ChatInput,
    run: async (client, interaction) => {

        try {
            const dmChannel = await interaction.user.createDM();
            const fetchedMessages = await dmChannel.messages.fetch({ limit: 100 });

            const botMessages = fetchedMessages.filter(msg => msg.author.id === client.user.id);
            let totalMessages = botMessages.size;

            await interaction.reply({
                content: `<:atthierarquia:1492065126508134451>  | Apagando mensagens`,
                flags: 64
            });

            for (const msg of botMessages.values()) {
                await msg.delete();
            }

            await interaction.editReply({
                content: '`<:certob:1492079602338762853> Todas as mensagens do bot foram apagadas da sua DM.`'
            });
        } catch (error) {
            await interaction.reply({
                content: '`<a:X_:1138761844488671305> | Ocorreu um erro ao tentar limpar as mensagens da sua DM.`',
                flags: 64
            });
        }
    }
};
