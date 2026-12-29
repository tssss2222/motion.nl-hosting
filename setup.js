// het hele instelmenu en de premium-betaling
const fs = require('fs');
const path = require('path');
const d = require('discord.js');

const PREMIUM_DAGEN = 30;
const V2 = d.MessageFlags.IsComponentsV2;
const EPH = d.MessageFlags.Ephemeral;
const { Primary, Secondary, Success, Danger, Link } = d.ButtonStyle;

const WELKOM = 'Welkom {user} bij {server}!';
const TYPES = ['❓ | Vraag | Stel een vraag', '🚨 | Report | Meld iemand'];
const STAPPEN = ['start', 'logs', 'welkom', 'tickets', 'uiterlijk', 'klaar'];
const KLAAR = STAPPEN.indexOf('klaar');
const VELDEN = { logs: ['logChannel'], welkom: ['welcomeChannel', 'welcomeText'], tickets: ['category', 'staffRole', 'types'] };

// ---------- opslag ----------
const FILE = path.join(__dirname, 'setup-data.json');
const db = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const save = () => fs.writeFileSync(FILE, JSON.stringify(db, null, 2));
const cfg = id => (db[id] ??= {});
const isPremium = id => (cfg(id).premiumUntil || 0) > Date.now();
const maxTypes = id => (isPremium(id) ? 10 : 2);

// ---------- bouwstenen: alles zit ín de container ----------
const btn = (id, label, style = Secondary, disabled = false) =>
  new d.ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style).setDisabled(disabled);
const row = (...c) => new d.ActionRowBuilder().addComponents(...c);
const text = s => new d.TextDisplayBuilder().setContent(s);

function card(title, body, rows = [], color = 0x5865f2) {
  const box = new d.ContainerBuilder().setAccentColor(color).addTextDisplayComponents(text(`## ${title}\n${body}`));
  if (rows.length) box.addSeparatorComponents(new d.SeparatorBuilder()).addActionRowComponents(...rows);
  return { components: [box], flags: V2 };
}

const ch = id => (id ? `<#${id}>` : '`Niet ingesteld`');
const balk = step => '🟦'.repeat(step) + '⬜'.repeat(KLAAR - 1 - step);
const kop = (titel, step) => [titel, `${balk(step)}  stap ${step} van ${KLAAR - 1}\n`];

function channelMenu(key, step, placeholder, type, value) {
  const m = new d.ChannelSelectMenuBuilder().setCustomId(`set:${key}:${step}`).setPlaceholder(placeholder).setChannelTypes(type);
  if (value) m.setDefaultChannels(value);
  return row(m);
}

const nav = (step, ingevuld) => row(
  btn(`go:${step - 1}`, '⬅️ Terug'),
  btn(`go:${step + 1}:skip`, '⏭️ Overslaan'),
  btn(`go:${step + 1}`, 'Doorgaan ➡️', Success, !ingevuld),
);

// ---------- schermen ----------
const schermen = {
  start: () => card('⚙️ Welkom bij de setup', [
    'In een paar stappen stel je de bot in voor deze server.',
    '',
    '**1.** 📜 Logs\n**2.** 👋 Welkom\n**3.** 🎫 Tickets\n**4.** 🎨 Uiterlijk',
    '',
    '-# Elke stap kun je overslaan en later aanpassen.',
  ].join('\n'), [row(btn('go:1', '🚀 Start', Success), btn(`go:${KLAAR}`, '📋 Overzicht'))]),

  logs: (id, c, step) => {
    const [t, voortgang] = kop('📜 Logs', step);
    return card(t, `${voortgang}\nKies waar de bot zijn logs plaatst. Neem een kanaal dat alleen staff kan zien.\n\n> **Kanaal:** ${ch(c.logChannel)}\n\n-# ⭐ Premium: ook verwijderde en bewerkte berichten.`, [
      channelMenu('logChannel', step, 'Kies het logkanaal', d.ChannelType.GuildText, c.logChannel),
      nav(step, c.logChannel),
    ]);
  },

  welkom: (id, c, step, i) => {
    const [t, voortgang] = kop('👋 Welkom', step);
    const voorbeeld = (c.welcomeText || WELKOM)
      .replaceAll('{user}', `<@${i.user.id}>`)
      .replaceAll('{server}', d.escapeMarkdown(i.guild.name))
      .replaceAll('{count}', String(i.guild.memberCount));
    return card(t, `${voortgang}\nKies het kanaal en de tekst voor nieuwe leden.\n\n> **Kanaal:** ${ch(c.welcomeChannel)}\n\n**Voorbeeld**\n${voorbeeld}\n\n-# Gebruik {user}, {server} en {count}.`, [
      channelMenu('welcomeChannel', step, 'Kies het welkomkanaal', d.ChannelType.GuildText, c.welcomeChannel),
      row(btn('edit:welcomeText', '✏️ Tekst aanpassen', Primary)),
      nav(step, c.welcomeChannel),
    ]);
  },

  tickets: (id, c, step) => {
    const [t, voortgang] = kop('🎫 Tickets', step);
    const roles = new d.RoleSelectMenuBuilder().setCustomId(`set:staffRole:${step}`).setPlaceholder('Kies de staffrol');
    if (c.staffRole) roles.setDefaultRoles(c.staffRole);
    const types = (c.types || TYPES).slice(0, maxTypes(id)).map(x => `• ${x}`).join('\n');
    return card(t, `${voortgang}\nKies waar tickets komen en wie ze mag zien.\n\n> **Categorie:** ${ch(c.category)}\n> **Staffrol:** ${c.staffRole ? `<@&${c.staffRole}>` : '`Niet ingesteld`'}\n\n**Tickettypes** (max ${maxTypes(id)})\n${types}\n\n-# ⭐ Premium: tot 10 types in plaats van 2.`, [
      channelMenu('category', step, 'Kies de ticketcategorie', d.ChannelType.GuildCategory, c.category),
      row(roles),
      row(btn('edit:types', '✏️ Types aanpassen', Primary), btn(`premium:${step}`, '⭐ Premium', Secondary, isPremium(id))),
      nav(step, c.category && c.staffRole),
    ]);
  },

  uiterlijk: (id, c, step) => {
    const [t, voortgang] = kop('🎨 Uiterlijk', step);
    return card(t, `${voortgang}\nPas de bot aan voor deze server.\n\n> **Naam:** gratis\n> **Bio:** ⭐ premium`, [
      row(btn('edit:nick', '✏️ Naam', Primary),
        isPremium(id) ? btn('edit:bio', '📝 Bio', Primary) : btn(`premium:${step}`, '⭐ Bio (premium)')),
      nav(step, true),
    ]);
  },

  klaar: (id, c) => {
    const ok = v => (v ? '🟢' : '⚪');
    const menu = new d.StringSelectMenuBuilder().setCustomId('jump').setPlaceholder('📂 Onderdeel aanpassen').addOptions(
      [['1', '📜', 'Logs'], ['2', '👋', 'Welkom'], ['3', '🎫', 'Tickets'], ['4', '🎨', 'Uiterlijk']]
        .map(([value, emoji, label]) => ({ value, emoji, label })));
    return card('📋 Overzicht', [
      `${ok(c.logChannel)} **Logs:** ${ch(c.logChannel)}`,
      `${ok(c.welcomeChannel)} **Welkom:** ${ch(c.welcomeChannel)}`,
      `${ok(c.category && c.staffRole)} **Tickets:** ${ch(c.category)} ${c.staffRole ? `<@&${c.staffRole}>` : ''}`,
      `⭐ **Premium:** ${isPremium(id) ? `tot <t:${Math.floor(c.premiumUntil / 1000)}:D>` : 'niet actief'}`,
    ].join('\n'), [row(menu), row(btn(`premium:${KLAAR}`, '⭐ Premium', Primary), btn('reset:ask', '🗑️ Alles wissen', Danger))], 0x57f287);
  },
};

module.exports = ({ client, OWNER_ID, TIKKIE_LINK }) => {
  const view = (i, step = 0) => schermen[STAPPEN[step]](i.guildId, cfg(i.guildId), step, i);

  function premiumView(guildId, terug) {
    const c = cfg(guildId);
    const back = btn(`go:${terug}`, '⬅️ Terug');
    if (isPremium(guildId)) return card('⭐ Premium', `Actief tot <t:${Math.floor(c.premiumUntil / 1000)}:D>.`, [row(back)], 0xfee75c);
    const uitleg = `**€5** voor ${PREMIUM_DAGEN} dagen\n\n• 📝 Eigen bio\n• 🎫 Tot 10 tickettypes\n• 📜 Uitgebreide logs\n\n`;
    if (c.pending) return card('⭐ Premium', `${uitleg}⏳ Je betaling wordt gecontroleerd.`, [row(back)], 0xfee75c);
    return card('⭐ Premium', `${uitleg}Betaal via de Tikkie en klik daarna op **Betaald**.`, [row(
      new d.ButtonBuilder().setLabel('💶 Betaal €5').setStyle(Link).setURL(TIKKIE_LINK),
      btn(`paid:${terug}`, '✅ Betaald', Success),
      back,
    )], 0xfee75c);
  }

  const melding = (i, content) => i.reply({ content, flags: EPH });

  // knoppen in de DM van de eigenaar
  async function ownerDecision(i, keuze, guildId, userId) {
    if (i.user.id !== OWNER_ID) return melding(i, 'Niet voor jou.');
    const c = cfg(guildId);
    if (!c.pending) return i.update(card('ℹ️ Al afgehandeld', `Server \`${guildId}\``));
    delete c.pending;
    const goed = keuze === 'ok';
    if (goed) c.premiumUntil = Date.now() + PREMIUM_DAGEN * 86400000;
    save();
    await i.update(card(goed ? '✅ Geaccepteerd' : '❌ Afgewezen', `Server \`${guildId}\`\nKoper <@${userId}>`, [], goed ? 0x57f287 : 0xed4245));
    const buyer = await client.users.fetch(userId).catch(() => null);
    await buyer?.send(goed
      ? `✅ Je betaling is geaccepteerd. Premium is ${PREMIUM_DAGEN} dagen actief.`
      : '❌ Je betaling is afgewezen. Klopt dit niet? Neem contact op met de eigenaar van de bot.').catch(() => {});
  }

  async function paid(i, terug) {
    const c = cfg(i.guildId);
    if (c.pending || isPremium(i.guildId)) return i.update(premiumView(i.guildId, terug));
    c.pending = true;
    save();
    try {
      const owner = await client.users.fetch(OWNER_ID);
      await owner.send(card('💶 Nieuwe betaling',
        `**Server:** ${d.escapeMarkdown(i.guild.name)} (\`${i.guildId}\`)\n**Koper:** <@${i.user.id}> (${d.escapeMarkdown(i.user.tag)})\n\nControleer eerst in Tikkie of de €5 binnen is.`,
        [row(btn(`own:ok:${i.guildId}:${i.user.id}`, 'Accepteren', Success), btn(`own:no:${i.guildId}:${i.user.id}`, 'Afwijzen', Danger))]));
    } catch (e) {
      delete c.pending;
      save();
      throw e;
    }
    return i.update(premiumView(i.guildId, terug));
  }

  function editModal(i, key) {
    const c = cfg(i.guildId);
    const [titel, value, max] = {
      welcomeText: ['Welkomsttekst', c.welcomeText || WELKOM, 1000],
      types: ['Per regel: emoji | naam | uitleg', (c.types || TYPES).join('\n'), 1000],
      nick: ['Nieuwe naam', i.guild.members.me.displayName, 32],
      bio: ['Nieuwe bio', '', 190],
    }[key];
    const input = new d.TextInputBuilder().setCustomId('v').setLabel(titel).setRequired(true).setMaxLength(max)
      .setStyle(key === 'nick' ? d.TextInputStyle.Short : d.TextInputStyle.Paragraph);
    if (value) input.setValue(value);
    return i.showModal(new d.ModalBuilder().setCustomId(`save:${key}`).setTitle(titel).addComponents(row(input)));
  }

  async function saveModal(i, key) {
    const c = cfg(i.guildId);
    const v = i.fields.getTextInputValue('v').trim();
    if (!v) return melding(i, 'Vul iets in.');
    if (key === 'welcomeText') c.welcomeText = v;
    else if (key === 'types') {
      c.types = v.split('\n').map(s => s.trim().slice(0, 150)).filter(Boolean).slice(0, maxTypes(i.guildId));
    } else {
      if (key === 'bio' && !isPremium(i.guildId)) return melding(i, 'Bio is ⭐ premium.');
      await i.guild.members.editMe({ [key]: v });
      return melding(i, '✅ Aangepast.');
    }
    save();
    return i.update(view(i, STAPPEN.indexOf(key === 'types' ? 'tickets' : 'welkom')));
  }

  async function component(i) {
    const [kind, a, b, c3] = i.customId.split(':');
    if (kind === 'own') return ownerDecision(i, a, b, c3);
    if (!i.guild) return;
    if (!i.memberPermissions.has(d.PermissionFlagsBits.ManageGuild)) return melding(i, 'Alleen voor beheerders.');
    const c = cfg(i.guildId);

    switch (kind) {
      case 'go':
        // overslaan maakt de instellingen van die stap leeg
        if (b === 'skip') {
          for (const k of VELDEN[STAPPEN[a - 1]] || []) delete c[k];
          save();
        }
        return i.update(view(i, Number(a)));
      case 'jump': return i.update(view(i, Number(i.values[0])));
      case 'set':
        c[a] = i.values[0];
        save();
        return i.update(view(i, Number(b)));
      case 'edit':
        if (a === 'bio' && !isPremium(i.guildId)) return i.update(premiumView(i.guildId, STAPPEN.indexOf('uiterlijk')));
        return editModal(i, a);
      case 'save': return saveModal(i, a);
      case 'premium': return i.update(premiumView(i.guildId, Number(a)));
      case 'paid': return paid(i, Number(a));
      case 'reset':
        if (a === 'ask') {
          return i.update(card('🗑️ Alles wissen?', 'Kanalen, rol en teksten worden gewist. Premium blijft.',
            [row(btn('reset:yes', 'Ja, wissen', Danger), btn(`go:${KLAAR}`, 'Annuleren'))], 0xed4245));
        }
        for (const k of Object.values(VELDEN).flat()) delete c[k];
        save();
        return i.update(view(i, 0));
    }
  }

  return {
    data: new d.SlashCommandBuilder().setName('setup').setDescription('Stel de bot in').setContexts(0)
      .setDefaultMemberPermissions(d.PermissionFlagsBits.ManageGuild),
    command: i => i.reply({ ...view(i), flags: V2 | EPH }),
    component,
  };
};
