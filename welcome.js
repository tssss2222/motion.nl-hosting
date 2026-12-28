const d = require('discord.js');
const core = require('./core');
const { cfg, save, isPremium, embed, card, V2, EPH, row, btn, reply, done, log } = core;

// welkom en logs
module.exports = client => {
client.on('guildMemberAdd', async m => {
  const c = cfg(m.guild.id);
  const text = (c.welcomeText || 'Welkom {user} bij {server}!')
    .replaceAll('{user}', `${m}`).replaceAll('{server}', m.guild.name).replaceAll('{count}', m.guild.memberCount);
  await m.guild.channels.cache.get(c.welcomeChannel)?.send({ ...card(embed('👋 Welkom', text), [], 0, m.user.displayAvatarURL()), allowedMentions: { users: [m.id] } }).catch(() => {});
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
};
