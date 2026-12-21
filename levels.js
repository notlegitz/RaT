const fs = require('fs');
const path = require('path');

const LEVELS_FILE = path.join(__dirname, 'data', 'levels.json');
const REWARDS_FILE = path.join(__dirname, 'data', 'killer-levels.json');

const COOLDOWN_MS = 45_000; // 1 ganancia de XP cada 45s por usuario

function ensureDataFiles() {
  if (!fs.existsSync(path.join(__dirname, 'data'))) {
    fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });
  }
  if (!fs.existsSync(LEVELS_FILE)) {
    fs.writeFileSync(LEVELS_FILE, JSON.stringify({}, null, 2));
  }
  if (!fs.existsSync(REWARDS_FILE)) {
    const defaultRewards = {
      "5": "The Legion",
      "10": "The Ghost Face",
      "15": "The Wraith",
      "20": "The Pig",
      "25": "The Huntress",
      "30": "The Doctor",
      "35": "The Cannibal",
      "40": "The Oni",
      "45": "The Blight",
      "50": "The Nurse"
    };
    fs.writeFileSync(REWARDS_FILE, JSON.stringify(defaultRewards, null, 2));
  }
}

function loadLevels() {
  ensureDataFiles();
  return JSON.parse(fs.readFileSync(LEVELS_FILE, 'utf8'));
}

function saveLevels(data) {
  ensureDataFiles();
  fs.writeFileSync(LEVELS_FILE, JSON.stringify(data, null, 2));
}

function loadRewards() {
  ensureDataFiles();
  return JSON.parse(fs.readFileSync(REWARDS_FILE, 'utf8'));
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
  if (!botMember || !botMember.permissions.has('ManageRoles')) return null;

  const targetRoleName = getHighestRewardRoleName(level, rewards);
  if (!targetRoleName) return null;

  const allRewardNames = new Set(Object.values(rewards));
  let targetRole = member.guild.roles.cache.find(
    (r) => r.name.toLowerCase() === targetRoleName.toLowerCase()
  );

  if (!targetRole) {
    targetRole = await member.guild.roles.create({
      name: targetRoleName,
      mentionable: false,
      reason: `Recompensa automática de nivel ${level} (RaT)`
    });
  }

  // Quita roles anteriores de la escalera de killers para mantener solo el rango actual
  const rolesToRemove = member.roles.cache.filter(
    (r) => allRewardNames.has(r.name) && r.id !== targetRole.id
  );
  if (rolesToRemove.size > 0) {
    await member.roles.remove(rolesToRemove).catch(() => null);
  }

  if (!member.roles.cache.has(targetRole.id)) {
    await member.roles.add(targetRole).catch(() => null);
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
    lastXpAt: 0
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

  const member = message.member || (await message.guild.members.fetch(userId).catch(() => null));
  const assignedRole = await syncKillerRole(member, user.level, rewards);

  return {
    level: user.level,
    unlockedTitle,
    assignedRole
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
      messages: stats.messages || 0
    }))
    .sort((a, b) => b.level - a.level || b.xp - a.xp)
    .slice(0, limit);
}

module.exports = {
  handleMessageXp,
  getLeaderboard,
  loadLevels,
  loadRewards,
  xpForNextLevel
};