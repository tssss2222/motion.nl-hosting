const d = require('discord.js');
const core = require('./core');
const { cfg, save, isPremium, embed, card, V2, EPH, row, btn, reply, done, log } = core;
const { OWNER_ID, TIKKIE_LINK, PREMIUM_PRICE = '€5' } = process.env;

module.exports = ({ client }) => ({
async command(i) {
  const { commandName: n, guild, options: o } = i;
  const c = cfg(guild.id);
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
    return done(i, '✅ Bot aangepast voor deze server.');
  }

  if (n === 'premium') {
    return i.reply(card(embed('⭐ Premium', `**${PREMIUM_PRICE} voor 30 dagen**\n\n• Eigen pfp, banner en bio\n• Tot 10 tickettypes\n• Logs van verwijderde en bewerkte berichten\n\n1. Betaal via de knop\n2. Gebruik \`/betaalbewijs\` met je screenshot`), [row(new d.ButtonBuilder().setLabel('Betaal met Tikkie').setStyle(d.ButtonStyle.Link).setURL(TIKKIE_LINK))], EPH));
  }

  if (n === 'betaalbewijs') {
    const a = o.getAttachment('screenshot');
    if (!a.contentType?.startsWith('image/') || a.size > 8e6) return reply(i, 'Stuur een afbeelding van max 8 MB.');
    if (c.pending) return reply(i, 'Je bewijs wordt al bekeken.');
    await i.deferReply({ flags: EPH });
    c.pending = i.id; save();
    try {
      const owner = await client.users.fetch(OWNER_ID);
      const msg = card(embed('💸 Nieuwe betaling', `Server: **${guild.name}** (${guild.id})\nDoor: ${i.user} (${i.user.tag})\nBedrag: ${PREMIUM_PRICE}\n\nControleer eerst in Tikkie of het geld binnen is.`), [row(btn(`pay:ok:${guild.id}:${i.user.id}:${i.id}`, 'Accepteren', d.ButtonStyle.Success),
        btn(`pay:no:${guild.id}:${i.user.id}:${i.id}`, 'Afwijzen', d.ButtonStyle.Danger))]);
      msg.components[0].addMediaGalleryComponents(new d.MediaGalleryBuilder().addItems(new d.MediaGalleryItemBuilder().setURL('attachment://bewijs.png')));
      await owner.send({ ...msg, files: [{ attachment: a.url, name: 'bewijs.png' }] });
    } catch (e) {
      delete c.pending; save();
      return done(i, '❌ Versturen lukte niet, probeer het later opnieuw.');
    }
    return done(i, '✅ Verstuurd. Je krijgt bericht zodra het is bekeken.');
  }

},
async component(i) {
  const [kind, a, b, userId, payId] = i.customId.split(':');
  {
    if (i.user.id !== OWNER_ID) return;
    const c = cfg(b);
    if (c.pending !== payId) return reply(i, 'Al afgehandeld.');
    delete c.pending;
    if (a === 'ok') c.premiumUntil = Math.max(Date.now(), c.premiumUntil) + 30 * 864e5;
    save();
    await i.update(card(embed('💸 Betaling', a === 'ok' ? '✅ Geaccepteerd' : '❌ Afgewezen')));
    const u = await client.users.fetch(userId).catch(() => null);
    await u?.send(card(embed('⭐ Premium', a === 'ok' ? 'Je premium is 30 dagen actief!' : 'Je betaalbewijs is afgewezen.'))).catch(() => {});
    return;
  }

},
});
