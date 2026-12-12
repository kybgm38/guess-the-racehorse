"use strict";

const pairCount = 4;
const colors = ["#14654c", "#975318", "#3a60a3", "#86518b"];
const get = id => document.getElementById(id);
const board = get("pairs");

function buildRaces(table) {
  const races = new Map();
  for (const row of table.rows) {
    const field = name => row[table.columns.indexOf(name)];
    const id = field("赛事 ID");
    const horse = field("马名（中文）")?.trim();
    const raw = field("騎手")?.trim().normalize("NFKC").replace(/\s+/g, " ");
    const rider = jockeyAliases.get(raw) ?? raw;
    if (!id || !horse || !rider || field("名次状态") !== "正式名次") continue;
    if (!races.has(id)) {
      races.set(id, {
        name: field("赛事（中文）") || field("レース名"),
        date: field("レース日付"),
        track: field("马场（中文）") || field("競馬場名"),
        pairs: []
      });
    }
    const pairs = races.get(id).pairs;
    if (!pairs.some(pair => pair.horse === horse || pair.rider === rider)) {
      pairs.push({ horse, rider });
    }
  }
  return [...races.values()].filter(item => item.pairs.length >= pairCount);
}

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

let races;
let race;
let horses;
let riders;
let links;
let selected;
let finished;
const buttons = [];

function start() {
  const pool = races.length > 1 ? races.filter(item => item !== race) : races;
  race = pool[Math.floor(Math.random() * pool.length)];
  horses = shuffle(race.pairs).slice(0, pairCount);
  riders = shuffle(horses);
  if (riders.every((pair, i) => pair === horses[i])) riders.push(riders.shift());
  get("venue").textContent = [race.date, race.track].filter(Boolean).join(" · ");
  get("race").textContent = race.name;
  board.replaceChildren();
  buttons.length = 0;
  for (let i = 0; i < pairCount; i++) {
    for (const side of ["horse", "rider"]) {
      const button = document.createElement("button");
      button.textContent = side === "horse" ? horses[i].horse : riders[i].rider;
      const endpoint = { side, index: i, button };
      button.onclick = () => choose(endpoint);
      buttons.push(endpoint);
      board.append(button);
    }
  }
  finished = false;
  get("review").hidden = get("again").hidden = true;
  get("controls").hidden = false;
  resetLinks();
}

function resetLinks() {
  selected = null;
  links = new Map();
  render();
}

function choose(point) {
  if (finished) return;
  if (!selected || selected.side === point.side) {
    selected = selected === point ? null : point;
  } else {
    const horse = point.side === "horse" ? point.index : selected.index;
    const rider = point.side === "rider" ? point.index : selected.index;
    const oldRider = links.get(horse);
    const oldHorse = [...links.keys()].find(i => links.get(i) === rider);
    links.delete(horse);
    links.delete(oldHorse);
    if (oldRider !== rider) {
      links.set(horse, rider);
      if (oldHorse !== undefined && oldRider !== undefined) links.set(oldHorse, oldRider);
    }
    selected = null;
  }
  render();
}

function isCorrect(i) {
  return horses[i] === riders[links.get(i)];
}

function color(i) {
  if (!finished) return colors[i];
  return isCorrect(i) ? "#14654c" : "#b0402b";
}

function drawLines() {
  board.querySelectorAll("i").forEach(line => line.remove());
  for (const [left, right] of links) {
    const from = buttons[left * 2].button;
    const to = buttons[right * 2 + 1].button;
    const x = from.offsetLeft + from.offsetWidth;
    const y = from.offsetTop + from.offsetHeight / 2;
    const dx = to.offsetLeft - x;
    const dy = to.offsetTop + to.offsetHeight / 2 - y;
    const line = document.createElement("i");
    Object.assign(line.style, {
      left: x + "px", top: (y - 1.5) + "px",
      width: Math.hypot(dx, dy) + "px",
      transform: "rotate(" + Math.atan2(dy, dx) + "rad)",
      background: color(left)
    });
    board.append(line);
  }
}

function render() {
  for (const point of buttons) {
    const { side, index, button } = point;
    const left = side === "horse" ? index : [...links.keys()].find(i => links.get(i) === index);
    const linked = links.has(left);
    button.disabled = finished;
    button.setAttribute("aria-pressed", String(point === selected));
    button.classList.toggle("linked", linked);
    button.style.setProperty("--color", linked ? color(left) : "#697a70");
    button.dataset.mark = linked ? String(left + 1) : "";
    button.setAttribute("aria-label", button.textContent + (linked ? "，连线 " + (left + 1) : "，未配对"));
  }
  drawLines();
  get("clear").disabled = !links.size && !selected;
  get("submit").disabled = links.size !== pairCount;
  if (selected) {
    get("hint").textContent = "已选 " + selected.button.textContent + "，请选择" + (selected.side === "horse" ? "骑手" : "赛驹");
  } else {
    get("hint").textContent = "已连 " + links.size + " / 4 对 · 重选可改配，重复同一对可取消";
  }
}

function submit() {
  if (finished || links.size !== pairCount) return;
  selected = null;
  finished = true;
  render();
  const review = get("review");
  review.replaceChildren();
  let score = 0;
  horses.forEach(({ horse, rider }, i) => {
    const line = document.createElement("div");
    const correct = isCorrect(i);
    if (correct) score++;
    line.className = correct ? "line" : "line error";
    line.textContent = (correct ? "✓ " : "× ") + horse + " · " + rider;
    if (!correct) line.textContent += "（你选了 " + riders[links.get(i)].rider + "）";
    review.append(line);
  });
  get("hint").textContent = score === pairCount ? "四对全中！" : "答对 " + score + " / 4 对 · 正确搭档如下";
  get("controls").hidden = true;
  review.hidden = get("again").hidden = false;
  get("again").focus({ preventScroll: true });
}

get("clear").onclick = resetLinks;
get("submit").onclick = submit;
get("again").onclick = () => {
  start();
  get("race").focus();
};

try {
  races = buildRaces(globalThis.raceWorkbook.results);
  if (!races.length) throw new Error("题库中没有足够的骑乘记录");
  get("board").hidden = false;
  start();
  new ResizeObserver(drawLines).observe(board);
  get("notice").hidden = true;
} catch (error) {
  console.error(error);
  get("board").hidden = true;
  get("notice").textContent = "无法生成连线题，请检查本地题库和骑手名单。";
}
