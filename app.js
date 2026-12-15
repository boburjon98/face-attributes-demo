import { Human } from "https://cdn.jsdelivr.net/npm/@vladmandic/human@3.3.5/dist/human.esm.js";

const SAMPLE_TARGET = 12;
const TICK_MS = 1000;
const CYCLE_MS = 60_000; // auto-scan every 1 minute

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
const nextScanEl = document.getElementById("nextScan");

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
    mesh: { enabled: false },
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

/** @type {'idle'|'sampling'|'holding'} */
let phase = "idle";
let samples = [];
let busy = false;
let lastFace = null;
let cycleStartedAt = 0;
let holdUntil = 0;
let detectTimer = null;
let uiTimer = null;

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

function summarize() {
  const ages = samples.map((s) => s.age).filter((n) => typeof n === "number");
  return {
    avgAge: average(ages),
    sexVote: majority(
      samples.filter((s) => s.sex).map((s) => ({ label: s.sex, weight: s.sexScore || 1 }))
    ),
    raceVote: majority(
      samples.filter((s) => s.race).map((s) => ({ label: s.race, weight: s.raceScore || 1 }))
    ),
    moodVote: majority(
      samples.filter((s) => s.mood).map((s) => ({ label: s.mood, weight: s.moodScore || 1 }))
    ),
  };
}

function showWaitingCards() {
  ageEl.textContent = "…";
  sexEl.textContent = "…";
  raceEl.textContent = "…";
  moodEl.textContent = "…";
}

function paintFinalCards() {
  const { avgAge, sexVote, raceVote, moodVote } = summarize();
  ageEl.textContent = avgAge == null ? "—" : `${Math.round(avgAge)}`;
  sexEl.textContent = sexVote ? sexVote.label : "—";
  raceEl.textContent = raceVote ? raceVote.label : "—";
  moodEl.textContent = moodVote ? moodVote.label : "—";
}

function setProgress(count) {
  const p = Math.min(100, Math.round((count / SAMPLE_TARGET) * 100));
  progressWrap.hidden = false;
  progressFill.style.width = `${p}%`;
  progressPct.textContent = `${p}%`;
  if (phase === "sampling") {
    progressLabel.textContent = `Sampling ${count}/${SAMPLE_TARGET}`;
  } else if (phase === "holding") {
    progressLabel.textContent = "Average locked";
  } else {
    progressLabel.textContent = "Waiting";
  }
}

function formatCountdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}:${String(r).padStart(2, "0")}` : `${r}s`;
}

function updateNextScanLabel() {
  if (!nextScanEl) return;
  if (phase === "sampling") {
    nextScanEl.textContent = "Auto-scan in progress…";
    return;
  }
  const left = holdUntil - Date.now();
  nextScanEl.textContent =
    left > 0
      ? `Next auto-scan in ${formatCountdown(left)}`
      : "Starting next auto-scan…";
}

function beginSampling() {
  phase = "sampling";
  samples = [];
  cycleStartedAt = Date.now();
  holdUntil = cycleStartedAt + CYCLE_MS;
  rescanBtn.disabled = true;
  cards.querySelectorAll(".card").forEach((c) => c.classList.remove("locked"));
  showWaitingCards();
  setProgress(0);
  verdict.hidden = true;
  statusEl.textContent = "Tracking — collecting samples for average";
  updateNextScanLabel();
}

function finalizeAverage() {
  if (phase !== "sampling") return;
  phase = "holding";

  // Keep the 1-minute cadence from cycle start.
  holdUntil = cycleStartedAt + CYCLE_MS;
  if (holdUntil <= Date.now()) {
    holdUntil = Date.now() + 5_000;
  }

  cards.querySelectorAll(".card").forEach((c) => c.classList.add("locked"));
  paintFinalCards();
  setProgress(SAMPLE_TARGET);

  const { avgAge, sexVote, raceVote, moodVote } = summarize();
  const agePart = avgAge == null ? "age unknown" : `about ${Math.round(avgAge)} years old`;
  const sexPart = sexVote ? sexVote.label : "sex unknown";
  const racePart = raceVote ? raceVote.label : "race unknown";
  const moodPart = moodVote ? moodVote.label : "mood unknown";

  verdict.hidden = false;
  verdictText.textContent = `Average of ${samples.length} samples: ${agePart}, ${sexPart}, ${racePart}, mood ${moodPart}.`;
  statusEl.textContent = "Tracking — average locked until next auto-scan";
  rescanBtn.disabled = false;
  updateNextScanLabel();
}

function pushSample(face) {
  if (phase !== "sampling") return;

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

  if (row.age == null && !row.sex && !row.race && !row.mood) return;

  samples.push(row);
  setProgress(samples.length);

  if (samples.length >= SAMPLE_TARGET) {
    finalizeAverage();
  } else {
    statusEl.textContent = `Tracking — sampling ${samples.length}/${SAMPLE_TARGET}`;
  }
}

function draw(face) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!face?.box || !video.videoWidth) return;

  const [x, y, w, h] = face.box;
  const scaleX = canvas.width / video.videoWidth;
  const scaleY = canvas.height / video.videoHeight;

  ctx.strokeStyle = phase === "holding" ? "#7dffb3" : "#3dd6c6";
  ctx.lineWidth = 2;
  ctx.strokeRect(x * scaleX, y * scaleY, w * scaleX, h * scaleY);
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

async function detectTick() {
  if (busy || video.readyState < 2) return;
  busy = true;
  try {
    // While holding the average, keep tracking the face box but skip heavy attribute models.
    const result = await human.detect(video, {
      face: {
        description: { enabled: phase === "sampling" },
        emotion: { enabled: phase === "sampling" },
        gear: { enabled: phase === "sampling" },
      },
    });
    const face = result.face?.[0] || null;
    lastFace = face;
    draw(face);
    if (face && phase === "sampling") {
      pushSample(face);
    } else if (!face && phase === "sampling") {
      statusEl.textContent = "No face in view — sampling paused";
    }
  } catch (err) {
    console.error(err);
    statusEl.textContent = "Detect error — check console";
  } finally {
    busy = false;
  }
}

function uiTick() {
  updateNextScanLabel();
  if (phase === "holding" && Date.now() >= holdUntil) {
    beginSampling();
  }
  if (lastFace) draw(lastFace);
}

rescanBtn.addEventListener("click", () => {
  beginSampling();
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

    beginSampling();
    detectTimer = setInterval(detectTick, TICK_MS);
    uiTimer = setInterval(uiTick, 250);
  } catch (err) {
    statusEl.textContent = "Camera/models failed — use HTTPS or localhost";
    console.error(err);
  }
}

main();
