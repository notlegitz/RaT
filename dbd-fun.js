const fs = require('fs');
const path = require('path');

const { enToEs: SURVIVOR_PERKS_ES } = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'data', 'survivor-perks-es.json'), 'utf8')
);

function translateSurvivorPerk(enName) {
  return SURVIVOR_PERKS_ES[enName] || enName;
}