const d = require('discord.js');
const P = d.PermissionFlagsBits, EPH = d.MessageFlags.Ephemeral;
const row = (...c) => new d.ActionRowBuilder().addComponents(...c);
const btn = (id, label, style = d.ButtonStyle.Secondary) => new d.ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const level = xp => Math.floor(Math.sqrt(xp / 100));
const DANGER = [P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.BanMembers, P.KickMembers, P.ManageMessages, P.ModerateMembers, P.ManageWebhooks, P.MentionEveryone];
const safeRole = r => r && r.editable && !r.managed && r.id !== r.guild.id && !r.permissions.any(DANGER);

const cmd = (n, t, perm) => {
  const c = new d.SlashCommandBuilder().setName(n).setDescription(t).setContexts(0);
  if (perm) c.setDefaultMemberPermissions(perm);
  return c;
};
const commands = [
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

const HELP = {
  start: ['🚀 Beginnen', '**1.** Typ `/setup` en stel kanalen en rollen in.\n**2.** Zet de rol van de bot boven de rollen die hij moet geven.\n**3.** Plaats je ticketpaneel.\n**4.** Pas naam en uiterlijk aan met `/set-bot`.'],
  tickets: ['🎫 Tickets', 'Kies in `/setup` → **Tickets** een categorie en staffrol, pas de types aan en klik **Paneel plaatsen**. Leden kiezen een type en krijgen een privékanaal.'],
  mod: ['🛡️ Moderatie', '`/ban` `/kick` `/timeout` `/warn` `/warnings` `/clear`\n\n**Automod** staat in `/setup`: blokkeer uitnodigingen, links, hoofdletters of spam. Staff wordt overgeslagen.'],
  fun: ['🎉 Community', '`/giveaway` prijzen weggeven\n`/idee` ideeën met stemknoppen\n`/rank` en `/leaderboard` levels door te chatten'],
  tools: ['🧰 Handig', '`/embed` eigen berichten\n`/rolknop` leden kiezen zelf een rol\n`/serverinfo` en `/userinfo`'],
  premium: ['⭐ Premium', 'Eigen pfp, banner en bio, 10 tickettypes en logs van verwijderde en bewerkte berichten. Zie `/premium`.'],
};

// kaart met menu's en knoppen ín het kader
const V2 = d.MessageFlags.IsComponentsV2;
const card = (e, rows = [], flags = 0) => {
  const { title, description, fields = [], color } = e.data;
  const text = [`## ${title}`, description, ...fields.map(f => `**${f.name}**  ${f.value}`)].filter(Boolean).join('\n');
  const box = new d.ContainerBuilder().setAccentColor(color).addTextDisplayComponents(new d.TextDisplayBuilder().setContent(text));
  if (rows.length) box.addSeparatorComponents(new d.SeparatorBuilder()).addActionRowComponents(...rows);
  box.addTextDisplayComponents(new d.TextDisplayBuilder().setContent('-# Motion Hosting'));
  return { components: [box], flags: flags | V2, allowedMentions: { parse: [] } };
};

module.exports = ({ client, cfg, save, embed, view }) => {
  const say = (i, text) => i.reply(card(embed('Motion Hosting', text), [], EPH));
  const help = (key, flags) => card(embed(HELP[key][0], HELP[key][1]), [row(new d.StringSelectMenuBuilder().setCustomId('xhelp').setPlaceholder('📖 Kies een onderwerp')
      .addOptions(Object.entries(HELP).map(([value, [label]]) => ({ value, label, default: value === key }))))], flags);

  function page(guildId, name) {
    const c = cfg(guildId), am = (c.automod ??= {});
    if (name === 'automod') {
      const t = (k, label) => btn(`xam:${k}`, `${am[k] ? '🟢' : '🔴'} ${label}`);
      return { e: embed('🛡️ Automod', 'Klik om aan of uit te zetten. 🟢 = aan.\n\n**Uitnodigingen:** Discord-invites\n**Links:** alle websites\n**Caps:** berichten in hoofdletters\n**Spam:** 6 berichten in 5 seconden (1 min timeout)'),
        comps: [row(t('invites', 'Uitnodigingen'), t('links', 'Links'), t('caps', 'Caps'), t('spam', 'Spam'))] };
    }
    const show = (id, sign = '#') => (id ? `<${sign}${id}>` : '`Niet ingesteld`');
    const chan = (id, ph) => row(new d.ChannelSelectMenuBuilder().setCustomId(id).setPlaceholder(ph).setChannelTypes(d.ChannelType.GuildText));
    return { e: embed('✨ Extra', `> **Autorol:** ${show(c.autoRole, '@&')}\n> **Vertrekkanaal:** ${show(c.leaveChannel)}\n> **Ideeënkanaal:** ${show(c.suggestChannel)}`),
      comps: [row(new d.RoleSelectMenuBuilder().setCustomId('set:autoRole').setPlaceholder('Rol voor nieuwe leden')),
        chan('set:leaveChannel', 'Vertrekkanaal'), chan('set:suggestChannel', 'Ideeënkanaal')] };
  }

  async function command(i) {
    const { commandName: n, guild, options: o } = i, c = cfg(guild.id);
    c.xp ??= {};
    if (n === 'help') return i.reply(help('start', EPH));
    if (n === 'rank') {
      const xp = c.xp[i.user.id] || 0, l = level(xp);
      const p = Math.floor((xp - l * l * 100) / ((2 * l + 1) * 100) * 10);
      return say(i, `**Level ${l}** • ${xp} XP\n${'🟦'.repeat(p)}${'⬛'.repeat(10 - p)}`);
    }
    if (n === 'leaderboard') {
      const top = Object.entries(c.xp).sort((a, b) => b[1] - a[1]).slice(0, 10);
      return say(i, top.map(([u, xp], k) => `**${k + 1}.** <@${u}> • level ${level(xp)} (${xp} XP)`).join('\n') || 'Nog niemand.');
    }
    if (n === 'serverinfo') return say(i, `**${d.escapeMarkdown(guild.name)}**\n👑 <@${guild.ownerId}>\n👥 ${guild.memberCount} leden\n📅 Gemaakt <t:${Math.floor(guild.createdTimestamp / 1000)}:D>`);
    if (n === 'userinfo') {
      const u = o.getUser('lid') || i.user, m = await guild.members.fetch(u.id).catch(() => null);
      return say(i, `${u}\n📅 Account: <t:${Math.floor(u.createdTimestamp / 1000)}:D>\n📥 Gejoind: ${m ? `<t:${Math.floor(m.joinedTimestamp / 1000)}:D>` : 'niet in server'}`);
    }
    if (n === 'idee') {
      const ch = guild.channels.cache.get(c.suggestChannel);
      if (!ch) return say(i, 'Er is nog geen ideeënkanaal ingesteld.');
      await ch.send({ embeds: [embed('💡 Nieuw idee', `${o.getString('tekst')}\n\nVan ${i.user}`)], components: [row(btn('xvote:up', '👍 0'), btn('xvote:down', '👎 0'))], allowedMentions: { parse: [] } });
      return say(i, '✅ Je idee is geplaatst.');
    }
    if (n === 'giveaway') {
      const prize = o.getString('prijs'), winners = o.getInteger('winnaars') || 1;
      const end = Date.now() + o.getInteger('minuten') * 60000;
      const msg = await i.channel.send({ embeds: [embed('🎉 Giveaway', `**${prize}**\n\nWinnaars: ${winners}\nEindigt <t:${Math.floor(end / 1000)}:R>`)], components: [row(btn('xgw', '🎉 Meedoen', d.ButtonStyle.Primary))], allowedMentions: { parse: [] } });
      (c.giveaways ??= {})[msg.id] = { channel: i.channelId, prize, winners, end, users: [] }; save();
      return say(i, '✅ Giveaway gestart.');
    }
    if (n === 'rolknop') {
      const r = guild.roles.cache.get(o.getRole('rol').id);
      if (!safeRole(r) || (i.user.id !== guild.ownerId && r.comparePositionTo(i.member.roles.highest) >= 0))
        return say(i, 'Die rol kan niet: te hoog, beheerd of met staffrechten.');
      await i.channel.send({ embeds: [embed('🎭 Kies je rol', o.getString('tekst') || `Klik om ${r} te krijgen of te verwijderen.`)], components: [row(btn(`xrole:${r.id}`, r.name.slice(0, 80), d.ButtonStyle.Primary))], allowedMentions: { parse: [] } });
      return say(i, '✅ Geplaatst.');
    }
    if (n === 'embed') {
      const input = (id, label, style, max) => row(new d.TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setMaxLength(max));
      return i.showModal(new d.ModalBuilder().setCustomId('xembed').setTitle('Embed maken').addComponents(
        input('t', 'Titel', d.TextInputStyle.Short, 200), input('b', 'Tekst', d.TextInputStyle.Paragraph, 3500)));
    }
  }

  async function component(i) {
    const [kind, a] = i.customId.split(':'), { guild } = i, c = cfg(guild.id);
    if (kind === 'xhelp') return i.update(help(i.values[0]));
    if (kind === 'xam') {
      if (!i.memberPermissions.has(P.ManageGuild)) return say(i, 'Alleen voor beheerders.');
      (c.automod ??= {})[a] = !c.automod[a]; save();
      return i.update(view(guild.id, 'automod'));
    }
    if (kind === 'xvote') {
      const votes = ((c.votes ??= {})[i.message.id] ??= {});
      votes[i.user.id] = a; save();
      const count = v => Object.values(votes).filter(x => x === v).length;
      return i.update({ components: [row(btn('xvote:up', `👍 ${count('up')}`), btn('xvote:down', `👎 ${count('down')}`))] });
    }
    if (kind === 'xgw') {
      const g = c.giveaways?.[i.message.id];
      if (!g) return say(i, 'Deze giveaway is afgelopen.');
      if (g.users.includes(i.user.id)) return say(i, 'Je doet al mee!');
      g.users.push(i.user.id); save();
      return say(i, `✅ Je doet mee! (${g.users.length} deelnemers)`);
    }
    if (kind === 'xrole') {
      const r = guild.roles.cache.get(a);
      if (!safeRole(r)) return say(i, 'Deze rol kan ik niet geven.');
      const has = i.member.roles.cache.has(r.id);
      await i.member.roles[has ? 'remove' : 'add'](r);
      return say(i, has ? `➖ ${r} verwijderd.` : `➕ ${r} gekregen.`);
    }
    if (kind === 'xembed') {
      if (!i.memberPermissions.has(P.ManageMessages)) return say(i, 'Geen rechten.');
      await i.channel.send({ embeds: [embed(i.fields.getTextInputValue('t'), i.fields.getTextInputValue('b'))], allowedMentions: { parse: [] } });
      return say(i, '✅ Geplaatst.');
    }
  }

  const recent = new Map(), xpTime = new Map();
  client.on('messageCreate', async m => {
    if (!m.guild || m.author.bot || !m.member) return;
    const c = cfg(m.guild.id), am = c.automod || {}, key = m.guild.id + m.author.id, now = Date.now();
    if (!m.member.permissions.has(P.ManageMessages)) {
      const times = [...(recent.get(key) || []).filter(t => now - t < 5000), now];
      recent.set(key, times);
      const letters = m.content.replace(/[^a-z]/gi, '');
      const why = am.invites && /(discord\.gg|discord(app)?\.com\/invite)\//i.test(m.content) ? 'geen uitnodigingen'
        : am.links && /https?:\/\//i.test(m.content) ? 'geen links'
        : am.caps && letters.length > 12 && letters === letters.toUpperCase() ? 'niet alles in hoofdletters'
        : am.spam && times.length >= 6 ? 'niet spammen' : null;
      if (why) {
        await m.delete().catch(() => {});
        if (why === 'niet spammen') await m.member.timeout(60000, 'Spam').catch(() => {});
        const warn = await m.channel.send(`${m.author}, ${why}.`).catch(() => null);
        if (warn) setTimeout(() => warn.delete().catch(() => {}), 5000);
        return;
      }
    }
    if (now - (xpTime.get(key) || 0) < 60000) return;
    xpTime.set(key, now);
    c.xp ??= {};
    const before = level(c.xp[m.author.id] || 0);
    c.xp[m.author.id] = (c.xp[m.author.id] || 0) + 15 + Math.floor(Math.random() * 11); save();
    if (level(c.xp[m.author.id]) > before) m.channel.send(`🎊 ${m.author} is nu **level ${before + 1}**!`).catch(() => {});
  });

  client.on('guildMemberAdd', m => {
    const r = m.guild.roles.cache.get(cfg(m.guild.id).autoRole);
    if (safeRole(r)) m.roles.add(r).catch(() => {});
  });
  client.on('guildMemberRemove', m => {
    m.guild.channels.cache.get(cfg(m.guild.id).leaveChannel)?.send({ embeds: [embed('👋 Tot ziens', `**${d.escapeMarkdown(m.user.tag)}** heeft de server verlaten.`)] }).catch(() => {});
  });

  setInterval(async () => {
    for (const g of client.guilds.cache.values()) {
      for (const [id, gw] of Object.entries(cfg(g.id).giveaways || {})) {
        if (gw.end > Date.now()) continue;
        delete cfg(g.id).giveaways[id]; save();
        const pool = [...gw.users], won = [];
        while (pool.length && won.length < gw.winners) won.push(`<@${pool.splice(Math.floor(Math.random() * pool.length), 1)[0]}>`);
        const ch = g.channels.cache.get(gw.channel);
        await ch?.send({ content: won.join(' ') || undefined, embeds: [embed('🏆 Giveaway afgelopen', `**${gw.prize}**\n${won.length ? `Gewonnen door ${won.join(', ')}` : 'Niemand deed mee.'}`)] }).catch(() => {});
      }
    }
  }, 15000);

  return { page, command, component, names: new Set(commands.map(c => c.name)) };
};
module.exports.commands = commands;
module.exports.card = card;
module.exports.V2 = V2;
