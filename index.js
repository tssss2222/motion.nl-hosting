require('dotenv').config();
const fs = require('fs');
const d = require('discord.js');

const { DISCORD_TOKEN, OWNER_ID, TIKKIE_LINK, PREMIUM_PRICE = '€3' } = process.env;
if (!DISCORD_TOKEN || !OWNER_ID || !TIKKIE_LINK) throw new Error('Vul DISCORD_TOKEN, OWNER_ID en TIKKIE_LINK in');

// ---------- opslag ----------
const FILE = './data.json';
const db = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db)); fs.renameSync(FILE + '.tmp', FILE); };
const cfg = id => (db[id] ??= { types: ['Vragen', 'Support'], tickets: {}, warns: {}, premiumUntil: 0, count: 0 });
const isPremium = id => cfg(id).premiumUntil > Date.now();

const client = new d.Client({
  intents: ['Guilds', 'GuildMembers', 'GuildMessages', 'MessageContent'],
  allowedMentions: { parse: ['users'] },
});

// ---------- helpers ----------
const EPH = d.MessageFlags.Ephemeral;
const embed = (title, text, color = 0x2b6cff) =>
  new d.EmbedBuilder().setTitle(title).setDescription(text).setColor(color).setFooter({ text: 'Motion Hosting' });
const reply = (i, text) => i.reply({ embeds: [embed('Motion Hosting', text)], flags: EPH });
const row = (...c) => new d.ActionRowBuilder().addComponents(...c);
const btn = (id, label, style = d.ButtonStyle.Primary) => new d.ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);

async function log(guild, title, text) {
  const ch = guild.channels.cache.get(cfg(guild.id).logChannel);
  await ch?.send({ embeds: [embed(title, text.slice(0, 3900), 0x555a66).setTimestamp()] }).catch(() => {});
}

// ---------- commands ----------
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

// ---------- setup menu ----------
function setupView(guildId) {
  const c = cfg(guildId);
  const ch = id => (id ? `<#${id}>` : 'niet ingesteld');
  const text = [
    `👋 **Welkom:** ${ch(c.welcomeChannel)}`,
    `📜 **Logs:** ${ch(c.logChannel)}`,
    `🎫 **Ticketcategorie:** ${ch(c.category)}`,
    `🛡️ **Staffrol:** ${c.staffRole ? `<@&${c.staffRole}>` : 'niet ingesteld'}`,
    `🗂️ **Tickettypes:** ${c.types.join(', ')}`,
    `⭐ **Premium:** ${isPremium(guildId) ? `tot <t:${Math.floor(c.premiumUntil / 1000)}:D>` : 'nee'}`,
  ].join('\n');
  const chan = (id, ph, type) => row(new d.ChannelSelectMenuBuilder().setCustomId(id).setPlaceholder(ph).setChannelTypes(type));
  return {
    embeds: [embed('⚙️ Instellingen', text)],
    components: [
      chan('set:welcomeChannel', 'Welkomkanaal', d.ChannelType.GuildText),
      chan('set:logChannel', 'Logkanaal', d.ChannelType.GuildText),
      chan('set:category', 'Ticketcategorie', d.ChannelType.GuildCategory),
      row(new d.RoleSelectMenuBuilder().setCustomId('set:staffRole').setPlaceholder('Staffrol')),
      row(btn('edit:welcome', 'Welkomtekst'), btn('edit:types', 'Tickettypes'), btn('panel', 'Ticketpaneel hier plaatsen', d.ButtonStyle.Success)),
    ],
  };
}

function modal(id, title, value) {
  return new d.ModalBuilder().setCustomId(id).setTitle(title).addComponents(row(
    new d.TextInputBuilder().setCustomId('v').setLabel(title).setStyle(d.TextInputStyle.Paragraph).setValue(value).setMaxLength(1000).setRequired(true)));
}

// ---------- slash commands ----------
async function onCommand(i) {
  const { commandName: n, guild, options: o } = i;
  const c = cfg(guild.id);

  if (n === 'setup') return i.reply({ ...setupView(guild.id), flags: EPH });

  if (n === 'set-bot') {
    const change = {};
    const name = o.getString('naam'), bio = o.getString('bio'), pfp = o.getAttachment('pfp'), banner = o.getAttachment('banner');
    if ((bio || pfp || banner) && !isPremium(guild.id)) return reply(i, 'Pfp, banner en bio zijn **premium**. Gebruik `/premium`.');
    if ([pfp, banner].some(a => a && (!a.contentType?.startsWith('image/') || a.size > 8e6))) return reply(i, 'Gebruik een afbeelding van max 8 MB.');
    if (name) change.nick = name;
    if (bio) change.bio = bio;
    if (pfp) change.avatar = pfp.url;
    if (banner) change.banner = banner.url;
    if (!Object.keys(change).length) return reply(i, 'Kies minstens één optie.');
    await i.deferReply({ flags: EPH });
    await guild.members.editMe(change);
    await log(guild, 'Bot aangepast', `Door ${i.user}: ${Object.keys(change).join(', ')}`);
    return i.editReply('✅ Bot aangepast voor deze server.');
  }

  if (n === 'premium') {
    return i.reply({
      embeds: [embed('⭐ Premium', `**${PREMIUM_PRICE} voor 30 dagen**\n\n• Eigen pfp, banner en bio\n• Tot 10 tickettypes\n• Logs van verwijderde en bewerkte berichten\n\n1. Betaal via de knop\n2. Gebruik \`/betaalbewijs\` met je screenshot`)],
      components: [row(new d.ButtonBuilder().setLabel('Betaal met Tikkie').setStyle(d.ButtonStyle.Link).setURL(TIKKIE_LINK))],
      flags: EPH,
    });
  }

  if (n === 'betaalbewijs') {
    const a = o.getAttachment('screenshot');
    if (!a.contentType?.startsWith('image/') || a.size > 8e6) return reply(i, 'Stuur een afbeelding van max 8 MB.');
    if (c.pending) return reply(i, 'Je bewijs wordt al bekeken.');
    await i.deferReply({ flags: EPH });
    c.pending = i.id; save();
    try {
      const owner = await client.users.fetch(OWNER_ID);
      await owner.send({
        embeds: [embed('💸 Nieuwe betaling', `Server: **${guild.name}** (${guild.id})\nDoor: ${i.user} (${i.user.tag})\nBedrag: ${PREMIUM_PRICE}\n\nControleer eerst in Tikkie of het geld binnen is.`)],
        files: [a.url],
        components: [row(btn(`pay:ok:${guild.id}:${i.user.id}:${i.id}`, 'Accepteren', d.ButtonStyle.Success),
          btn(`pay:no:${guild.id}:${i.user.id}:${i.id}`, 'Afwijzen', d.ButtonStyle.Danger))],
      });
    } catch (e) {
      delete c.pending; save();
      return i.editReply('❌ Versturen lukte niet, probeer het later opnieuw.');
    }
    return i.editReply('✅ Verstuurd. Je krijgt bericht zodra het is bekeken.');
  }

  if (n === 'clear') {
    await i.deferReply({ flags: EPH });
    const del = await i.channel.bulkDelete(o.getInteger('aantal'), true);
    await log(guild, 'Berichten verwijderd', `${i.user} verwijderde ${del.size} berichten in ${i.channel}`);
    return i.editReply(`🧹 ${del.size} berichten verwijderd.`);
  }

  // moderatie
  const user = o.getUser('lid');
  if (n === 'warnings') return reply(i, (c.warns[user.id] || []).slice(-10).map((w, k) => `${k + 1}. ${w}`).join('\n') || 'Geen waarschuwingen.');
  const member = await guild.members.fetch(user.id).catch(() => null);
  if (!member) return reply(i, 'Lid niet gevonden.');
  if (user.id === i.user.id || user.id === guild.ownerId ||
      (i.user.id !== guild.ownerId && member.roles.highest.comparePositionTo(i.member.roles.highest) >= 0))
    return reply(i, 'Je kunt dit lid niet modereren.');
  const reason = o.getString('reden') || 'Geen reden';
  if (n === 'warn') { (c.warns[user.id] ??= []).push(reason); save(); }
  if (n === 'ban') await member.ban({ reason });
  if (n === 'kick') await member.kick(reason);
  if (n === 'timeout') await member.timeout(o.getInteger('minuten') * 60000, reason);
  await log(guild, `Moderatie: ${n}`, `Lid: ${user}\nDoor: ${i.user}\nReden: ${reason}`);
  return reply(i, `✅ ${n} uitgevoerd op ${user}.`);
}

// ---------- knoppen, menu's, modals ----------
const busy = new Set();

async function onComponent(i) {
  const [kind, a, b, userId, payId] = i.customId.split(':');

  if (kind === 'pay') {
    if (i.user.id !== OWNER_ID) return;
    const c = cfg(b);
    if (c.pending !== payId) return reply(i, 'Al afgehandeld.');
    delete c.pending;
    if (a === 'ok') c.premiumUntil = Math.max(Date.now(), c.premiumUntil) + 30 * 864e5;
    save();
    await i.update({ components: [], content: a === 'ok' ? '✅ Geaccepteerd' : '❌ Afgewezen' });
    const u = await client.users.fetch(userId).catch(() => null);
    await u?.send(a === 'ok' ? '⭐ Je premium is 30 dagen actief!' : '❌ Je betaalbewijs is afgewezen.').catch(() => {});
    return;
  }

  const { guild } = i;
  if (!guild) return;
  const c = cfg(guild.id);

  if (kind === 'open') {
    const type = c.types[Number(i.values[0])];
    if (!type || !c.category || !c.staffRole) return reply(i, 'Tickets zijn nog niet goed ingesteld.');
    const key = guild.id + i.user.id;
    if (busy.has(key) || Object.entries(c.tickets).some(([id, u]) => u === i.user.id && guild.channels.cache.has(id)))
      return reply(i, 'Je hebt al een open ticket.');
    busy.add(key);
    try {
      await i.deferReply({ flags: EPH });
      const see = [Perm.ViewChannel, Perm.SendMessages, Perm.ReadMessageHistory, Perm.AttachFiles];
      const ch = await guild.channels.create({
        name: `ticket-${++c.count}`, parent: c.category,
        permissionOverwrites: [
          { id: guild.id, deny: [Perm.ViewChannel] },
          { id: i.user.id, allow: see },
          { id: c.staffRole, allow: see },
          { id: client.user.id, allow: [...see, Perm.ManageChannels] },
        ],
      });
      c.tickets[ch.id] = i.user.id; save();
      await ch.send({ content: `${i.user}`, embeds: [embed(`🎫 ${type}`, 'Vertel waar we je mee kunnen helpen.')], components: [row(btn('close', 'Sluiten', d.ButtonStyle.Danger))] });
      await log(guild, 'Ticket geopend', `${i.user} → ${ch} (${type})`);
      return i.editReply(`✅ Je ticket: ${ch}`);
    } finally { busy.delete(key); }
  }

  if (kind === 'close') {
    const opener = c.tickets[i.channelId];
    if (!opener) return;
    if (i.user.id !== opener && !i.member.roles.cache.has(c.staffRole)) return reply(i, 'Dat mag alleen staff of de maker.');
    delete c.tickets[i.channelId]; save();
    await log(guild, 'Ticket gesloten', `${i.channel.name} door ${i.user}`);
    return i.channel.delete();
  }

  // vanaf hier alleen beheerders
  if (!i.memberPermissions.has(Perm.ManageGuild)) return reply(i, 'Alleen voor beheerders.');

  if (kind === 'set') { c[a] = i.values[0]; save(); return i.update(setupView(guild.id)); }
  if (kind === 'edit') {
    return i.showModal(a === 'welcome'
      ? modal('save:welcome', 'Tekst: {user} {server} {count}', c.welcomeText || 'Welkom {user} bij {server}!')
      : modal('save:types', 'Eén tickettype per regel', c.types.join('\n')));
  }
  if (kind === 'save') {
    const v = i.fields.getTextInputValue('v');
    if (a === 'welcome') c.welcomeText = v;
    else {
      const types = v.split('\n').map(s => s.trim().slice(0, 80)).filter(Boolean).slice(0, isPremium(guild.id) ? 10 : 2);
      if (types.length) c.types = types;
    }
    save();
    return i.update(setupView(guild.id));
  }
  if (kind === 'panel') {
    const menu = new d.StringSelectMenuBuilder().setCustomId('open').setPlaceholder('Kies een tickettype')
      .addOptions(c.types.map((t, k) => ({ label: t, value: String(k) })));
    await i.channel.send({ embeds: [embed('🎫 Tickets', 'Kies hieronder waar je hulp bij nodig hebt.')], components: [row(menu)] });
    return reply(i, '✅ Paneel geplaatst.');
  }
}

// ---------- events ----------
client.once('clientReady', async () => {
  await client.application.commands.set(commands);
  console.log(`Ingelogd als ${client.user.tag}`);
});

client.on('interactionCreate', async i => {
  try {
    if (i.isChatInputCommand()) await onCommand(i);
    else if (i.isMessageComponent() || i.isModalSubmit()) await onComponent(i);
  } catch (e) {
    console.error(e);
    const msg = { content: '❌ Dat lukte niet. Controleer de rechten en rolvolgorde van de bot.', flags: EPH };
    await (i.deferred || i.replied ? i.followUp(msg) : i.reply(msg)).catch(() => {});
  }
});

client.on('guildMemberAdd', async m => {
  const c = cfg(m.guild.id);
  const text = (c.welcomeText || 'Welkom {user} bij {server}!')
    .replaceAll('{user}', `${m}`).replaceAll('{server}', m.guild.name).replaceAll('{count}', m.guild.memberCount);
  await m.guild.channels.cache.get(c.welcomeChannel)?.send({ content: `${m}`, embeds: [embed('👋 Welkom', text).setThumbnail(m.user.displayAvatarURL())] }).catch(() => {});
  await log(m.guild, 'Lid gejoind', `${m} (${m.user.tag})`);
});
client.on('guildMemberRemove', m => log(m.guild, 'Lid vertrokken', `${m.user.tag}`));
client.on('messageDelete', m => {
  if (m.guild && !m.author?.bot && m.content && isPremium(m.guild.id)) log(m.guild, 'Bericht verwijderd', `${m.author} in ${m.channel}:\n${m.content}`);
});
client.on('messageUpdate', (old, m) => {
  if (m.guild && !m.author?.bot && old.content && old.content !== m.content && isPremium(m.guild.id))
    log(m.guild, 'Bericht bewerkt', `${m.author} in ${m.channel}\n**Voor:** ${old.content}\n**Na:** ${m.content}`);
});

client.login(DISCORD_TOKEN);
