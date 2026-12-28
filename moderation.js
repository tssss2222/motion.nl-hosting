const d = require('discord.js');
const core = require('./core');
const { cfg, save, isPremium, embed, card, V2, EPH, row, btn, reply, done, log } = core;
const P = d.PermissionFlagsBits;
const recent = new Map();

async function command(i) {
  const { commandName: n, guild, options: o } = i;
  const c = cfg(guild.id);
  if (n === 'clear') {
    await i.deferReply({ flags: EPH });
    const del = await i.channel.bulkDelete(o.getInteger('aantal'), true);
    await log(guild, 'Berichten verwijderd', `${i.user} verwijderde ${del.size} berichten in ${i.channel}`);
    return done(i, `🧹 ${del.size} berichten verwijderd.`);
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

// geeft true terug als het bericht is verwijderd
async function automod(m, c, key, now) {
  const am = c.automod || {};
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
        const warn = await m.channel.send({ ...card(embed('🛡️ Automod', `${m.author}, ${why}.`)), allowedMentions: { users: [m.author.id] } }).catch(() => null);
        if (warn) setTimeout(() => warn.delete().catch(() => {}), 5000);
        return true;
      }
    }
  return false;
}
module.exports = { command, automod };
