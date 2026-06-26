const { Client, GatewayIntentBits, Collection, Partials } = require("discord.js");
require("dotenv").config();
console.clear();

const intents = [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMessages,
  GatewayIntentBits.GuildVoiceStates,
  GatewayIntentBits.GuildMessageReactions,
  GatewayIntentBits.DirectMessages,
  GatewayIntentBits.DirectMessageReactions
];

const enableMessageContent = String(process.env.ENABLE_MESSAGE_CONTENT || "true").toLowerCase() !== "false";
if (enableMessageContent) intents.push(GatewayIntentBits.MessageContent);
if (String(process.env.ENABLE_GUILD_MEMBERS || "").toLowerCase() === "true") {
  intents.push(GatewayIntentBits.GuildMembers);
}
if (String(process.env.ENABLE_GUILD_PRESENCES || "").toLowerCase() === "true") {
  intents.push(GatewayIntentBits.GuildPresences);
}

const client = new Client({
  intents,
  partials: [
    Partials.Message,
    Partials.Channel
  ]
});

module.exports = client;
client.slashCommands = new Collection();
const { token } = require("./config.json");
client.on("error", (e) => console.error(e));
process.on("unhandledRejection", (e) => console.error(e));
try { client.rest?.setToken?.(token); } catch {}
client.login(token);

const evento = require("./handler/Events");
evento.run(client);
require("./handler/index")(client);
