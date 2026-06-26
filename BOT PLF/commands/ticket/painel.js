const { ApplicationCommandType } = require("discord.js");
const { owner } = require("../../config.json")
const { config } = require("../../Functions/painel")

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));


module.exports = {
    name:"panel", 
    description:"[ 🔒 Owner ] Configure o Sistem de Ticket e IA do seu bot ticket", 
    type: ApplicationCommandType.ChatInput,
    run: async(client, interaction) => { 

        if(!isOwner(interaction.user.id)) {
            return interaction.reply({ content: '<a:X_:1138761844488671305> | Você não tem permissão para utilizar este comando', flags: 64 })
        }

        config(interaction, client)

    }
};
