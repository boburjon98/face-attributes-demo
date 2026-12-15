import { Human } from "https://cdn.jsdelivr.net/npm/@vladmandic/human@3.3.5/dist/human.esm.js";

const SAMPLE_TARGET = 16;
const TICK_MS = 1000;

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

let samples = [];
let finalized = false;
let busy = false;
let timerId = null;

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
  progressLabel.textContent = finalized ? "Complete" : `Sampling ${count}/${SAMPLE_TARGET}`;
}

function stopTimer() {
  if (timerId != null) {
    clearInterval(timerId);
    timerId = null;
  }
}

function startTimer() {
  stopTimer();
  timerId = setInterval(tick, TICK_MS);
}

function finalize() {
  if (finalized) return;
  finalized = true;
  stopTimer();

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
  statusEl.textContent = "Final average locked";
  rescanBtn.disabled = false;
}

function pushSample(face) {
  if (finalized) return;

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
  // Cards stay on "…" until finalize — never paint live numbers.

  if (samples.length >= SAMPLE_TARGET) {
    finalize();
  } else {
    statusEl.textContent = `Collecting samples… ${samples.length}/${SAMPLE_TARGET}`;
  }
}

function startScan() {
  samples = [];
  finalized = false;
  rescanBtn.disabled = true;
  verdict.hidden = true;
  cards.querySelectorAll(".card").forEach((c) => c.classList.remove("locked"));
  showWaitingCards();
  setProgress(0);
  statusEl.textContent = "Face the camera — numbers stay hidden until the average is ready";
  startTimer();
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
  if (finalized || busy || video.readyState < 2) return;
  busy = true;
  try {
    const result = await human.detect(video);
    const face = result.face?.[0];
    if (face) {
      draw(face);
      pushSample(face);
    } else {
      draw(null);
      statusEl.textContent = "No face in view — scanning paused";
    }
  } catch (err) {
    console.error(err);
    statusEl.textContent = "Detect error — check console";
  } finally {
    busy = false;
  }
}

rescanBtn.addEventListener("click", () => startScan());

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
  } catch (err) {
    statusEl.textContent = "Camera/models failed — use HTTPS or localhost";
    console.error(err);
  }
}

main();
