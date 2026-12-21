const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const LEVELS_FILE = path.join(DATA_DIR, 'levels.json');
const REWARDS_FILE = path.join(DATA_DIR, 'killer-levels.json');

const COOLDOWN_MS = 45_000; // 1 ganancia de XP cada 45s por usuario

const DEFAULT_REWARDS = {
  '5': 'The Legion',
  '10': 'The Ghost Face',
  '15': 'The Wraith',
  '20': 'The Pig',
  '25': 'The Huntress',
  '30': 'The Doctor',
  '35': 'The Cannibal',
  '40': 'The Oni',
  '45': 'The Blight',
  '50': 'The Nurse',
};

function writeUtf8NoBom(filePath, content) {
  fs.writeFileSync(filePath, content, { encoding: 'utf8' });
}

function ensureDataFiles() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(LEVELS_FILE)) {
    writeUtf8NoBom(LEVELS_FILE, JSON.stringify({}, null, 2));
  }
  if (!fs.existsSync(REWARDS_FILE)) {
    writeUtf8NoBom(REWARDS_FILE, JSON.stringify(DEFAULT_REWARDS, null, 2));
  }
}

function readJsonFile(filePath, fallback) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim();
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`[levels.js] JSON inválido en ${path.basename(filePath)}: ${err.message}`);
    return fallback;
  }
}

function loadLevels() {
  ensureDataFiles();
  const data = readJsonFile(LEVELS_FILE, {});
  return data && typeof data === 'object' ? data : {};
}

function saveLevels(data) {
  ensureDataFiles();
  writeUtf8NoBom(LEVELS_FILE, JSON.stringify(data, null, 2));
}

function loadRewards() {
  ensureDataFiles();
  const rewards = readJsonFile(REWARDS_FILE, DEFAULT_REWARDS);
  return rewards && typeof rewards === 'object' ? rewards : DEFAULT_REWARDS;
}

function xpForNextLevel(level) {
  return 100 + (level - 1) * 35;
}

function getHighestRewardRoleName(level, rewards) {
  const milestones = Object.keys(rewards)
    .map(Number)
    .filter((n) => !Number.isNaN(n) && n <= level)
    .sort((a, b) => b - a);
  return milestones.length ? rewards[String(milestones[0])] : null;
}

async function syncKillerRole(member, level, rewards) {
  if (!member || !member.guild) return null;
  const botMember = member.guild.members.me;
  if (!botMember || !botMember.permissions.has('ManageRoles')) {
    console.warn('[levels.js] Sin permiso ManageRoles para sincronizar rol de killer.');
    return null;
  }

  const targetRoleName = getHighestRewardRoleName(level, rewards);
  if (!targetRoleName) return null;

  const allRewardNames = new Set(Object.values(rewards));
  let targetRole = member.guild.roles.cache.find(
    (r) => r.name.toLowerCase() === targetRoleName.toLowerCase()
  );

  if (!targetRole) {
    try {
      targetRole = await member.guild.roles.create({
        name: targetRoleName,
        mentionable: false,
        reason: `Recompensa automática de nivel ${level} (RaT)`,
      });
    } catch (err) {
      console.warn(`[levels.js] No se pudo crear el rol "${targetRoleName}": ${err.message}`);
      return null;
    }
  }

  const rolesToRemove = member.roles.cache.filter(
    (r) => allRewardNames.has(r.name) && r.id !== targetRole.id
  );
  if (rolesToRemove.size > 0) {
    await member.roles.remove(rolesToRemove).catch((err) => {
      console.warn(`[levels.js] No se pudieron quitar roles anteriores: ${err.message}`);
    });
  }

  if (!member.roles.cache.has(targetRole.id)) {
    await member.roles.add(targetRole).catch((err) => {
      console.warn(`[levels.js] No se pudo asignar el rol "${targetRole.name}": ${err.message}`);
    });
  }

  return targetRole.name;
}

async function handleMessageXp(message) {
  if (!message.guild || message.author.bot) return null;

  const db = loadLevels();
  const rewards = loadRewards();
  const guildId = message.guild.id;
  const userId = message.author.id;

  db[guildId] ??= {};
  const user = db[guildId][userId] ?? {
    xp: 0,
    level: 1,
    messages: 0,
    lastXpAt: 0,
  };

  user.messages += 1;
  const now = Date.now();

  if (now - user.lastXpAt < COOLDOWN_MS) {
    db[guildId][userId] = user;
    saveLevels(db);
    return null;
  }

  const gainedXp = Math.floor(Math.random() * 11) + 15; // 15 a 25 XP
  user.xp += gainedXp;
  user.lastXpAt = now;

  let leveledUp = false;
  let unlockedTitle = null;

  while (user.xp >= xpForNextLevel(user.level)) {
    user.xp -= xpForNextLevel(user.level);
    user.level += 1;
    leveledUp = true;

    if (user.level % 5 === 0 && rewards[String(user.level)]) {
      unlockedTitle = rewards[String(user.level)];
    }
  }

  db[guildId][userId] = user;
  saveLevels(db);

  if (!leveledUp) return null;

  const member =
    message.member || (await message.guild.members.fetch(userId).catch(() => null));
  const assignedRole = await syncKillerRole(member, user.level, rewards);

  return {
    level: user.level,
    unlockedTitle,
    assignedRole,
  };
}

function getLeaderboard(guildId, limit = 10) {
  const db = loadLevels();
  const guildData = db[guildId] || {};

  return Object.entries(guildData)
    .map(([userId, stats]) => ({
      userId,
      level: stats.level || 1,
      xp: stats.xp || 0,
      messages: stats.messages || 0,
    }))
    .sort((a, b) => b.level - a.level || b.xp - a.xp)
    .slice(0, limit);
}

module.exports = {
  handleMessageXp,
  getLeaderboard,
  loadLevels,
  loadRewards,
  xpForNextLevel,
};