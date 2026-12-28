const d = require('discord.js');
const core = require('./core');
const { cfg, save, isPremium, embed, card, V2, EPH, row, btn, reply, done, log } = core;
const { OWNER_ID } = process.env;

module.exports = client => {
async function onOwnerDM(m) {
  const [name, id, days] = m.content.trim().split(/\s+/);
  const guilds = [...client.guilds.cache.values()].sort((a, b) => b.memberCount - a.memberCount);
  const send = (title, text) => m.reply(card(embed(title, text)));
  const g = client.guilds.cache.get(id);

  if (name === '.stats') {
    const up = Math.floor((Date.now() - client.uptime) / 1000);
    return m.reply(card(embed('📊 Statistieken').addFields(
      { name: '🌐 Servers', value: `${guilds.length}`, inline: true },
      { name: '👥 Leden', value: `${guilds.reduce((t, x) => t + x.memberCount, 0)}`, inline: true },
      { name: '⭐ Premium', value: `${guilds.filter(x => isPremium(x.id)).length}`, inline: true },
      { name: '🎫 Open tickets', value: `${guilds.reduce((t, x) => t + Object.keys(cfg(x.id).tickets).length, 0)}`, inline: true },
      { name: '🏓 Ping', value: `${client.ws.ping} ms`, inline: true },
      { name: '⏱️ Online sinds', value: `<t:${up}:R>`, inline: true },
      { name: '💾 Geheugen', value: `${Math.round(process.memoryUsage().rss / 1048576)} MB`, inline: true })));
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
  await owner?.send(card(embed(title, `**${d.escapeMarkdown(g.name)}** • ${g.memberCount} leden\n\`${g.id}\``))).catch(() => {});
};

client.on('messageCreate', m => {
  if (!m.guild && m.author.id === OWNER_ID) onOwnerDM(m).catch(console.error);
});
client.on('guildCreate', g => notify('🎉 Toegevoegd aan server', g));
client.on('guildDelete', g => g.name && notify('📤 Verwijderd uit server', g));
};
