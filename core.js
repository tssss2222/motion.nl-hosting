// gedeelde opslag en opmaak
const fs = require('fs');
const d = require('discord.js');
const FILE = './data.json';
const db = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db)); fs.renameSync(FILE + '.tmp', FILE); };
const cfg = id => (db[id] ??= { types: ['Vragen', 'Support'], tickets: {}, warns: {}, premiumUntil: 0, count: 0 });
const isPremium = id => cfg(id).premiumUntil > Date.now();
const EPH = d.MessageFlags.Ephemeral, V2 = d.MessageFlags.IsComponentsV2;
const embed = (title, text, color = 0x5865f2) => {
  const e = new d.EmbedBuilder().setTitle(title).setColor(color);
  if (text) e.setDescription(text);
  return e;
};
const row = (...c) => new d.ActionRowBuilder().addComponents(...c);
const btn = (id, label, style = d.ButtonStyle.Secondary) => new d.ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const card = (e, rows = [], flags = 0, thumb) => {
  const { title, description, fields = [], color } = e.data;
  const text = [`## ${title}`, description, ...fields.map(f => `**${f.name}**  ${f.value}`)].filter(Boolean).join('\n');
  const box = new d.ContainerBuilder().setAccentColor(color);
  const head = new d.TextDisplayBuilder().setContent(text.slice(0, 3900));
  if (thumb) box.addSectionComponents(new d.SectionBuilder().addTextDisplayComponents(head).setThumbnailAccessory(new d.ThumbnailBuilder().setURL(thumb)));
  else box.addTextDisplayComponents(head);
  if (rows.length) box.addSeparatorComponents(new d.SeparatorBuilder()).addActionRowComponents(...rows);
  box.addTextDisplayComponents(new d.TextDisplayBuilder().setContent('-# Motion Hosting'));
  return { components: [box], flags: flags | V2, allowedMentions: { parse: [] } };
};

const reply = (i, text) => i.reply(card(embed('Motion Hosting', text), [], EPH));
const done = (i, text) => i.editReply(card(embed('Motion Hosting', text)));
async function log(guild, title, text) {
  await guild.channels.cache.get(cfg(guild.id).logChannel)?.send(card(embed(title, text, 0x555a66))).catch(() => {});
}
module.exports = { cfg, save, isPremium, embed, card, V2, EPH, row, btn, reply, done, log };
