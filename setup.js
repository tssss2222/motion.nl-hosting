const d = require('discord.js');
const core = require('./core');
const { cfg, save, isPremium, embed, card, V2, EPH, row, btn, reply, done, log } = core;

module.exports = ctx => {
const { community, tickets, toggle, enabled } = ctx;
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
      row(btn('edit:types', '✏️ Types aanpassen'), btn('panel', '📨 Paneel plaatsen', d.ButtonStyle.Success), btn('t:overview', '📊 Overzicht'))];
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
    ({ e, comps } = community.page(guildId, page));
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

function modal(id, title, value) {
  return new d.ModalBuilder().setCustomId(id).setTitle(title).addComponents(row(
    new d.TextInputBuilder().setCustomId('v').setLabel(title).setStyle(d.TextInputStyle.Paragraph).setValue(value).setMaxLength(1000).setRequired(true)));
}


const command = i => i.reply({ ...setupView(i.guildId), flags: V2 | EPH });
async function component(i) {
  const [kind, a] = i.customId.split(':');
  const { guild } = i;
  if (!guild) return;
  const c = cfg(guild.id);
  if (!i.memberPermissions.has(d.PermissionFlagsBits.ManageGuild)) return reply(i, 'Alleen voor beheerders.');

  if (kind === 'page') return i.update(setupView(guild.id, i.values[0]));
  if (kind === 'set') {
    c[a] = i.values[0]; save();
    return i.update(setupView(guild.id, { welcomeChannel: 'welkom', logChannel: 'logs', autoRole: 'extra', leaveChannel: 'extra', suggestChannel: 'extra' }[a] || 'tickets'));
  }
  if (kind === 'cmds') { c.enabled = i.values; save(); await i.update(setupView(guild.id, 'commands')); return ctx.sync(guild); }
  if (kind === 'done') {
    if (!c.logChannel || !c.staffRole) return reply(i, 'Kies eerst een **logkanaal** en een **staffrol**.');
    c.setupDone = true; save();
    await i.update(setupView(guild.id));
    return ctx.sync(guild);
  }
  if (kind === 'edit') {
    if (a === 'nick' || a === 'bio') return i.showModal(modal(`save:${a}`, a === 'nick' ? 'Nieuwe naam' : 'Nieuwe bio', a === 'nick' ? guild.members.me.displayName : 'Mijn bio'));
    return i.showModal(a === 'welcome'
      ? modal('save:welcome', 'Tekst: {user} {server} {count}', c.welcomeText || 'Welkom {user} bij {server}!')
      : modal('save:types', 'Per regel: emoji | naam | uitleg', c.types.join('\n')));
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
      const types = v.split('\n').map(s => s.trim().slice(0, 150)).filter(Boolean).slice(0, isPremium(guild.id) ? 10 : 2);
      if (types.length) c.types = types;
    }
    save();
    return i.update(setupView(guild.id, a === 'welcome' ? 'welkom' : 'tickets'));
  }
  if (kind === 'panel') {
    await i.channel.send(tickets.panel(guild.id));
    return reply(i, '✅ Paneel geplaatst.');
  }
}

return { view: setupView, command, component };
};
