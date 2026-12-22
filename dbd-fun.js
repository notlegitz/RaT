const fs = require('fs');
const path = require('path');
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');

const COLOR_RED = 0xe74c3c;
const COLOR_BLUE = 3447003;

const activeQuizzes = new Map(); // channelId -> { answer, expiresAt }
const activePolls = new Map(); // messageId -> { question, options, votes: Map<userId, idx> }
const tiltScores = new Map(); // guildId -> Map<userId, number>

function normalize(text = '') {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function loadSurvivorPerksEs() {
  try {
    const filePath = path.join(__dirname, 'data', 'survivor-perks-es.json');
    if (!fs.existsSync(filePath)) return {};
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    return parsed?.enToEs && typeof parsed.enToEs === 'object' ? parsed.enToEs : {};
  } catch (err) {
    console.error('Error cargando survivor-perks-es.json:', err.message);
    return {};
  }
}

const SURVIVOR_PERKS_ES = loadSurvivorPerksEs();

function translateSurvivorPerk(enName) {
  return SURVIVOR_PERKS_ES[enName] || enName;
}

function addTilt(guildId, userId, amount = 1) {
  if (!guildId || !userId) return 0;
  if (!tiltScores.has(guildId)) tiltScores.set(guildId, new Map());
  const guildMap = tiltScores.get(guildId);
  const next = (guildMap.get(userId) || 0) + amount;
  guildMap.set(userId, next);
  return next;
}

function formatPerkList(perks = []) {
  if (!Array.isArray(perks) || perks.length === 0) return 'Sin perks definidas';
  return perks
    .map((p) => {
      const translated = translateSurvivorPerk(p);
      return translated && translated !== p ? `${translated} (*${p}*)` : p;
    })
    .join(' · ');
}

async function handleRuleta(message, args = [], ctx = {}) {
  const builds = typeof ctx.loadBuildsData === 'function' ? ctx.loadBuildsData() : [];
  const roleArg = normalize(args[0] || '');
  const pool = roleArg
    ? builds.filter((b) => normalize(b.role || '').includes(roleArg))
    : builds;

  if (!pool.length) {
    return message.reply('No hay builds cargadas para la ruleta.');
  }

  const pick = pool[Math.floor(Math.random() * pool.length)];
  const perksLine = formatPerkList(pick.perks);

  const embed = new EmbedBuilder()
    .setColor(normalize(pick.role) === 'killer' ? COLOR_RED : COLOR_BLUE)
    .setTitle(`🎰 Ruleta DBD · ${pick.name || 'Build aleatoria'}`)
    .setDescription(`**Rol:** ${pick.role || 'General'}\n**Perks:** ${perksLine}`);

  return message.reply({ embeds: [embed] });
}

async function handleLobby(message) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('fun_lobby_surv')
      .setLabel('🏃 Survivor')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('fun_lobby_kill')
      .setLabel('🔪 Killer')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId('fun_lobby_leave')
      .setLabel('Salir')
      .setStyle(ButtonStyle.Secondary)
  );

  const embed = new EmbedBuilder()
    .setColor(COLOR_BLUE)
    .setTitle('🕯️ Sala / Lobby DBD')
    .setDescription('Elige tu rol para armar partida.')
    .addFields(
      { name: 'Survivors (0/4)', value: '—', inline: true },
      { name: 'Killer (0/1)', value: '—', inline: true }
    );

  return message.reply({ embeds: [embed], components: [row] });
}

async function handleSkillcheck(message) {
  const roll = Math.random();
  let outcome = '❌ ¡Skillcheck fallido! Explotó el generador.';
  let tiltDelta = 2;

  if (roll > 0.85) {
    outcome = '⚡ **¡GREAT SKILLCHECK!** +5% de reparación.';
    tiltDelta = 0;
  } else if (roll > 0.25) {
    outcome = '✅ Skillcheck bueno. Sigues reparando.';
    tiltDelta = 0;
  }

  if (message.guild && tiltDelta > 0) {
    addTilt(message.guild.id, message.author.id, tiltDelta);
  }

  return message.reply(outcome);
}

async function handleQuizPerk(message) {
  const dictionary = [
    { clue: 'Revela auras de generadores cercanos y da velocidad al reparar.', answer: 'deja vu' },
    { clue: 'Permite recuperarte del suelo sin ayuda una vez por partida.', answer: 'inquebrantable' },
    { clue: 'Bloquea el generador con mayor progreso al colgar a un superviviente.', answer: 'callejon sin salida' },
    { clue: 'Aumenta la velocidad de salto tras una persecución.', answer: 'agilidad' },
  ];

  const item = dictionary[Math.floor(Math.random() * dictionary.length)];
  activeQuizzes.set(message.channel.id, {
    answer: item.answer,
    expiresAt: Date.now() + 30_000,
  });

  const embed = new EmbedBuilder()
    .setColor(COLOR_RED)
    .setTitle('🧩 Quiz de Perks (30s)')
    .setDescription(`${item.clue}\n\nEscribe el nombre de la perk en el chat.`);

  return message.reply({ embeds: [embed] });
}

async function tryResolveQuizAnswer(message) {
  const quiz = activeQuizzes.get(message.channel.id);
  if (!quiz) return false;

  if (Date.now() > quiz.expiresAt) {
    activeQuizzes.delete(message.channel.id);
    return false;
  }

  const normalizedAnswer = normalize(message.content);
  const translatedAnswer = normalize(translateSurvivorPerk(quiz.answer));

  if (normalizedAnswer === quiz.answer || normalizedAnswer === translatedAnswer) {
    activeQuizzes.delete(message.channel.id);
    const displayAnswer = translateSurvivorPerk(quiz.answer);
    await message.reply(`🎯 ¡Correcto, <@${message.author.id}>! Era **${displayAnswer}**.`);
    return true;
  }

  return false;
}

async function handleEncuesta(message, args = []) {
  const raw = args.join(' ').trim();
  const parts = raw.split('|').map((s) => s.trim()).filter(Boolean);

  if (parts.length < 3) {
    return message.reply('Uso: `!encuesta Pregunta | Opción 1 | Opción 2`');
  }

  const question = parts[0];
  const options = parts.slice(1, 5);

  const row = new ActionRowBuilder().addComponents(
    options.map((label, idx) =>
      new ButtonBuilder()
        .setCustomId(`fun_poll_${idx}`)
        .setLabel(label.slice(0, 80))
        .setStyle(ButtonStyle.Secondary)
    )
  );

  const embed = new EmbedBuilder()
    .setColor(COLOR_BLUE)
    .setTitle(`📊 ${question}`)
    .setDescription(options.map((o, i) => `${i + 1}. ${o} — **0** votos`).join('\n'));

  const sent = await message.reply({ embeds: [embed], components: [row] });
  activePolls.set(sent.id, {
    question,
    options,
    votes: new Map(),
  });
  return sent;
}

async function handleTilt(message, getRataPhrases) {
  const target = message.mentions.users.first() || message.author;
  const total = message.guild ? addTilt(message.guild.id, target.id, 1) : 1;
  const phrases = typeof getRataPhrases === 'function' ? getRataPhrases() : [];
  const extra = phrases.length
    ? `\n-# ${phrases[Math.floor(Math.random() * phrases.length)]}`
    : '';

  return message.reply(`💢 <@${target.id}> acumula **${total}** de tilt.${extra}`);
}

async function handleTop(message) {
  if (!message.guild) {
    return message.reply('Este comando solo funciona en servidores.');
  }

  const guildMap = tiltScores.get(message.guild.id);
  if (!guildMap || guildMap.size === 0) {
    return message.reply('Nadie tiene tilt registrado todavía.');
  }

  const sorted = [...guildMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  const embed = new EmbedBuilder()
    .setColor(COLOR_RED)
    .setTitle('💢 Top Tilt · RaT')
    .setDescription(
      sorted.map(([userId, score], i) => `${i + 1}. <@${userId}> — **${score}**`).join('\n')
    );

  return message.reply({ embeds: [embed] });
}

async function handleFunInteraction(interaction) {
  const id = interaction.customId || '';

  if (id.startsWith('fun_lobby_')) {
    const currentEmbed = interaction.message.embeds[0];
    const embed = EmbedBuilder.from(currentEmbed).setFooter({
      text: `Último movimiento: ${interaction.user.username} (${id.replace('fun_lobby_', '')})`,
    });
    await interaction.update({ embeds: [embed] });
    return true;
  }

  if (id.startsWith('fun_poll_')) {
    const poll = activePolls.get(interaction.message.id);
    if (!poll) {
      await interaction.reply({ content: 'Esta encuesta ya expiró.', ephemeral: true });
      return true;
    }

    const choice = Number(id.replace('fun_poll_', ''));
    poll.votes.set(interaction.user.id, choice);

    const counts = poll.options.map((_, idx) =>
      [...poll.votes.values()].filter((v) => v === idx).length
    );

    const embed = EmbedBuilder.from(interaction.message.embeds[0]).setDescription(
      poll.options.map((o, i) => `${i + 1}. ${o} — **${counts[i]}** votos`).join('\n')
    );

    await interaction.update({ embeds: [embed] });
    return true;
  }

  return false;
}

module.exports = {
  translateSurvivorPerk,
  handleRuleta,
  handleLobby,
  handleSkillcheck,
  handleQuizPerk,
  handleEncuesta,
  handleTilt,
  handleTop,
  handleFunInteraction,
  tryResolveQuizAnswer,
};