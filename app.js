import { Human } from "https://cdn.jsdelivr.net/npm/@vladmandic/human@3.3.5/dist/human.esm.js";

const SAMPLE_TARGET = 20; // ~5s at 250ms
const TICK_MS = 250;

const video = document.getElementById("video");
const canvas = document.getElementById("overlay");
const statusEl = document.getElementById("status");
const ageEl = document.getElementById("age");
const sexEl = document.getElementById("sex");
const raceEl = document.getElementById("race");
const moodEl = document.getElementById("mood");
const progressWrap = document.getElementById("progressWrap");
const progressFill = document.getElementById("progressFill");
const progressLabel = document.getElementById("progressLabel");
const progressPct = document.getElementById("progressPct");
const verdict = document.getElementById("verdict");
const verdictText = document.getElementById("verdictText");
const rescanBtn = document.getElementById("rescanBtn");
const cards = document.getElementById("cards");

const human = new Human({
  modelBasePath: "https://cdn.jsdelivr.net/npm/@vladmandic/human@3.3.5/models",
  backend: "webgl",
  warmup: "none",
  cacheSensitivity: 0,
  debug: false,
  filter: { enabled: false },
  gesture: { enabled: false },
  body: { enabled: false },
  hand: { enabled: false },
  object: { enabled: false },
  segmentation: { enabled: false },
  face: {
    enabled: true,
    detector: {
      rotation: false,
      maxDetected: 1,
      minConfidence: 0.3,
      skipFrames: 0,
      skipTime: 0,
    },
    mesh: { enabled: true },
    iris: { enabled: false },
    attention: { enabled: false },
    antispoof: { enabled: false },
    liveness: { enabled: false },
    description: { enabled: true, skipFrames: 0, skipTime: 0, minConfidence: 0.05 },
    emotion: { enabled: true, skipFrames: 0, skipTime: 0, minConfidence: 0.05 },
    gear: {
      enabled: true,
      skipFrames: 0,
      skipTime: 0,
      minConfidence: 0.05,
      modelPath: "https://vladmandic.github.io/human-models/models/gear.json",
    },
  },
});

let samples = [];
let finalized = false;
let busy = false;
let timer = null;

function pct(n) {
  return `${Math.round((Number(n) || 0) * 100)}%`;
}

function topEmotion(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  return list.reduce((a, b) => (b.score > a.score ? b : a));
}

function topRace(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  return list.reduce((a, b) => (b.score > a.score ? b : a));
}

function average(nums) {
  if (!nums.length) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function majority(votes) {
  const score = new Map();
  for (const { label, weight = 1 } of votes) {
    if (!label) continue;
    score.set(label, (score.get(label) || 0) + weight);
  }
  let best = null;
  let bestScore = -1;
  for (const [label, w] of score) {
    if (w > bestScore) {
      best = label;
      bestScore = w;
    }
  }
  return best ? { label: best, score: bestScore } : null;
}

function resetCards() {
  ageEl.textContent = "—";
  sexEl.textContent = "—";
  raceEl.textContent = "—";
  moodEl.textContent = "—";
}

function setProgress(count) {
  const p = Math.min(100, Math.round((count / SAMPLE_TARGET) * 100));
  progressWrap.hidden = false;
  progressFill.style.width = `${p}%`;
  progressPct.textContent = `${p}%`;
  progressLabel.textContent = finalized
    ? "Done"
    : `Sampling ${count}/${SAMPLE_TARGET}`;
}

function showLiveAverage() {
  if (!samples.length) {
    resetCards();
    return;
  }

  const ages = samples.map((s) => s.age).filter((n) => typeof n === "number");
  const avgAge = average(ages);
  ageEl.textContent = avgAge == null ? "—" : `~${Math.round(avgAge)} yrs`;

  const sexVote = majority(
    samples
      .filter((s) => s.sex)
      .map((s) => ({ label: s.sex, weight: s.sexScore || 1 }))
  );
  sexEl.textContent = sexVote ? `${sexVote.label}` : "—";

  const raceVote = majority(
    samples
      .filter((s) => s.race)
      .map((s) => ({ label: s.race, weight: s.raceScore || 1 }))
  );
  raceEl.textContent = raceVote ? `${raceVote.label}` : "—";

  const moodVote = majority(
    samples
      .filter((s) => s.mood)
      .map((s) => ({ label: s.mood, weight: s.moodScore || 1 }))
  );
  moodEl.textContent = moodVote ? `${moodVote.label}` : "—";
}

function finalize() {
  finalized = true;
  cards.querySelectorAll(".card").forEach((c) => c.classList.add("locked"));
  showLiveAverage();
  setProgress(SAMPLE_TARGET);

  const ages = samples.map((s) => s.age).filter((n) => typeof n === "number");
  const avgAge = average(ages);
  const sexVote = majority(
    samples.filter((s) => s.sex).map((s) => ({ label: s.sex, weight: s.sexScore || 1 }))
  );
  const raceVote = majority(
    samples.filter((s) => s.race).map((s) => ({ label: s.race, weight: s.raceScore || 1 }))
  );
  const moodVote = majority(
    samples.filter((s) => s.mood).map((s) => ({ label: s.mood, weight: s.moodScore || 1 }))
  );

  const agePart = avgAge == null ? "age noma’lum" : `~${Math.round(avgAge)} yosh`;
  const sexPart = sexVote ? sexVote.label : "sex noma’lum";
  const racePart = raceVote ? raceVote.label : "race noma’lum";
  const moodPart = moodVote ? moodVote.label : "mood noma’lum";

  verdict.hidden = false;
  verdictText.textContent = `${samples.length} ta namunadan o‘rtacha: ${agePart}, ${sexPart}, ${racePart}, kayfiyat — ${moodPart}.`;
  statusEl.textContent = "Final average ready";
  rescanBtn.disabled = false;
}

function pushSample(face) {
  const emotion = topEmotion(face.emotion);
  const race = topRace(face.race);
  const row = {
    age: typeof face.age === "number" && Number.isFinite(face.age) ? face.age : null,
    sex: face.gender && face.gender !== "unknown" ? face.gender : null,
    sexScore: typeof face.genderScore === "number" ? face.genderScore : 0,
    race: race?.race || null,
    raceScore: race?.score || 0,
    mood: emotion?.emotion || null,
    moodScore: emotion?.score || 0,
  };

  // skip empty frames so averages stay clean
  if (row.age == null && !row.sex && !row.race && !row.mood) return;

  samples.push(row);
  setProgress(samples.length);
  showLiveAverage();

  if (samples.length >= SAMPLE_TARGET) {
    finalize();
  } else {
    statusEl.textContent = `Yig‘ilmoqda… ${samples.length}/${SAMPLE_TARGET}`;
  }
}

function startScan() {
  samples = [];
  finalized = false;
  rescanBtn.disabled = true;
  verdict.hidden = true;
  cards.querySelectorAll(".card").forEach((c) => c.classList.remove("locked"));
  resetCards();
  setProgress(0);
  statusEl.textContent = "Yuzni kameraga tuting — o‘rtacha hisoblanadi";
}

function draw(face) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!face?.box || !video.videoWidth) return;

  const [x, y, w, h] = face.box;
  const scaleX = canvas.width / video.videoWidth;
  const scaleY = canvas.height / video.videoHeight;

  ctx.strokeStyle = finalized ? "#7dffb3" : "#3dd6c6";
  ctx.lineWidth = 2;
  ctx.strokeRect(x * scaleX, y * scaleY, w * scaleX, h * scaleY);

  if (Array.isArray(face.mesh) && !finalized) {
    ctx.fillStyle = "rgba(61, 214, 198, 0.45)";
    for (const point of face.mesh) {
      ctx.beginPath();
      ctx.arc(point[0] * scaleX, point[1] * scaleY, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

async function setupCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
}

function syncCanvas() {
  canvas.width = video.clientWidth;
  canvas.height = video.clientHeight;
}

async function tick() {
  if (busy || video.readyState < 2) return;
  busy = true;
  try {
    const result = await human.detect(video);
    const face = result.face?.[0];
    if (face) {
      draw(face);
      if (!finalized) pushSample(face);
    } else {
      draw(null);
      if (!finalized) {
        statusEl.textContent = "No face in view — scanning paused";
      }
    }
  } catch (err) {
    console.error(err);
    statusEl.textContent = "Detect error — check console";
  } finally {
    busy = false;
  }
}

rescanBtn.addEventListener("click", () => {
  startScan();
});

async function main() {
  try {
    statusEl.textContent = "Loading models…";
    await human.load();
    console.log("loaded models", human.models.loaded());
    statusEl.textContent = "Starting camera…";
    await setupCamera();
    syncCanvas();
    window.addEventListener("resize", syncCanvas);
    startScan();
    timer = setInterval(tick, TICK_MS);
  } catch (err) {
    statusEl.textContent = "Camera/models failed — use HTTPS or localhost";
    console.error(err);
  }
}

main();
