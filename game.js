// 游戏状态
let gameState = {
  state: "setup",
  maxGuesses: 6,
  guessesLeft: 0,
  answerHorse: null,
  guesses: [],
  horses: [],
  filteredHorses: []
};

const datasetStatus = document.getElementById("datasetStatus");
const startButton = document.getElementById("startGame");
const startYearInput = document.getElementById("startYear");
const endYearInput = document.getElementById("endYear");
const difficultyInput = document.getElementById("difficulty");
const minWinsInput = document.getElementById("minG1Wins");
const setup = document.getElementById("setup");
const game = document.getElementById("game");
const ended = document.getElementById("ended");
const answerProfile = document.getElementById("answerProfile");
const answerPending = document.getElementById("answerPending");
const raceReplay = document.getElementById("raceReplay");
const history = document.getElementById("result");
const tableWrap = document.getElementById("tableWrap");
const tableBody = document.getElementById("tableBody");
const emptyHistory = document.getElementById("emptyHistory");
const historySummary = document.getElementById("historySummary");
const horseInput = document.getElementById("horseInput");
const setupFeedback = document.getElementById("setupFeedback");
const guessFeedback = document.getElementById("guessFeedback");
const resultEffects = document.getElementById("resultEffects");
const LEVEL_ONE_GRADES = new Set(["G1", "JPN1", "JG1"]);

const winByTurn = [
  { title: "出闸领放！", note: "闸门一开，你一眼就认出了这匹赛驹！", emblem: "★", effect: "gold", race: "gate", particles: 22 },
  { title: "贴栏突围！", note: "第一轮线索刚到手，你就找准空位，贴着内栏抢到前头！", emblem: "»", effect: "sprint", race: "inside" },
  { title: "转弯发力！", note: "前两轮跟住线索，过弯一催，第三猜就认准了这匹赛驹！", emblem: "✦", effect: "sparkle", race: "bend", particles: 8 },
  { title: "直路拉开！", note: "一路盯住关键线索，转入最后直路，这一猜稳稳过线！", emblem: "✓", effect: "glow", race: "straight" },
  { title: "末脚凌厉！", note: "前几轮耐心跟住，到了末段才起速，一口气追到了答案！", emblem: "✓", effect: "glow", race: "late-kick" }
];
const lateWin = {
  title: "后来居上！",
  note: "从马群后方一匹匹追上来，追到终点线，这场你赢了！",
  emblem: "✓",
  effect: "glow",
  race: "comeback"
};
const finalTurnWin = {
  title: "鼻位险胜！",
  note: "只剩最后一次机会，你在终点线前抢出一个鼻位！",
  emblem: "⚑",
  effect: "finish",
  race: "finish",
  particles: 14
};
const lossResult = {
  title: "终点惜败！",
  note: "一路追到终点，只差半步。下一场，再争个头名！",
  emblem: "♞",
  race: "loss"
};

function loadLocalDataset() {
  try {
    const workbook = globalThis.raceWorkbook;
    const results = expandTable(workbook?.results);
    const profiles = indexTable(workbook?.profiles, "赛驹 ID");
    const events = indexTable(workbook?.events, "赛事 ID");
    const horses = processHorseData(results, profiles, events);
    if (!horses.length) throw new Error("未找到有中文译名及有效赛果的赛驹。");
    datasetStatus.textContent = `本地题库已加载 · ${applyDataset(horses)}`;
    startButton.disabled = false;
  } catch (error) {
    console.warn("未能读取本地题库", error);
    datasetStatus.dataset.state = "error";
    datasetStatus.textContent = "本地题库未能加载。请双击「update-race-data.cmd」生成题库，再刷新页面。";
  }
}

function applyDataset(horses) {
  const years = horses.flatMap(horse => horse.years);
  const firstYear = Math.min(...years);
  const lastYear = Math.max(...years);
  setInputDefault(startYearInput, firstYear);
  setInputDefault(endYearInput, lastYear);
  gameState.horses = horses;
  return `${horses.length.toLocaleString("zh-CN")} 匹有中文译名的赛驹 · ${firstYear}–${lastYear} 年`;
}

function setInputDefault(input, value) {
  const useDefault = input.value === input.defaultValue;
  input.defaultValue = String(value);
  if (useDefault) input.value = input.defaultValue;
}

difficultyInput.addEventListener("change", () => {
  const minimum = difficultyInput.value === "easy" ? 0 : 1;
  minWinsInput.min = String(minimum);
  setInputDefault(minWinsInput, minimum);
});

function expandTable(table) {
  if (!Array.isArray(table?.columns) || !Array.isArray(table?.rows)) {
    throw new Error("缺少生成的题库数据表。");
  }
  return table.rows.map(row => Object.fromEntries(table.columns.map((column, index) => [column, row[index]])));
}

function indexTable(table, idColumn) {
  const index = new Map();
  for (const row of expandTable(table)) {
    const id = firstText(row[idColumn]);
    if (id) index.set(id, row);
  }
  return index;
}

function firstText(...values) {
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (text) return text;
  }
  return "";
}

function normalizeName(value) {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

// 赛果来源混用了全名、限长简称和全角首字母。按角色列出别名，避免按姓氏误合并。
const jockeyAliases = new Map([
  ["五十嵐冬", "五十嵐冬樹"],
  ["浜中俊", "濱中俊"],
  ["C.ルメ", "C.ルメール"],
  ["ルメール", "C.ルメール"],
  ["C.デム", "C.デムーロ"],
  ["M.デム", "M.デムーロ"],
  ["Mデムー", "M.デムーロ"],
  ["D.レー", "D.レーン"],
  ["レーン", "D.レーン"],
  ["ムーア", "R.ムーア"],
  ["J.モレ", "J.モレイラ"],
  ["モレイラ", "J.モレイラ"],
  ["O.ペリ", "O.ペリエ"],
  ["ペリエ", "O.ペリエ"],
  ["O.マー", "O.マーフィー"],
  ["マーフィ", "O.マーフィー"],
  ["リスポリ", "U.リスポリ"],
  ["U.リス", "U.リスポリ"],
  ["パートン", "Z.パートン"],
  ["スミヨン", "C.スミヨン"],
  ["エデリー", "P.エデリー"],
  ["マクドナ", "J.マクドナルド"],
  ["B.ムル", "ムルザバ"],
  ["K.デザ", "デザーモ"]
]);

const trainerAliases = new Map([
  ["二ノ宮敬", "二ノ宮敬宇"],
  ["橋口弘次", "橋口弘次郎"],
  ["二本柳俊", "二本柳俊夫"],
  ["松山吉三", "松山吉三郎"],
  ["田中朋次", "田中朋次郎"],
  ["坂本栄三", "坂本栄三郎"],
  ["[他] 栗田繁", "栗田繁"]
]);

function racePersonName(value, aliases) {
  const name = firstText(value).normalize("NFKC").replace(/\s+/g, " ");
  return aliases.get(name) ?? name;
}

function processHorseData(rows, profiles, events) {
  const validGenders = new Set(["牡", "牝", "セ"]);
  const horseMap = new Map();
  for (const row of rows) {
    const status = firstText(row["名次状态"]);
    if (status === "取消" || status === "除外") continue;

    const horseId = firstText(row["赛驹 ID"]);
    const eventId = firstText(row["赛事 ID"]);
    const profile = profiles.get(horseId);
    const event = events.get(eventId);
    const japanese = firstText(profile?.["马名（日文）"], row["馬名"]);
    const chinese = firstText(profile?.["马名（中文）"], row["马名（中文）"]);
    const english = firstText(profile?.["马名（英文）"], row["马名（英文）"]);
    const name = firstText(chinese, japanese, english);
    const raceDate = new Date(row["レース日付"] ?? event?.["比赛日期"] ?? "");
    if (!name || !Number.isFinite(raceDate.getTime())) continue;

    const date = raceDate.toISOString().slice(0, 10);
    const year = raceDate.getUTCFullYear();
    const key = horseId || `旧版:${normalizeName(japanese || name)}`;
    const rowGender = firstText(row["性別"]);
    const profileGender = firstText(profile?.["性别原值"]);
    if (!horseMap.has(key)) {
      horseMap.set(key, {
        id: horseId,
        names: [chinese, japanese, english],
        aliases: new Set(),
        appearsInUma: false,
        gender: validGenders.has(profileGender) ? profileGender : "未知",
        years: new Set(),
        g1Wins: 0,
        minOdds: Infinity,
        jockeys: new Set(),
        trainers: new Set(),
        owners: new Set(),
        winRaces: [],
        winTracks: new Set(),
        sharedRaces: new Map()
      });
    }

    const horse = horseMap.get(key);
    [chinese, japanese, english].forEach((text, index) => {
      if (text && !horse.names[index]) horse.names[index] = text;
    });
    const appearance = firstText(profile?.["登场类型"], row["登场类型"]);
    const playable = firstText(profile?.["赛马娘可育成"], row["赛马娘可育成"]) === "是";
    const characterName = firstText(profile?.["角色（日文）"], profile?.["角色（英文）"], profile?.["角色（中文）"]);
    horse.appearsInUma ||= (playable || Boolean(appearance || characterName)) && !/預告|预告|未登[場场]/.test(appearance);
    horse.years.add(year);
    if (horse.gender === "未知" && validGenders.has(rowGender)) horse.gender = rowGender;
    const alternateNames = [
      chinese, japanese, english, row["馬名"], row["马名（中文）"], row["马名（英文）"],
      profile?.["其他中文名"], profile?.["汉化版原名"], profile?.["纯马娘版原名"],
      profile?.["赛果日文异名"], profile?.["角色（日文）"], profile?.["角色（英文）"], profile?.["角色（中文）"]
    ];
    for (const value of alternateNames) {
      for (const alias of firstText(value).split(/\s*[／/]\s*/)) {
        if (alias) horse.aliases.add(alias);
      }
    }
    const odds = Number.parseFloat(row["単勝"]);
    if (Number.isFinite(odds) && odds > 0) horse.minOdds = Math.min(horse.minOdds, odds);
    const jockey = racePersonName(row["騎手"], jockeyAliases);
    const trainer = racePersonName(row["調教師"], trainerAliases);
    const owner = firstText(row["馬主"]);
    if (jockey) horse.jockeys.add(jockey);
    if (trainer) horse.trainers.add(trainer);
    if (owner) horse.owners.add(owner);

    const raceName = firstText(event?.["赛事（中文）"], row["赛事（中文）"], row["レース名"], event?.["赛事（日文）"], event?.["赛事（英文）"]);
    if (!raceName) continue;
    const track = firstText(event?.["马场（中文）"], row["马场（中文）"], row["競馬場名"], event?.["马场（英文）"]);
    const grade = firstText(row["当届级别"], event?.["当届级别"]);
    const raceId = eventId || `旧版:${date}:${track}:${raceName}`;
    if (horse.sharedRaces.has(raceId)) continue;
    const finishPosition = firstText(row["着順"]);
    const won = Number(finishPosition) === 1 && (!status || status === "正式名次")
      && (!grade || LEVEL_ONE_GRADES.has(grade.normalize("NFKC").toUpperCase()));
    const race = {
      id: raceId,
      seriesId: firstText(event?.["赛事系列 ID"]) || normalizeName(raceName),
      name: raceName,
      date,
      track,
      grade,
      finishPosition,
      status,
      jockey,
      won
    };
    horse.sharedRaces.set(raceId, race);
    if (won) {
      horse.g1Wins += 1;
      horse.winRaces.push(race);
      if (track) horse.winTracks.add(track);
    }
  }

  const translatedHorses = [...horseMap.values()].filter(horse => horse.names[0]);
  const nameCounts = new Map();
  for (const horse of translatedHorses) {
    const name = normalizeName(horse.names[0]);
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  }
  return translatedHorses.map(horse => {
    const name = horse.names[0];
    return {
      ...horse,
      name,
      optionName: nameCounts.get(normalizeName(name)) > 1 ? `${name}（${horse.id}）` : name,
      aliases: new Map([...horse.aliases].map(alias => [normalizeName(alias), alias])),
      minOdds: Number.isFinite(horse.minOdds) ? horse.minOdds : null,
      years: Array.from(horse.years),
      jockeys: Array.from(horse.jockeys),
      trainers: Array.from(horse.trainers),
      owners: Array.from(horse.owners),
      winTracks: Array.from(horse.winTracks),
      sharedRaces: Array.from(horse.sharedRaces.values())
    };
  });
}

document.getElementById("setupForm").addEventListener("submit", event => {
  event.preventDefault();
  if (gameState.state !== "setup" || startButton.disabled) return;
  setupFeedback.textContent = "";
  const startYear = startYearInput.valueAsNumber;
  const endYear = endYearInput.valueAsNumber;
  const maxGuesses = document.getElementById("maxGuesses").valueAsNumber;
  const minG1Wins = minWinsInput.valueAsNumber;
  const easy = difficultyInput.value === "easy";
  const minimumWins = easy ? 0 : 1;

  if (!Number.isInteger(startYear) || !Number.isInteger(endYear) || startYear > endYear) {
    setupFeedback.textContent = "请输入有效的年份范围，起始年份须早于或等于结束年份。";
    return;
  }
  if (!Number.isSafeInteger(maxGuesses) || maxGuesses < 1) {
    setupFeedback.textContent = "最大猜测次数须为大于或等于 1 的整数。";
    return;
  }
  if (!Number.isSafeInteger(minG1Wins) || minG1Wins < minimumWins) {
    setupFeedback.textContent = `最少一级胜场须为大于或等于 ${minimumWins} 的整数。`;
    return;
  }

  const filteredHorses = gameState.horses.filter(horse =>
    (!easy || horse.appearsInUma)
    && horse.years.some(year => year >= startYear && year <= endYear)
    && horse.g1Wins >= minG1Wins
  );
  if (filteredHorses.length === 0) {
    setupFeedback.textContent = easy
      ? "没有符合条件的赛马娘登场赛驹，请调整年份或一级胜场门槛。"
      : "没有符合条件的赛驹，请扩大年份范围或降低一级胜场门槛。";
    return;
  }
  gameState.state = "playing";
  gameState.maxGuesses = maxGuesses;
  gameState.guessesLeft = maxGuesses;
  gameState.guesses = [];
  gameState.filteredHorses = filteredHorses;
  gameState.answerHorse = filteredHorses[Math.floor(Math.random() * filteredHorses.length)];

  setup.hidden = true;
  game.hidden = false;
  history.hidden = false;
  document.body.dataset.phase = "round";
  document.getElementById("roundRange").textContent = `${easy ? "简单" : "普通"} · ${startYear}–${endYear} 年 · ${filteredHorses.length.toLocaleString("zh-CN")} 匹候选赛驹`;
  updateAttempts();
  updateHorseList(filteredHorses);
  horseInput.focus();
});

function updateAttempts() {
  const meter = document.getElementById("attemptMeter");
  meter.max = gameState.maxGuesses;
  meter.value = gameState.guessesLeft;
  document.getElementById("guessesLeft").textContent = gameState.guessesLeft;
}

function updateHorseList(horses, query = "") {
  const dataList = document.getElementById("horseList");
  const options = document.createDocumentFragment();
  for (const horse of horses) {
    const matchingAlias = [...horse.aliases].find(([name]) => name.includes(query));
    if (query && !matchingAlias && !normalizeName(horse.optionName).includes(query)) continue;
    const option = document.createElement("option");
    option.value = horse.optionName;
    if (query && matchingAlias && matchingAlias[1] !== horse.optionName) option.label = matchingAlias[1];
    options.append(option);
  }
  dataList.replaceChildren(options);
}

horseInput.addEventListener("input", () => {
  guessFeedback.textContent = "";
  horseInput.removeAttribute("aria-invalid");
  updateHorseList(gameState.filteredHorses, normalizeName(horseInput.value));
});

document.getElementById("guessForm").addEventListener("submit", event => {
  event.preventDefault();
  if (gameState.state !== "playing") return;

  const guess = normalizeName(horseInput.value);
  const selectedHorse = gameState.filteredHorses.find(horse => normalizeName(horse.optionName) === guess);
  const aliasMatches = selectedHorse ? [] : gameState.filteredHorses.filter(horse => horse.aliases.has(guess));
  const horse = selectedHorse ?? (aliasMatches.length === 1 ? aliasMatches[0] : null);
  if (!horse) {
    if (aliasMatches.length > 1) {
      guessFeedback.textContent = "这个马名对应多匹赛驹，请从候选中选择。";
    } else {
      guessFeedback.textContent = guess ? "请从本局的候选赛驹中选择。" : "请输入赛驹名称。";
    }
    horseInput.setAttribute("aria-invalid", "true");
    horseInput.focus();
    return;
  }

  gameState.guesses.push(horse);
  gameState.guessesLeft -= 1;
  displayGuess(horse);
  updateAttempts();
  emptyHistory.hidden = true;
  tableWrap.hidden = false;
  historySummary.textContent = `已猜 ${gameState.guesses.length} 次 · 最新猜测在上方`;
  horseInput.value = "";
  updateHorseList(gameState.filteredHorses);

  const won = horse === gameState.answerHorse;
  if (won || gameState.guessesLeft === 0) {
    showResult(won);
  } else {
    horseInput.focus();
  }
});

function showResult(won) {
  gameState.state = "ended";
  game.hidden = true;
  ended.dataset.outcome = won ? "won" : "lost";

  const turn = gameState.guesses.length;
  const resultMessage = document.getElementById("resultMessage");
  const resultTurns = document.getElementById("resultTurns");
  const resultNote = document.getElementById("resultNote");
  const emblem = document.getElementById("resultEmblem");
  const finalTurn = turn > 1 && gameState.guessesLeft === 0;
  const result = won ? (finalTurn ? finalTurnWin : (winByTurn[turn - 1] ?? lateWin)) : lossResult;

  resultMessage.textContent = result.title;
  resultTurns.textContent = won ? `第 ${turn} 次猜中` : `${turn} 次机会已用完`;
  resultNote.textContent = result.note;
  emblem.textContent = result.emblem;
  resultTurns.hidden = resultNote.hidden = emblem.hidden = false;

  if (won) {
    ended.dataset.celebration = result.effect;
    if (result.particles) addCelebrationParticles(result.particles);
  }
  ended.dataset.race = result.race;
  ended.hidden = false;
  resultMessage.focus();
  revealAnswerAfterRace();
}

function revealAnswerAfterRace() {
  const roundGuesses = gameState.guesses;
  const reveal = () => {
    if (gameState.guesses !== roundGuesses) return;
    renderAnswer(gameState.answerHorse);
    answerPending.hidden = true;
    answerProfile.hidden = false;
  };

  const animations = raceReplay.getAnimations?.({ subtree: true }) ?? [];
  if (animations.length === 0) {
    reveal();
    return;
  }
  answerPending.hidden = false;
  Promise.allSettled(animations.map(animation => animation.finished)).then(reveal);
}

function formatRaceFinish(race) {
  if (race.status && race.status !== "正式名次") return race.status;
  const position = Number(race.finishPosition);
  if (Number.isSafeInteger(position) && position > 0) return `第 ${position} 名`;
  return race.finishPosition || "名次无记录";
}

function renderAnswer(horse) {
  const genderNames = { "牡": "牡马", "牝": "牝马", "セ": "骟马" };
  const fields = {
    answerName: horse.name,
    answerGender: genderNames[horse.gender] ?? "未知",
    answerG1Wins: horse.g1Wins,
    answerMinOdds: horse.minOdds ?? "无记录",
    answerYears: [...horse.years].sort((first, second) => first - second).join("、"),
    answerJockeys: horse.jockeys.join("、") || "无记录",
    answerTrainers: horse.trainers.join("、") || "无记录",
    answerOwners: horse.owners.join("、") || "无记录",
    answerTracks: horse.winTracks.join("、") || "无记录"
  };
  for (const [id, value] of Object.entries(fields)) {
    document.getElementById(id).textContent = value;
  }
  const answerNames = document.getElementById("answerNames");
  const otherNames = [...new Set(horse.names.filter(name => name && name !== horse.name))];
  answerNames.textContent = otherNames.join(" · ");
  answerNames.hidden = otherNames.length === 0;

  const races = document.createDocumentFragment();
  for (const race of [...horse.sharedRaces].sort((first, second) => second.date.localeCompare(first.date))) {
    const entry = document.createElement("li");
    entry.textContent = [race.date, race.name, race.grade, race.track].filter(Boolean).join(" · ");
    if (race.won) {
      const winner = document.createElement("span");
      winner.className = "answer-win";
      winner.textContent = "胜出";
      entry.append(winner);
    }
    const result = document.createElement("div");
    result.className = "answer-race-result";
    result.textContent = `${formatRaceFinish(race)} · 骑师 ${race.jockey || "无记录"}`;
    entry.append(result);
    races.append(entry);
  }
  document.getElementById("answerRaces").replaceChildren(races);
  document.getElementById("answerDetails").open = false;
}

function addCelebrationParticles(count) {
  const particles = document.createDocumentFragment();
  for (let index = 0; index < count; index += 1) {
    const particle = document.createElement("span");
    const angle = index * (2 * Math.PI / count);
    const distance = 30 + (index % 5) * 13;
    particle.className = "celebration-particle";
    particle.style.setProperty("--particle-x", `${Math.round(Math.cos(angle) * distance)}px`);
    particle.style.setProperty("--particle-y", `${Math.round(Math.sin(angle) * distance + 36)}px`);
    particle.style.setProperty("--particle-spin", `${140 + (index % 7) * 55}deg`);
    particle.style.setProperty("--particle-delay", `${(index % 4) * 48}ms`);
    particles.append(particle);
  }
  resultEffects.replaceChildren(particles);
}

// 重新开始
document.getElementById("restartGame").addEventListener("click", () => {
  gameState.state = "setup";
  gameState.guesses = [];
  gameState.guessesLeft = 0;
  gameState.answerHorse = null;
  setup.hidden = false;
  game.hidden = true;
  ended.hidden = true;
  answerProfile.hidden = true;
  answerPending.hidden = true;
  delete ended.dataset.outcome;
  delete ended.dataset.celebration;
  delete ended.dataset.race;
  resultEffects.replaceChildren();
  history.hidden = true;
  tableWrap.hidden = true;
  emptyHistory.hidden = false;
  historySummary.textContent = "还没有猜测";
  tableBody.replaceChildren();
  guessFeedback.textContent = "";
  delete document.body.dataset.phase;
  document.getElementById("setupTitle").focus();
});

// 显示猜测结果
function displayGuess(horse) {
  const answer = gameState.answerHorse;
  const row = document.createElement("tr");
  row.setAttribute("role", "row");

  const name = document.createElement("th");
  name.scope = "row";
  name.setAttribute("role", "rowheader");
  name.className = "horse-name";
  name.textContent = horse.name;
  row.append(name);

  const yearRange = `${Math.min(...horse.years)}–${Math.max(...horse.years)}`;
  const genderClue = horse.gender !== "未知" && horse.gender === answer.gender
    ? { tone: "match", symbol: "✓", label: "相同" } : {};
  const oddsClue = horse.minOdds !== null && answer.minOdds !== null ? compareNumber(horse.minOdds, answer.minOdds) : {};
  const columns = [
    ["性别", clueBadge(horse.gender, genderClue)],
    ["一级胜场", clueBadge(horse.g1Wins, compareNumber(horse.g1Wins, answer.g1Wins))],
    ["最低赔率", clueBadge(horse.minOdds ?? "无记录", oddsClue)],
    ["参赛年份", clueBadge(yearRange, compareYears(horse.years, answer.years))],
    ["赛驹特征", getFeatures(horse)],
    ["同场比赛", getSharedRaces(horse, answer).join("、") || "无"]
  ];
  for (const [label, content] of columns) {
    const cell = document.createElement("td");
    cell.dataset.label = label;
    cell.setAttribute("role", "cell");
    cell.append(content);
    row.append(cell);
  }
  tableBody.prepend(row);
}

function clueBadge(value, { tone, symbol, label }) {
  const badge = document.createElement("span");
  badge.className = tone ? `clue ${tone}` : "clue";
  badge.textContent = value;
  if (symbol) {
    const mark = document.createElement("span");
    mark.className = "clue-symbol";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = symbol;
    const description = document.createElement("span");
    description.className = "sr-only";
    description.textContent = `（${label}）`;
    badge.title = label;
    badge.append(mark, description);
  }
  return badge;
}

function compareNumber(value, answerValue) {
  const veryCloseThreshold = answerValue * 0.1;
  const slightlyCloseThreshold = answerValue * 0.2;
  const diff = Math.abs(value - answerValue);
  if (diff === 0) return { tone: "match", symbol: "✓", label: "相同" };
  if (diff <= veryCloseThreshold) return { tone: "match", symbol: "≈", label: "很接近" };
  if (diff <= slightlyCloseThreshold) return { tone: "near", symbol: "≈", label: "接近" };
  return value < answerValue
    ? { tone: "higher", symbol: "↑", label: "答案更高" }
    : { tone: "lower", symbol: "↓", label: "答案更低" };
}

function compareYears(years, answerYears) {
  const mid = years.reduce((a, b) => a + b, 0) / years.length;
  const answerMid = answerYears.reduce((a, b) => a + b, 0) / answerYears.length;
  const diff = Math.abs(mid - answerMid);
  if (diff <= 1) return { tone: "match", symbol: "≈", label: "很接近" };
  if (diff <= 2) return { tone: "near", symbol: "≈", label: "接近" };
  return mid < answerMid
    ? { tone: "higher", symbol: "↑", label: "答案更晚" }
    : { tone: "lower", symbol: "↓", label: "答案更早" };
}

function getFeatures(horse) {
  const features = [
    ...horse.jockeys.map(value => ({ type: "骑手", value })),
    ...horse.trainers.map(value => ({ type: "练马师", value })),
    ...horse.owners.map(value => ({ type: "马主", value })),
    ...horse.winRaces.map(race => ({ type: "获胜比赛", value: race.name, seriesId: race.seriesId })),
    ...horse.winTracks.map(value => ({ type: "胜出赛场", value }))
  ];
  if (!features.length) return "无";

  const list = document.createElement("div");
  list.className = "feature-list";
  for (const { type, value, seriesId } of features) {
    const matched = checkFeatureMatch(type, value, seriesId);
    const tag = document.createElement("span");
    tag.className = matched ? "clue match" : "clue";
    const category = document.createElement("span");
    category.className = "feature-type";
    category.textContent = type;
    tag.append(category, ` ${value}`);
    if (matched) {
      const mark = document.createElement("span");
      mark.textContent = " ✓";
      mark.setAttribute("aria-label", "与答案相同");
      tag.append(mark);
    }
    list.append(tag);
  }
  return list;
}

function checkFeatureMatch(type, value, seriesId) {
  if (!gameState.answerHorse) return false;
  if (type === "骑手" && (gameState.answerHorse.jockeys || []).includes(value)) return true;
  if (type === "练马师" && (gameState.answerHorse.trainers || []).includes(value)) return true;
  if (type === "马主" && (gameState.answerHorse.owners || []).includes(value)) return true;
  if (type === "获胜比赛" && (gameState.answerHorse.winRaces || []).some(race => race.seriesId === seriesId)) return true;
  if (type === "胜出赛场" && (gameState.answerHorse.winTracks || []).includes(value)) return true;
  return false;
}

function getSharedRaces(horse, answerHorse) {
  if (!horse || !answerHorse) return [];
  const answerRaces = new Set(answerHorse.sharedRaces.map(race => race.id));
  return horse.sharedRaces
    .filter(race => answerRaces.has(race.id))
    .map(race => race.name);
}

loadLocalDataset();
