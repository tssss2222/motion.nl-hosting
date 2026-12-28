// alleen de commands en het doorsturen naar de juiste categorie
require('dotenv').config();
const d = require('discord.js');
const { DISCORD_TOKEN, OWNER_ID, TIKKIE_LINK } = process.env;
if (!DISCORD_TOKEN || !OWNER_ID || !TIKKIE_LINK) throw new Error('Vul DISCORD_TOKEN, OWNER_ID en TIKKIE_LINK in');
const { cfg, save, embed, card, EPH, log, reply } = require('./core');

const Perm = d.PermissionFlagsBits;
const cmd = (name, desc, perm) => {
  const c = new d.SlashCommandBuilder().setName(name).setDescription(desc).setContexts(0);
  if (perm) c.setDefaultMemberPermissions(perm);
  return c;
};
const withUser = c => c.addUserOption(o => o.setName('lid').setDescription('Lid').setRequired(true));
const withReason = c => c.addStringOption(o => o.setName('reden').setDescription('Reden').setMaxLength(400));

const setBot = cmd('set-bot', 'Pas de bot aan voor deze server', Perm.ManageGuild)
  .addStringOption(o => o.setName('naam').setDescription('Naam').setMaxLength(32))
  .addAttachmentOption(o => o.setName('pfp').setDescription('Profielfoto (premium)'))
  .addAttachmentOption(o => o.setName('banner').setDescription('Banner (premium)'))
  .addStringOption(o => o.setName('bio').setDescription('Bio (premium)').setMaxLength(190));

const minutes = withUser(cmd('timeout', 'Geef een timeout', Perm.ModerateMembers))
  .addIntegerOption(o => o.setName('minuten').setDescription('Duur').setRequired(true).setMinValue(1).setMaxValue(40320));

const commands = [
  setBot,
  cmd('setup', 'Instelmenu', Perm.ManageGuild),
  cmd('premium', 'Koop premium', Perm.ManageGuild),
  cmd('betaalbewijs', 'Stuur je screenshot van de betaling', Perm.ManageGuild)
    .addAttachmentOption(o => o.setName('screenshot').setDescription('Screenshot').setRequired(true)),
  withReason(withUser(cmd('ban', 'Ban een lid', Perm.BanMembers))),
  withReason(withUser(cmd('kick', 'Kick een lid', Perm.KickMembers))),
  withReason(minutes),
  withReason(withUser(cmd('warn', 'Waarschuw een lid', Perm.ModerateMembers))),
  withUser(cmd('warnings', 'Bekijk waarschuwingen', Perm.ModerateMembers)),
  cmd('clear', 'Verwijder berichten', Perm.ManageMessages)
    .addIntegerOption(o => o.setName('aantal').setDescription('1-100').setRequired(true).setMinValue(1).setMaxValue(100)),
];

const P = Perm;
const communityCommands = [
  cmd('help', 'Uitleg van alle functies'),
  cmd('rank', 'Bekijk je level'),
  cmd('leaderboard', 'Top 10 actiefste leden'),
  cmd('serverinfo', 'Info over deze server'),
  cmd('userinfo', 'Info over een lid').addUserOption(o => o.setName('lid').setDescription('Lid')),
  cmd('idee', 'Stuur een idee in').addStringOption(o => o.setName('tekst').setDescription('Je idee').setRequired(true).setMaxLength(1000)),
  cmd('giveaway', 'Start een giveaway', P.ManageGuild)
    .addStringOption(o => o.setName('prijs').setDescription('Wat win je?').setRequired(true).setMaxLength(200))
    .addIntegerOption(o => o.setName('minuten').setDescription('Duur').setRequired(true).setMinValue(1).setMaxValue(43200))
    .addIntegerOption(o => o.setName('winnaars').setDescription('Aantal').setMinValue(1).setMaxValue(10)),
  cmd('rolknop', 'Plaats een knop voor een rol', P.ManageRoles)
    .addRoleOption(o => o.setName('rol').setDescription('Rol').setRequired(true))
    .addStringOption(o => o.setName('tekst').setDescription('Uitleg').setMaxLength(1000)),
  cmd('embed', 'Maak een eigen embed', P.ManageMessages),
];

const all = [...commands, ...communityCommands];

const FREE = ['setup', 'help', 'premium', 'betaalbewijs']; // zichtbaar vóór de setup
const toggle = () => all.map(c => c.name).filter(n => !FREE.includes(n));
const enabled = c => c.enabled ?? toggle();
const sync = guild => {
  const c = cfg(guild.id);
  const allowed = c.setupDone ? [...FREE, ...enabled(c)] : FREE;
  return guild.commands.set(all.filter(x => allowed.includes(x.name))).catch(e => console.error('Commands:', e.message));
};

const client = new d.Client({
  intents: ['Guilds', 'GuildMembers', 'GuildMessages', 'MessageContent', 'DirectMessages'],
  partials: [d.Partials.Channel],
  allowedMentions: { parse: ['users'] },
});

let setup;
const community = require('./community')({ client, cfg, save, embed, view: (g, p) => setup.view(g, p) });
const tickets = require('./tickets')({ client, cfg, save, embed, log });
setup = require('./setup')({ community, tickets, toggle, enabled, sync });
const premium = require('./premium')({ client });
const moderation = require('./moderation');
require('./owner')(client);
require('./welcome')(client);

const routes = {
  setup, 'set-bot': premium, premium, betaalbewijs: premium,
  ban: moderation, kick: moderation, timeout: moderation, warn: moderation, warnings: moderation, clear: moderation,
};

client.once('clientReady', async () => {
  await client.application.commands.set([]); // oude globale commands weg
  for (const g of client.guilds.cache.values()) await sync(g);
  console.log(`Ingelogd als ${client.user.tag}`);
});
client.on('guildCreate', sync);

client.on('interactionCreate', async i => {
  try {
    if (i.isChatInputCommand()) {
      const c = cfg(i.guildId);
      if (!FREE.includes(i.commandName) && (!c.setupDone || !enabled(c).includes(i.commandName))) return await reply(i, '⛔ Dit command staat niet aan. Een beheerder regelt dit in `/setup`.');
      return await (routes[i.commandName] || community).command(i);
    }
    if (!i.isMessageComponent() && !i.isModalSubmit()) return;
    const id = i.customId;
    await (id.startsWith('t:') ? tickets : id.startsWith('x') ? community : id.startsWith('pay:') ? premium : setup).component(i);
  } catch (e) {
    console.error(e);
    const msg = card(embed('❌ Fout', 'Dat lukte niet. Controleer de rechten en rolvolgorde van de bot.'), [], EPH);
    await (i.deferred || i.replied ? i.followUp(msg) : i.reply(msg)).catch(() => {});
  }
});

client.login(DISCORD_TOKEN);
