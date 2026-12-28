const d = require('discord.js');
const P = d.PermissionFlagsBits;
const STATUS = { open: '🟡 Wacht op medewerker', bezig: '🔵 In behandeling', klant: '🟠 Wacht op klant', betaling: '🟣 Wacht op betaling', geleverd: '🟢 Geleverd' };
const PRIO = { laag: 'Laag', normaal: 'Normaal', hoog: 'Hoog' };
const row = (...c) => new d.ActionRowBuilder().addComponents(...c);
const btn = (id, label, style = d.ButtonStyle.Secondary) => new d.ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const ts = (ms, s = 'R') => `<t:${Math.floor(ms / 1000)}:${s}>`;
const nr = n => String(n).padStart(4, '0');
const avg = a => (a?.length ? `± ${Math.max(1, Math.round(a.reduce((x, y) => x + y, 0) / a.length / 60000))} min` : 'nog niet bekend');

// "emoji | naam | uitleg" of alleen "naam"
const parse = line => {
  const p = line.split('|').map(x => x.trim()).filter(Boolean);
  const hasEmoji = p.length > 1 && /^(<a?:\w+:\d+>|\p{Extended_Pictographic}\uFE0F?)$/u.test(p[0]);
  const [name, ...rest] = hasEmoji ? p.slice(1) : p;
  return { emoji: hasEmoji ? p[0] : '🎫', name: name.slice(0, 80), info: rest.join(' ').slice(0, 100) || 'Open een ticket' };
};

module.exports = ({ client, cfg, save, embed, log }) => {
  const { card, V2 } = require('./core');
  const EPH = d.MessageFlags.Ephemeral;
  const say = (i, text) => i.reply(card(embed('🎫 Tickets', text), [], EPH));
  const busy = new Set();
  const isStaff = (i, c) => i.memberPermissions?.has(P.ManageGuild) || i.member.roles.cache.has(c.staffRole);

  const panel = guildId => {
    const types = cfg(guildId).types.map(parse);
    const menu = new d.StringSelectMenuBuilder().setCustomId('t:open').setPlaceholder('Open een ticket')
      .addOptions(types.map((t, k) => ({ label: t.name, description: t.info, emoji: d.parseEmoji(t.emoji), value: String(k) })));
    return card(embed('🎫 Tickets', `Kies hieronder waar we je mee kunnen helpen.\n\n${types.map(t => `${t.emoji} **${t.name}**\n-# ${t.info}`).join('\n')}`), [row(menu)]);
  };

  const ticketCard = t => card(embed(`${t.type} · #${nr(t.nr)}`,
    `Welkom <@${t.u}>, we helpen je zo snel mogelijk.\n\n**Onderwerp**\n> ${t.subject}\n**Uitleg**\n> ${t.text.replace(/\n/g, '\n> ')}\n\n${STATUS[t.status]} • Prioriteit: **${PRIO[t.prio]}**\n-# ${t.claim ? `Behandeld door <@${t.claim}>` : 'Nog niet geclaimd'} • Geopend ${ts(t.opened)}`),
  [row(btn('t:claim', t.claim ? 'Claim vrijgeven' : 'Claimen', d.ButtonStyle.Success), btn('t:close', 'Sluiten', d.ButtonStyle.Danger)),
    row(new d.StringSelectMenuBuilder().setCustomId('t:menu').setPlaceholder('Behandelmenu (team)').addOptions([
      ...Object.entries(STATUS).map(([k, label]) => ({ value: `status-${k}`, label })),
      ...Object.entries(PRIO).map(([k, label]) => ({ value: `prio-${k}`, label: `Prioriteit: ${label}` })),
      { value: 'add', label: '➕ Lid toevoegen' }, { value: 'call', label: '📣 Klant oproepen' }, { value: 'script', label: '📄 Transcript maken' }]))]);

  const modal = (id, title, fields) => new d.ModalBuilder().setCustomId(id).setTitle(title.slice(0, 45)).addComponents(
    fields.map(([key, label, long, required = true]) => row(new d.TextInputBuilder().setCustomId(key).setLabel(label)
      .setStyle(long ? d.TextInputStyle.Paragraph : d.TextInputStyle.Short).setMaxLength(long ? 800 : 100).setRequired(required))));

  async function transcript(ch) {
    const all = [];
    let before;
    while (all.length < 1000) {
      const part = await ch.messages.fetch({ limit: 100, before });
      all.push(...part.values());
      if (part.size < 100) break;
      before = part.last().id;
    }
    const text = c => [c.content, ...(c.components || []).map(text)].filter(Boolean).join('\n');
    const lines = all.reverse().map(m => `[${m.createdAt.toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam' })}] ${m.author.tag}: ${[m.content, ...m.components.map(x => text(x.toJSON())), ...m.attachments.map(a => a.url)].filter(Boolean).join('\n')}`);
    return Buffer.from(lines.join('\n') || 'Leeg');
  }
  const withFile = (title, body, data, rows = []) => {
    const msg = card(embed(title, body), rows);
    msg.components[0].addFileComponents(new d.FileBuilder().setURL('attachment://transcript.txt'));
    return { ...msg, files: [new d.AttachmentBuilder(data, { name: 'transcript.txt' })] };
  };

  async function close(i, c, t, reason) {
    if (busy.has(i.channelId)) return say(i, 'Dit ticket wordt al gesloten.');
    busy.add(i.channelId);
    try {
      await say(i, 'Ticket wordt gesloten…');
      const data = await transcript(i.channel);
      const info = `**Ticket:** #${nr(t.nr)} (${t.type})\n**Klant:** <@${t.u}>\n**Behandeld door:** ${t.claim ? `<@${t.claim}>` : 'niemand'}\n**Gesloten door:** ${i.user}\n**Reden:** ${reason || 'geen'}\n**Geopend:** ${ts(t.opened, 'f')}`;
      await i.guild.channels.cache.get(c.logChannel)?.send(withFile('📕 Ticket gesloten', info, data)).catch(() => {});
      const stars = row(...[1, 2, 3, 4, 5].map(s => btn(`t:rate:${i.guildId}:${t.nr}:${s}`, `${s} ⭐`)));
      const user = await client.users.fetch(t.u).catch(() => null);
      await user?.send(withFile(`Je ticket in ${i.guild.name} is gesloten`, `${info}\n\nHoe was je ervaring?`, data, [stars])).catch(() => {});
      ((c.times ??= {}).close ??= []).push(Date.now() - t.opened);
      c.times.close = c.times.close.slice(-25);
      delete c.tickets[i.channelId]; save();
      await i.channel.delete();
    } finally { busy.delete(i.channelId); }
  }

  async function component(i) {
    const [, action, a, b, score] = i.customId.split(':');

    if (action === 'rate') return i.showModal(modal(`t:review:${a}:${b}:${score}`, `${score} van 5 sterren`, [['why', 'Waarom dit cijfer?', true]]));
    if (action === 'review') {
      const c = cfg(a), guild = client.guilds.cache.get(a);
      c.rated ??= [];
      if (c.rated.includes(Number(b))) return say(i, 'Je hebt al een review gegeven.');
      c.rated.push(Number(b)); save();
      if (guild) await guild.channels.cache.get(c.logChannel)?.send(card(embed('⭐ Nieuwe review', `${'⭐'.repeat(Number(score))}\n**Ticket:** #${nr(b)}\n**Door:** ${i.user}\n> ${i.fields.getTextInputValue('why').replace(/\n/g, '\n> ')}`))).catch(() => {});
      return say(i, 'Bedankt voor je review!');
    }

    const { guild } = i, c = cfg(guild.id);

    if (action === 'open') {
      const type = c.types[Number(i.values[0])];
      if (!type) return say(i, 'Dit paneel is verouderd, plaats een nieuw paneel.');
      await i.showModal(modal(`t:create:${i.values[0]}`, parse(type).name, [['subject', 'Waar gaat het over?'], ['text', 'Leg het uit', true]]));
      return i.message.edit(panel(guild.id)).catch(() => {});
    }
    if (action === 'create') {
      if (!c.category || !c.staffRole) return say(i, 'Tickets zijn nog niet goed ingesteld.');
      const key = guild.id + i.user.id;
      if (busy.has(key) || Object.entries(c.tickets).some(([id, t]) => t.u === i.user.id && guild.channels.cache.has(id))) return say(i, 'Je hebt al een open ticket.');
      busy.add(key);
      try {
        await i.deferReply({ flags: EPH });
        const see = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles];
        const ch = await guild.channels.create({
          name: `ticket-${nr(++c.count)}-${i.user.username}`.slice(0, 90), parent: c.category,
          permissionOverwrites: [{ id: guild.id, deny: [P.ViewChannel] }, { id: i.user.id, allow: see }, { id: c.staffRole, allow: see },
            { id: client.user.id, allow: [...see, P.ManageChannels] }],
        });
        const t = { u: i.user.id, nr: c.count, type: parse(c.types[Number(a)] || 'Ticket').name, subject: i.fields.getTextInputValue('subject'),
          text: i.fields.getTextInputValue('text'), claim: null, prio: 'normaal', status: 'open', opened: Date.now() };
        const msg = await ch.send({ ...ticketCard(t), allowedMentions: { users: [t.u], roles: [c.staffRole] } });
        t.msg = msg.id; c.tickets[ch.id] = t; save();
        await log(guild, 'Ticket geopend', `${i.user} → ${ch} (${t.type})`);
        return i.editReply(card(embed('🎫 Tickets', `✅ Je ticket: ${ch}`)));
      } finally { busy.delete(key); }
    }
    if (action === 'overview') {
      if (!isStaff(i, c)) return say(i, 'Alleen voor het team.');
      const open = Object.entries(c.tickets);
      return say(i, `**Open:** ${open.length} • **Niet geclaimd:** ${open.filter(([, t]) => !t.claim).length} • **Totaal:** ${c.count}\n**Reactietijd:** ${avg(c.times?.claim)}\n**Afgehandeld in:** ${avg(c.times?.close)}\n\n${open.slice(0, 15).map(([id, t]) => `<#${id}> • ${STATUS[t.status]} • ${PRIO[t.prio]}`).join('\n') || 'Geen open tickets.'}`);
    }

    const t = c.tickets[i.channelId];
    if (!t?.nr) return say(i, 'Dit ticket is niet (meer) bekend.');
    const staff = isStaff(i, c);
    if (action === 'close' || action === 'closed') {
      if (!staff && i.user.id !== t.u) return say(i, 'Dat mag alleen staff of de maker.');
      if (action === 'close') return i.showModal(modal('t:closed', 'Ticket sluiten', [['reason', 'Reden (niet verplicht)', true, false]]));
      return close(i, c, t, i.fields.getTextInputValue('reason'));
    }
    if (!staff) return say(i, 'Alleen voor het team.');

    if (action === 'claim') {
      t.claim = t.claim ? null : i.user.id;
      t.status = t.claim ? 'bezig' : 'open';
      if (t.claim && !t.timed) { t.timed = true; ((c.times ??= {}).claim ??= []).push(Date.now() - t.opened); c.times.claim = c.times.claim.slice(-25); }
      save();
      return i.update(ticketCard(t));
    }
    if (action === 'member') {
      await i.channel.permissionOverwrites.edit(i.values[0], { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
      return say(i, `✅ <@${i.values[0]}> toegevoegd.`);
    }
    const [what, value] = i.values[0].split('-');
    if (what === 'status' || what === 'prio') {
      t[what] = value; save();
      return i.update(ticketCard(t));
    }
    await i.update(ticketCard(t)); // menu resetten
    if (what === 'add') return i.followUp(card(embed('➕ Lid toevoegen', 'Wie wil je toevoegen?'), [row(new d.UserSelectMenuBuilder().setCustomId('t:member'))], EPH));
    if (what === 'call') {
      t.status = 'klant'; save();
      return i.channel.send({ ...card(embed('📣 Oproep', `<@${t.u}>, het team wacht op je reactie.`)), allowedMentions: { users: [t.u] } });
    }
    if (what === 'script') return i.followUp({ files: [new d.AttachmentBuilder(await transcript(i.channel), { name: 'transcript.txt' })], flags: EPH });
  }

  return { panel, component };
};
