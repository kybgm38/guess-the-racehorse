"use strict";

const get = id => document.getElementById(id);
const languages = ["中文", "日文", "英文"];
const deck = get("deck");
let horses;
let cards;
let selected;
let matched;
let attempts;
let streak;
let best;
let easy;
let size;

function readHorses(table) {
  const fields = ["马名（中文）", "马名（日文）", "马名（英文）"];
  const ids = new Set();
  const seen = fields.map(() => new Set());
  const result = [];
  for (const row of table.rows) {
    const id = row[table.columns.indexOf("赛驹 ID")];
    const names = fields.map(field => row[table.columns.indexOf(field)]?.trim().replace(/\s+/g, " "));
    if (!id || ids.has(id) || names.some(name => !name)) continue;
    const keys = names.map(name => name.normalize("NFKC").toLowerCase());
    if (keys.some((key, i) => seen[i].has(key))) continue;
    ids.add(id);
    keys.forEach((key, i) => seen[i].add(key));
    result.push({ id, names, familiar: row[table.columns.indexOf("赛马娘可育成")] === "是" });
  }
  return result;
}

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function show(card, state) {
  const { button, horse, column, row } = card;
  const visible = state !== "hidden" || (easy && column === 0);
  button.className = "tile";
  button.disabled = state === "done";
  button.setAttribute("aria-pressed", String(state === "picked" || state === "pair"));
  if (state === "done") {
    button.classList.add("done");
    button.textContent = "✓ " + horse.names[column];
  } else {
    button.textContent = visible ? horse.names[column] : "♞";
    if (visible) button.classList.add("face");
    if (state !== "hidden") button.classList.add(state);
    if (state === "picked" && !(easy && column === 0)) button.classList.add("reveal");
  }
  const label = state === "done" ? "已集齐 " + horse.names[0] : visible ? button.textContent : "暗牌";
  button.setAttribute("aria-label", languages[column] + "第" + (row + 1) + "张，" + label);
}

function updateStats() {
  get("count").textContent = "集齐 " + matched + " / " + size;
  get("moves").textContent = attempts + " 次尝试";
  get("streak").textContent = "最高连中 " + best;
}

function collect(horse) {
  matched++;
  streak++;
  best = Math.max(best, streak);
  selected.forEach(card => show(card, "done"));
  selected = [];
  const trio = document.createElement("div");
  trio.className = "trio";
  for (const name of horse.names) {
    const span = document.createElement("span");
    span.textContent = name;
    trio.append(span);
  }
  get("collection").hidden = false;
  get("matches").append(trio);
  if (matched === size) {
    get("table").hidden = true;
    get("again").hidden = false;
    get("hint").textContent = attempts === size ? "完美通关！每次都配对成功。" : "全部集齐！共用 " + attempts + " 次尝试。";
    get("again").focus({ preventScroll: true });
  } else {
    get("hint").textContent = "集齐「" + horse.names[0] + "」！" + (streak > 1 ? streak + " 连中！" : "继续翻牌。");
  }
}

function flip(card) {
  if (card.button.disabled) return;
  // Leave a miss visible until the next move so players can study the names.
  if (selected.length === 3) {
    selected.forEach(item => show(item, "hidden"));
    selected = [];
  }
  if (selected.some(item => item.column === card.column)) {
    get("hint").textContent = "这一列已选，请翻其他列。";
    return;
  }
  selected.push(card);
  show(card, "picked");
  if (selected.length < 3) {
    const remaining = languages.filter((_, i) => !selected.some(item => item.column === i));
    get("hint").textContent = "还需选择" + remaining.join("和") + "牌。";
    return;
  }
  attempts++;
  if (selected.every(item => item.horse === card.horse)) {
    collect(card.horse);
  } else {
    streak = 0;
    const pair = selected.filter(item => selected.some(other => item !== other && item.horse === other.horse));
    pair.forEach(item => show(item, "pair"));
    get("hint").textContent = (pair.length ? "打勾的两张属于同一匹马。" : "这三张属于不同的马。") + "点牌开始下一次。";
  }
  updateStats();
}

function deal() {
  easy = get("mode").value === "easy";
  size = get("mode").value === "hard" ? 6 : 4;
  const familiar = horses.filter(horse => horse.familiar);
  const hand = shuffle(easy && familiar.length >= size ? familiar : horses).slice(0, size);
  const columns = languages.map(() => shuffle(hand));
  selected = [];
  cards = [];
  attempts = matched = streak = best = 0;
  deck.replaceChildren();
  get("matches").replaceChildren();
  get("table").hidden = false;
  get("again").hidden = get("collection").hidden = true;
  get("hint").textContent = easy ? "中文牌也要点选，三列顺序不限。" : "任选一列开始，记住翻过的马名和位置。";
  for (let row = 0; row < size; row++) {
    columns.forEach((columnCards, column) => {
      const button = document.createElement("button");
      const card = { horse: columnCards[row], row, column, button };
      button.onclick = () => flip(card);
      show(card, "hidden");
      cards.push(card);
      deck.append(button);
    });
  }
  updateStats();
}

try {
  horses = readHorses(globalThis.raceWorkbook.profiles);
  if (horses.length < 6) throw new Error("三语马名不足");
  get("mode").onchange = deal;
  get("deal").onclick = deal;
  get("again").onclick = () => {
    deal();
    cards[0].button.focus();
  };
  deal();
  get("notice").hidden = true;
  get("game").hidden = false;
} catch (error) {
  console.error(error);
  get("notice").textContent = "无法发牌，请检查本地题库中的三语马名。";
}
