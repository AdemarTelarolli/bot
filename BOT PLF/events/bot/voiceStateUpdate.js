const { handleVoiceStateUpdate } = require("../../Functions/callrank");

module.exports = {
  name: "voiceStateUpdate",
  run: async (oldState, newState, client) => {
    await handleVoiceStateUpdate(oldState, newState, client).catch(() => null);
  }
};

