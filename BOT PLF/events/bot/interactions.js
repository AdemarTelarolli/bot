const { InteractionType } = require("discord.js");
const { owner } = require("../../config.json");

const ownerIds = String(owner || "")
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
const isOwner = (userId) => ownerIds.includes(String(userId));

function hasAnyRole(member, roleIds) {
    if (!member?.roles?.cache || !Array.isArray(roleIds)) return false;
    return roleIds.some(rid => member.roles.cache.has(rid));
}

module.exports = {
    name:"interactionCreate",
    run:async(interaction, client) => {

        if(interaction.type === InteractionType.ApplicationCommand){

            const cmd = client.slashCommands.get(interaction.commandName);
      
            if (!cmd) return;

            const allowRoles = cmd.allowRoles || [];
            const member = interaction.member || interaction.guild?.members?.cache?.get?.(interaction.user.id);
            const allowed = isOwner(interaction.user.id) || hasAnyRole(member, allowRoles);

            if (!allowed) {
                return interaction.reply({ content: '<a:X_:1138761844488671305> | Você não tem permissão para utilizar este comando', flags: 64 });
            }
      
            interaction["member"] = interaction.guild.members.cache.get(interaction.user.id);
      
            cmd.run(client, interaction)
      
         };
          

    }
}
