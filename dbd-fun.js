const fs = require('fs');
const path = require('path');
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
} = require('discord.js');

const STATS_PATH = path.join(__dirname, 'data', 'stats.json');
const CHALLENGES_PATH = path.join(__dirname, 'data', 'challenges.json');

const lobbies = new Map();
const activeQuizzes = new Map();

function normalize(text = '') {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function loadJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw);
  } catch (err) {
    console.error(`Error leyendo ${filePath}:`, err.message);
    return fallback;
  }
}

function saveJsonSafe(filePath, data) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error(`Error guardando ${filePath}:`, err.message);
  }
}

function getStats() {
  return loadJsonSafe(STATS_PATH, { users: {} });
}

function bumpUserStat(userId, tag, field, delta = 1) {
  const stats = getStats();
  if (!stats.users[userId]) {
    stats.users[userId] = { tag, points: 0, tilts: 0, skillWins: 0, skillFails: 0 };
  }
  const u = stats.users[userId];
  u.tag = tag || u.tag;
  u[field] = (u[field] || 0) + delta;
  saveJsonSafe(STATS_PATH, stats);
  return u;
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function getAllPerkAssets() {
  const dir = path.join(__dirname, 'assets', 'dbd', 'perks');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f))
    .map((f) => ({ name: path.parse(f).name, fullPath: path.join(dir, f), fileName: f }));
}

function collectPerksPool(builds, roleFilter, perkEsToEn) {
  const pool = new Map();
  for (const b of builds) {
    if (roleFilter && normalize(b.role) !== roleFilter) continue;
    const esList = Array.isArray(b.perks) ? b.perks : [];
    esList.forEach((es, i) => {
      const key = normalize(es);
      if (!key) return;
      const en = (Array.isArray(b.perksEn) && b.perksEn[i]) || perkEsToEn[key] || es;
      if (!pool.has(key)) pool.set(key, { es, en });
    });
  }
  return [...pool.values()];
}

// ==========================================
// 1. !ruleta [survi|killer]
// ==========================================
async function handleRuleta(message, args, { loadBuildsData, perkEsToEn }) {
  const first = normalize(args[0] || '');
  const roleFilter = /^(killer|kill)$/.test(first) ? 'killer' : 'survivor';
  const builds = loadBuildsData();
  const pool = collectPerksPool(builds, roleFilter, perkEsToEn);
  const challengesData = loadJsonSafe(CHALLENGES_PATH, {});
  const challenges =
    Array.isArray(challengesData.challenges) && challengesData.challenges.length
      ? challengesData.challenges
      : ['Juega sin mirar el HUD de generadores.'];

  if (pool.length < 4) {
    return message.reply('No tengo suficientes perks cargadas en `data/buildsesp.json` para armar la ruleta.');
  }

  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 4);
  const reto = pickRandom(challenges);

  const embed = new EmbedBuilder()
    .setColor(roleFilter === 'killer' ? 15158332 : 3447003)
    .setTitle(`🎰 Ruleta Maldita · ${roleFilter === 'killer' ? 'Killer' : 'Survivor'}`)
    .setDescription(
      [
        '**Perks asignadas:**',
        ...shuffled.map((p, i) => `${i + 1}. **${p.es}**\n-# EN: ${p.en}`),
        '',
        `⚠️ **Reto de partida:** ${reto}`,
      ].join('\n')
    )
    .setFooter({ text: 'RaT · Sin llorar en el chat' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ruleta_reroll:${roleFilter}`)
      .setLabel('🎲 Reroll')
      .setStyle(ButtonStyle.Secondary)
  );

  return message.reply({ embeds: [embed], components: [row] });
}

// ==========================================
// 2. !lobby
// ==========================================
function renderLobbyEmbed(lobby) {
  const list = [...lobby.players.entries()].map(([id, p], i) => {
    const icon = p.role === 'killer' ? '🔪' : '🏃';
    return `${i + 1}. ${icon} <@${id}> *(${p.role})*`;
  });

  const embed = new EmbedBuilder()
    .setColor(3447003)
    .setTitle('👥 Lobby DBD · Escuadrón')
    .setDescription(list.length ? list.join('\n') : '*Vacío. Pulsa **Entrar** para apartar lugar.*')
    .setFooter({ text: `${lobby.players.size}/5 en sala · RaT` });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('lobby_join').setLabel('Entrar').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('lobby_leave').setLabel('Salir').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('lobby_role').setLabel('Cambiar rol').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('lobby_shuffle').setLabel('Randomizar').setStyle(ButtonStyle.Danger)
  );

  return { embed, components: [row] };
}

async function handleLobby(message) {
  const lobby = {
    hostId: message.author.id,
    players: new Map([[message.author.id, { tag: message.author.tag, role: 'survivor' }]]),
  };
  lobbies.set(message.channel.id, lobby);
  const { embed, components } = renderLobbyEmbed(lobby);
  return message.reply({ embeds: [embed], components });
}

// ==========================================
// 3. !skillcheck
// ==========================================
async function handleSkillcheck(message) {
  const isGreat = Math.random() < 0.35;
  const target = isGreat ? 'GREAT' : 'GOOD';

  const embed = new EmbedBuilder()
    .setColor(isGreat ? 15844367 : 3447003)
    .setTitle('⚡ ¡PRUEBA DE HABILIDAD!')
    .setDescription(
      isGreat
        ? '¡Salió zona **GRANDE / DORADA**! Dale a **¡ACERTAR!** antes de que explote el motor.'
        : 'Motor temblando... Dale a **¡ACERTAR!** antes de que se note.'
    )
    .setFooter({ text: 'Solo el primero que pulse cuenta · RaT' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`sc_hit:${target}`)
      .setLabel('⚡ ¡ACERTAR!')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('sc_miss')
      .setLabel('💥 Fallar a propósito')
      .setStyle(ButtonStyle.Danger)
  );

  return message.reply({ embeds: [embed], components: [row] });
}

// ==========================================
// 4. !quizperk
// ==========================================
async function handleQuizPerk(message) {
  const perks = getAllPerkAssets();
  if (!perks.length) {
    return message.reply('No hay imágenes en `assets/dbd/perks/` para lanzar el quiz.');
  }

  const chosen = pickRandom(perks);
  const cleanName = chosen.name.replace(/[-_]+/g, ' ');
  activeQuizzes.set(message.channel.id, {
    perkName: cleanName,
    answers: [normalize(cleanName), normalize(chosen.name)],
    expiresAt: Date.now() + 30_000,
  });

  const attachment = new AttachmentBuilder(chosen.fullPath, { name: chosen.fileName });
  const embed = new EmbedBuilder()
    .setColor(10181046)
    .setTitle('🧩 ¿Qué perk es?')
    .setDescription('Escribe el nombre en el chat antes de 30 segundos para sumar **+1 punto**.')
    .setImage(`attachment://${chosen.fileName}`)
    .setFooter({ text: 'RaT Quiz' });

  return message.reply({ embeds: [embed], files: [attachment] });
}

async function tryResolveQuizAnswer(message) {
  const quiz = activeQuizzes.get(message.channel.id);
  if (!quiz) return false;
  if (Date.now() > quiz.expiresAt) {
    activeQuizzes.delete(message.channel.id);
    return false;
  }

  const guess = normalize(message.content);
  if (!guess || guess.startsWith('!')) return false;

  const matched = quiz.answers.some(
    (ans) => ans && (guess === ans || (guess.length >= 4 && ans.includes(guess)))
  );
  if (!matched) return false;

  activeQuizzes.delete(message.channel.id);
  const u = bumpUserStat(message.author.id, message.author.tag, 'points', 1);
  await message.reply(`🎯 ¡Correcto, <@${message.author.id}>! Era **${quiz.perkName}** (Puntos: **${u.points}**).`);
  return true;
}

// ==========================================
// 5. !encuesta [killer|mapa]
// ==========================================
async function handleEncuesta(message, args) {
  const mode = normalize(args[0] || 'killer');
  const data = loadJsonSafe(CHALLENGES_PATH, {});
  const isMap = mode === 'mapa' || mode === 'map' || mode === 'reino';
  const list = isMap
    ? data.realms || ['MacMillan Estate', 'Autohaven Wreckers']
    : data.killers || ['Trapper', 'Wraith', 'Blight'];

  const picked = pickRandom(list);
  const embed = new EmbedBuilder()
    .setColor(isMap ? 3066993 : 15158332)
    .setTitle(isMap ? '🗺️ Reino elegido para customs' : '🔪 Killer elegido para customs')
    .setDescription(`**${picked}**`)
    .setFooter({ text: 'RaT · Votación rápida' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`poll_reroll:${isMap ? 'map' : 'killer'}`)
      .setLabel('🔄 Otro')
      .setStyle(ButtonStyle.Secondary)
  );

  return message.reply({ embeds: [embed], components: [row] });
}

// ==========================================
// 6. !tilt y !top
// ==========================================
async function handleTilt(message, getRataPhrases) {
  const data = loadJsonSafe(CHALLENGES_PATH, {});
  const tiltList =
    Array.isArray(data.tiltPhrases) && data.tiltPhrases.length
      ? data.tiltPhrases
      : getRataPhrases();

  const u = bumpUserStat(message.author.id, message.author.tag, 'tilts', 1);
  const frase = pickRandom(tiltList);
  return message.reply(`💢 <@${message.author.id}>: *"${frase}"* *(Tilts acumulados: **${u.tilts}**)*`);
}

async function handleTop(message) {
  const stats = getStats();
  const entries = Object.entries(stats.users || {})
    .sort((a, b) => (b[1].points || 0) - (a[1].points || 0))
    .slice(0, 10);

  if (!entries.length) {
    return message.reply('Aún no hay puntos registrados. Juega `!quizperk` o `!skillcheck`.');
  }

  const lines = entries.map(([id, u], i) => {
    return `${i + 1}. <@${id}> — **${u.points || 0} pts** · ⚡ ${u.skillWins || 0} aciertos · 💢 ${u.tilts || 0} tilts`;
  });

  const embed = new EmbedBuilder()
    .setColor(15844367)
    .setTitle('🏆 Ranking RaT · Dead by Daylight')
    .setDescription(lines.join('\n'))
    .setFooter({ text: 'RaT · Estadísticas locales' });

  return message.reply({ embeds: [embed] });
}

// ==========================================
// Handler de botones de entretenimiento
// ==========================================
async function handleFunInteraction(interaction, ctx) {
  const id = interaction.customId;

  if (id.startsWith('ruleta_reroll:')) {
    const roleFilter = id.split(':')[1] === 'killer' ? 'killer' : 'survivor';
    const pool = collectPerksPool(ctx.loadBuildsData(), roleFilter, ctx.perkEsToEn);
    const data = loadJsonSafe(CHALLENGES_PATH, {});
    const challenges = data.challenges || ['Juega sin mirar el HUD.'];
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 4);
    const reto = pickRandom(challenges);

    const embed = new EmbedBuilder()
      .setColor(roleFilter === 'killer' ? 15158332 : 3447003)
      .setTitle(`🎰 Ruleta Maldita · ${roleFilter === 'killer' ? 'Killer' : 'Survivor'}`)
      .setDescription(
        [
          '**Perks asignadas:**',
          ...shuffled.map((p, i) => `${i + 1}. **${p.es}**\n-# EN: ${p.en}`),
          '',
          `⚠️ **Reto de partida:** ${reto}`,
        ].join('\n')
      )
      .setFooter({ text: 'RaT · Reroll' });

    return interaction.update({ embeds: [embed] });
  }

  if (id.startsWith('lobby_')) {
    const lobby = lobbies.get(interaction.channelId);
    if (!lobby) {
      return interaction.reply({ content: 'Este lobby ya expiró. Usa `!lobby` de nuevo.', ephemeral: true });
    }

    const uid = interaction.user.id;
    if (id === 'lobby_join') {
      if (lobby.players.size >= 5 && !lobby.players.has(uid)) {
        return interaction.reply({ content: 'El lobby ya está lleno (5/5).', ephemeral: true });
      }
      lobby.players.set(uid, {
        tag: interaction.user.tag,
        role: lobby.players.get(uid)?.role || 'survivor',
      });
    } else if (id === 'lobby_leave') {
      lobby.players.delete(uid);
    } else if (id === 'lobby_role') {
      const curr = lobby.players.get(uid);
      if (!curr) {
        return interaction.reply({ content: 'Primero entra al lobby.', ephemeral: true });
      }
      curr.role = curr.role === 'survivor' ? 'killer' : 'survivor';
    } else if (id === 'lobby_shuffle') {
      const ids = [...lobby.players.keys()];
      if (ids.length) {
        const killerId = pickRandom(ids);
        for (const [k, v] of lobby.players.entries()) {
          v.role = k === killerId ? 'killer' : 'survivor';
        }
      }
    }

    const { embed, components } = renderLobbyEmbed(lobby);
    return interaction.update({ embeds: [embed], components });
  }

  if (id.startsWith('sc_hit:')) {
    const target = id.split(':')[1];
    const u = bumpUserStat(interaction.user.id, interaction.user.tag, 'skillWins', 1);
    bumpUserStat(interaction.user.id, interaction.user.tag, 'points', target === 'GREAT' ? 2 : 1);
    return interaction.update({
      content: `⚡ <@${interaction.user.id}> clavó el **${target}** (+${target === 'GREAT' ? 2 : 1} pts · Aciertos: ${u.skillWins}).`,
      embeds: [],
      components: [],
    });
  }

  if (id === 'sc_miss') {
    bumpUserStat(interaction.user.id, interaction.user.tag, 'skillFails', 1);
    const frase = pickRandom(ctx.getRataPhrases());
    return interaction.update({
      content: `💥 ¡BOOM! <@${interaction.user.id}> reventó el motor. ${frase}`,
      embeds: [],
      components: [],
    });
  }

  if (id.startsWith('poll_reroll:')) {
    const isMap = id.split(':')[1] === 'map';
    const data = loadJsonSafe(CHALLENGES_PATH, {});
    const list = isMap ? data.realms || ['MacMillan Estate'] : data.killers || ['Trapper'];
    const picked = pickRandom(list);
    const embed = new EmbedBuilder()
      .setColor(isMap ? 3066993 : 15158332)
      .setTitle(isMap ? '🗺️ Reino elegido para customs' : '🔪 Killer elegido para customs')
      .setDescription(`**${picked}**`)
      .setFooter({ text: 'RaT · Votación rápida' });

    return interaction.update({ embeds: [embed] });
  }

  return false;
}

module.exports = {
  handleRuleta,
  handleLobby,
  handleSkillcheck,
  handleQuizPerk,
  tryResolveQuizAnswer,
  handleEncuesta,
  handleTilt,
  handleTop,
  handleFunInteraction,
};