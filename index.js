require('dotenv').config();
const fs = require('fs');
const d = require('discord.js');

const { DISCORD_TOKEN, OWNER_ID, TIKKIE_LINK, PREMIUM_PRICE = '€5' } = process.env;
if (!DISCORD_TOKEN || !OWNER_ID || !TIKKIE_LINK) throw new Error('Vul DISCORD_TOKEN, OWNER_ID en TIKKIE_LINK in');

// ---------- opslag ----------
const FILE = './data.json';
const db = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db)); fs.renameSync(FILE + '.tmp', FILE); };
const cfg = id => (db[id] ??= { types: ['Vragen', 'Support'], tickets: {}, warns: {}, premiumUntil: 0, count: 0 });
const isPremium = id => cfg(id).premiumUntil > Date.now();

const client = new d.Client({
  intents: ['Guilds', 'GuildMembers', 'GuildMessages', 'MessageContent', 'DirectMessages'],
  partials: [d.Partials.Channel],
  allowedMentions: { parse: ['users'] },
});

// ---------- helpers ----------
const EPH = d.MessageFlags.Ephemeral;
const embed = (title, text, color = 0x5865f2) => {
  const e = new d.EmbedBuilder().setTitle(title).setColor(color).setFooter({ text: 'Motion Hosting' }).setTimestamp();
  if (text) e.setDescription(text);
  return e;
};
const reply = (i, text) => i.reply(card(embed('Motion Hosting', text), [], EPH));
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

const makeExtra = require('./extra');
const { card, V2 } = makeExtra;
const extra = makeExtra({ client, cfg, save, embed, view: (g, p) => setupView(g, p) });

const FREE = ['setup', 'help', 'premium', 'betaalbewijs']; // werken altijd
const toggle = () => [...commands, ...makeExtra.commands].map(c => c.name).filter(n => !FREE.includes(n));
const enabled = c => c.enabled ?? toggle();

// ---------- setup menu ----------
function setupView(guildId, page = 'home') {
  const c = cfg(guildId);
  const ch = id => (id ? `<#${id}>` : '`Niet ingesteld`');
  const role = c.staffRole ? `<@&${c.staffRole}>` : '`Niet ingesteld`';
  const chan = (id, ph, type) => row(new d.ChannelSelectMenuBuilder().setCustomId(id).setPlaceholder(ph).setChannelTypes(type));
  const nav = row(new d.StringSelectMenuBuilder().setCustomId('page').setPlaceholder('📂 Kies een onderdeel').addOptions(
    [['home', '🏠', 'Overzicht'], ['welkom', '👋', 'Welkom'], ['tickets', '🎫', 'Tickets'], ['logs', '📜', 'Logs'], ['automod', '🛡️', 'Automod'], ['extra', '✨', 'Extra'], ['commands', '⌨️', 'Commands'], ['look', '🎨', 'Uiterlijk']]
      .map(([value, emoji, label]) => ({ value, emoji, label, default: value === page }))));
  let e, comps = [];
  if (page === 'welkom') {
    e = embed('👋 Welkom', `> **Kanaal:** ${ch(c.welcomeChannel)}\n\n**Bericht**\n${c.welcomeText || 'Welkom {user} bij {server}!'}`);
    comps = [chan('set:welcomeChannel', 'Kies het welkomkanaal', d.ChannelType.GuildText), row(btn('edit:welcome', '✏️ Tekst aanpassen'))];
  } else if (page === 'tickets') {
    e = embed('🎫 Tickets', `> **Categorie:** ${ch(c.category)}\n> **Staffrol:** ${role}\n\n**Types**\n${c.types.map(t => `• ${t}`).join('\n')}`);
    comps = [chan('set:category', 'Kies de ticketcategorie', d.ChannelType.GuildCategory),
      row(new d.RoleSelectMenuBuilder().setCustomId('set:staffRole').setPlaceholder('Kies de staffrol')),
      row(btn('edit:types', '✏️ Types aanpassen'), btn('panel', '📨 Paneel plaatsen', d.ButtonStyle.Success))];
  } else if (page === 'logs') {
    e = embed('📜 Logs', `> **Kanaal:** ${ch(c.logChannel)}\n\nJoins, moderatie en tickets.\n⭐ Premium: ook verwijderde en bewerkte berichten.`);
    comps = [chan('set:logChannel', 'Kies het logkanaal', d.ChannelType.GuildText)];
  } else if (page === 'commands') {
    const on = enabled(c);
    e = embed('⌨️ Commands', `Kies welke commands in deze server werken.\n\n${on.map(n => `\`/${n}\``).join(' ') || 'Alles staat uit.'}`);
    comps = [row(new d.StringSelectMenuBuilder().setCustomId('cmds').setPlaceholder('Vink aan wat aan moet').setMinValues(0).setMaxValues(toggle().length)
      .addOptions(toggle().map(n => ({ label: `/${n}`, value: n, default: on.includes(n) }))))];
  } else if (page === 'look') {
    e = embed('🎨 Uiterlijk', 'Pas de naam en bio van de bot in deze server aan.\nBio is ⭐ premium. Pfp en banner upload je met `/set-bot`.');
    comps = [row(btn('edit:nick', '✏️ Naam'), btn('edit:bio', '📝 Bio'))];
  } else if (page === 'automod' || page === 'extra') {
    ({ e, comps } = extra.page(guildId, page));
  } else {
    const ok = v => (v ? '🟢' : '🔴');
    e = embed('⚙️ Setup', c.setupDone ? '✅ Setup is klaar, je commands werken.' : '**Stap 1** Kies een logkanaal (Logs)\n**Stap 2** Kies een staffrol (Tickets)\n**Stap 3** Kies je commands (Commands)\n**Stap 4** Klik op Setup afronden').addFields(
      { name: '👋 Welkom', value: ok(c.welcomeChannel), inline: true },
      { name: '🎫 Tickets', value: ok(c.category && c.staffRole), inline: true },
      { name: '📜 Logs', value: ok(c.logChannel), inline: true },
      { name: '⭐ Premium', value: isPremium(guildId) ? `Tot <t:${Math.floor(c.premiumUntil / 1000)}:D>` : 'Niet actief' });
    if (!c.setupDone) comps = [row(btn('done', '✅ Setup afronden', d.ButtonStyle.Success))];
  }
  return card(e, [...comps, nav]);
}

// ---------- eigenaar-commands (privéchat) ----------
async function onOwnerDM(m) {
  const [name, id, days] = m.content.trim().split(/\s+/);
  const guilds = [...client.guilds.cache.values()].sort((a, b) => b.memberCount - a.memberCount);
  const send = (title, text) => m.reply({ embeds: [embed(title, text)], allowedMentions: { parse: [] } });
  const g = client.guilds.cache.get(id);

  if (name === '.stats') {
    const up = Math.floor((Date.now() - client.uptime) / 1000);
    return m.reply({ embeds: [embed('📊 Statistieken').addFields(
      { name: '🌐 Servers', value: `${guilds.length}`, inline: true },
      { name: '👥 Leden', value: `${guilds.reduce((t, x) => t + x.memberCount, 0)}`, inline: true },
      { name: '⭐ Premium', value: `${guilds.filter(x => isPremium(x.id)).length}`, inline: true },
      { name: '🎫 Open tickets', value: `${guilds.reduce((t, x) => t + Object.keys(cfg(x.id).tickets).length, 0)}`, inline: true },
      { name: '🏓 Ping', value: `${client.ws.ping} ms`, inline: true },
      { name: '⏱️ Online sinds', value: `<t:${up}:R>`, inline: true },
      { name: '💾 Geheugen', value: `${Math.round(process.memoryUsage().rss / 1048576)} MB`, inline: true })] });
  }
  if (name === '.servers') {
    const pages = Math.max(1, Math.ceil(guilds.length / 10));
    const p = Math.min(pages, Math.max(1, parseInt(id) || 1));
    const list = guilds.slice((p - 1) * 10, p * 10)
      .map(x => `${isPremium(x.id) ? '⭐' : '▫️'} **${d.escapeMarkdown(x.name)}** • ${x.memberCount} leden\n\`${x.id}\``).join('\n');
    return send(`🌐 Servers (${p}/${pages})`, list || 'Nog geen servers.');
  }
  if (['.server', '.premium', '.leave'].includes(name) && !g) return send('❌ Niet gevonden', 'Gebruik een ID uit `.servers`.');
  if (name === '.server') {
    const c = cfg(g.id);
    return send(`🔎 ${g.name}`, [`**Eigenaar:** <@${g.ownerId}> (\`${g.ownerId}\`)`, `**Leden:** ${g.memberCount}`,
      `**Toegevoegd:** <t:${Math.floor(g.joinedTimestamp / 1000)}:D>`, `**Tickets:** ${c.count} totaal, ${Object.keys(c.tickets).length} open`,
      `**Premium:** ${isPremium(g.id) ? `tot <t:${Math.floor(c.premiumUntil / 1000)}:D>` : 'nee'}`].join('\n'));
  }
  if (name === '.premium') {
    const n = Number(days);
    if (!Number.isInteger(n) || n < 0 || n > 3650) return send('❓ Gebruik', '`.premium <serverID> <dagen>` (0 = uitzetten)');
    cfg(g.id).premiumUntil = n ? Date.now() + n * 864e5 : 0; save();
    return send('⭐ Premium', `**${g.name}**: ${n ? `${n} dagen vanaf nu` : 'uitgezet'}`);
  }
  if (name === '.leave') { await g.leave(); return send('👋 Verlaten', g.name); }
  return send('🛠️ Eigenaar-menu', '`.stats` cijfers\n`.servers [pagina]` alle servers\n`.server <ID>` details\n`.premium <ID> <dagen>` premium geven of uitzetten\n`.leave <ID>` server verlaten');
}

const notify = async (title, g) => {
  const owner = await client.users.fetch(OWNER_ID).catch(() => null);
  await owner?.send({ embeds: [embed(title, `**${d.escapeMarkdown(g.name)}** • ${g.memberCount} leden\n\`${g.id}\``)] }).catch(() => {});
};

function modal(id, title, value) {
  return new d.ModalBuilder().setCustomId(id).setTitle(title).addComponents(row(
    new d.TextInputBuilder().setCustomId('v').setLabel(title).setStyle(d.TextInputStyle.Paragraph).setValue(value).setMaxLength(1000).setRequired(true)));
}

// ---------- slash commands ----------
async function onCommand(i) {
  const { commandName: n, guild, options: o } = i;
  const c = cfg(guild.id);

  if (n === 'setup') return i.reply({ ...setupView(guild.id), flags: V2 | EPH });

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
      await ch.send({ ...card(embed(`🎫 ${type}`, `${i.user}, vertel waar we je mee kunnen helpen.`), [row(btn('close', '🔒 Sluiten', d.ButtonStyle.Danger))]), allowedMentions: { users: [i.user.id] } });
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

  if (kind === 'page') return i.update(setupView(guild.id, i.values[0]));
  if (kind === 'set') {
    c[a] = i.values[0]; save();
    return i.update(setupView(guild.id, { welcomeChannel: 'welkom', logChannel: 'logs', autoRole: 'extra', leaveChannel: 'extra', suggestChannel: 'extra' }[a] || 'tickets'));
  }
  if (kind === 'cmds') { c.enabled = i.values; save(); return i.update(setupView(guild.id, 'commands')); }
  if (kind === 'done') {
    if (!c.logChannel || !c.staffRole) return reply(i, 'Kies eerst een **logkanaal** en een **staffrol**.');
    c.setupDone = true; save();
    return i.update(setupView(guild.id));
  }
  if (kind === 'edit') {
    if (a === 'nick' || a === 'bio') return i.showModal(modal(`save:${a}`, a === 'nick' ? 'Nieuwe naam' : 'Nieuwe bio', a === 'nick' ? guild.members.me.displayName : 'Mijn bio'));
    return i.showModal(a === 'welcome'
      ? modal('save:welcome', 'Tekst: {user} {server} {count}', c.welcomeText || 'Welkom {user} bij {server}!')
      : modal('save:types', 'Eén tickettype per regel', c.types.join('\n')));
  }
  if (kind === 'save') {
    const v = i.fields.getTextInputValue('v');
    if (a === 'nick' || a === 'bio') {
      if (a === 'bio' && !isPremium(guild.id)) return reply(i, 'Bio is ⭐ premium.');
      await guild.members.editMe(a === 'nick' ? { nick: v.trim().slice(0, 32) } : { bio: v.slice(0, 190) });
      return reply(i, '✅ Aangepast.');
    }
    if (a === 'welcome') c.welcomeText = v;
    else {
      const types = v.split('\n').map(s => s.trim().slice(0, 80)).filter(Boolean).slice(0, isPremium(guild.id) ? 10 : 2);
      if (types.length) c.types = types;
    }
    save();
    return i.update(setupView(guild.id, a === 'welcome' ? 'welkom' : 'tickets'));
  }
  if (kind === 'panel') {
    const menu = new d.StringSelectMenuBuilder().setCustomId('open').setPlaceholder('Kies een tickettype')
      .addOptions(c.types.map((t, k) => ({ label: t, value: String(k) })));
    await i.channel.send(card(embed('🎫 Tickets', 'Kies hieronder waar je hulp bij nodig hebt.'), [row(menu)]));
    return reply(i, '✅ Paneel geplaatst.');
  }
}

// ---------- events ----------
client.once('clientReady', async () => {
  await client.application.commands.set([...commands, ...makeExtra.commands]);
  console.log(`Ingelogd als ${client.user.tag}`);
});

client.on('interactionCreate', async i => {
  try {
    if (i.isChatInputCommand() && !FREE.includes(i.commandName)) {
      const c = cfg(i.guildId);
      if (!c.setupDone) return await reply(i, '🔒 Deze server is nog niet ingesteld. Een beheerder moet eerst `/setup` afronden.');
      if (!enabled(c).includes(i.commandName)) return await reply(i, '⛔ Dit command staat uit in deze server.');
    }
    if (i.isChatInputCommand()) await (extra.names.has(i.commandName) ? extra.command(i) : onCommand(i));
    else if (i.isMessageComponent() || i.isModalSubmit()) await (i.customId.startsWith('x') ? extra.component(i) : onComponent(i));
  } catch (e) {
    console.error(e);
    const msg = { content: '❌ Dat lukte niet. Controleer de rechten en rolvolgorde van de bot.', flags: EPH };
    await (i.deferred || i.replied ? i.followUp(msg) : i.reply(msg)).catch(() => {});
  }
});

client.on('messageCreate', m => {
  if (!m.guild && m.author.id === OWNER_ID) onOwnerDM(m).catch(console.error);
});
client.on('guildCreate', g => notify('🎉 Toegevoegd aan server', g));
client.on('guildDelete', g => g.name && notify('📤 Verwijderd uit server', g));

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
