// alleen opstarten, /setup registreren en alles doorsturen naar setup.js
require('dotenv').config();
const d = require('discord.js');

const { DISCORD_TOKEN, OWNER_ID, TIKKIE_LINK } = process.env;
if (!DISCORD_TOKEN || !OWNER_ID || !TIKKIE_LINK) throw new Error('Vul DISCORD_TOKEN, OWNER_ID en TIKKIE_LINK in');

const client = new d.Client({ intents: ['Guilds'], allowedMentions: { parse: [] } });
const setup = require('./setup')({ client, OWNER_ID, TIKKIE_LINK });

// set() vervangt alle oude commands, dus alleen /setup blijft over
const sync = guild => guild.commands.set([setup.data]).catch(e => console.error('Commands:', e.message));

client.once('clientReady', async () => {
  await client.application.commands.set([]);
  for (const g of client.guilds.cache.values()) await sync(g);
  console.log(`Ingelogd als ${client.user.tag}`);
});
client.on('guildCreate', sync);

client.on('interactionCreate', async i => {
  try {
    if (i.isChatInputCommand() && i.commandName === 'setup') return await setup.command(i);
    if (i.isMessageComponent() || i.isModalSubmit()) await setup.component(i);
  } catch (e) {
    console.error(e);
    const msg = { content: '❌ Dat lukte niet. Controleer de rechten van de bot.', flags: d.MessageFlags.Ephemeral };
    await (i.deferred || i.replied ? i.followUp(msg) : i.reply(msg)).catch(() => {});
  }
});

client.login(DISCORD_TOKEN);
