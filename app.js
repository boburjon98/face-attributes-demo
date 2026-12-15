import { Human } from "https://cdn.jsdelivr.net/npm/@vladmandic/human@3.3.5/dist/human.esm.js";

const video = document.getElementById("video");
const canvas = document.getElementById("overlay");
const statusEl = document.getElementById("status");
const ageEl = document.getElementById("age");
const sexEl = document.getElementById("sex");
const raceEl = document.getElementById("race");
const moodEl = document.getElementById("mood");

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
    // age + sex
    description: { enabled: true, skipFrames: 0, skipTime: 0, minConfidence: 0.05 },
    // mood
    emotion: { enabled: true, skipFrames: 0, skipTime: 0, minConfidence: 0.05 },
    // race (optional weights hosted separately)
    gear: {
      enabled: true,
      skipFrames: 0,
      skipTime: 0,
      minConfidence: 0.05,
      modelPath: "https://vladmandic.github.io/human-models/models/gear.json",
    },
  },
});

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

function resetCards() {
  ageEl.textContent = "—";
  sexEl.textContent = "—";
  raceEl.textContent = "—";
  moodEl.textContent = "—";
}

function renderFace(face) {
  if (typeof face.age === "number" && Number.isFinite(face.age)) {
    ageEl.textContent = `~${Math.round(face.age)} yrs`;
  } else {
    ageEl.textContent = "—";
  }

  if (face.gender && face.gender !== "unknown") {
    const conf =
      typeof face.genderScore === "number" ? ` · ${pct(face.genderScore)}` : "";
    sexEl.textContent = `${face.gender}${conf}`;
  } else {
    sexEl.textContent = "—";
  }

  const race = topRace(face.race);
  raceEl.textContent = race ? `${race.race} · ${pct(race.score)}` : "—";

  const mood = topEmotion(face.emotion);
  moodEl.textContent = mood ? `${mood.emotion} · ${pct(mood.score)}` : "—";
}

function draw(face) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!face?.box || !video.videoWidth) return;

  const [x, y, w, h] = face.box;
  const scaleX = canvas.width / video.videoWidth;
  const scaleY = canvas.height / video.videoHeight;

  ctx.strokeStyle = "#3dd6c6";
  ctx.lineWidth = 2;
  ctx.strokeRect(x * scaleX, y * scaleY, w * scaleX, h * scaleY);

  if (Array.isArray(face.mesh)) {
    ctx.fillStyle = "rgba(61, 214, 198, 0.55)";
    for (const point of face.mesh) {
      ctx.beginPath();
      ctx.arc(point[0] * scaleX, point[1] * scaleY, 1.2, 0, Math.PI * 2);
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

let busy = false;
async function tick() {
  if (busy || video.readyState < 2) return;
  busy = true;
  try {
    const result = await human.detect(video);
    const face = result.face?.[0];
    if (face) {
      renderFace(face);
      draw(face);
      statusEl.textContent = "Tracking 1 face · on-device";
    } else {
      resetCards();
      draw(null);
      statusEl.textContent = "No face in view";
    }
  } catch (err) {
    console.error(err);
    statusEl.textContent = "Detect error — check console";
  } finally {
    busy = false;
  }
}

async function main() {
  try {
    statusEl.textContent = "Loading models…";
    await human.load();
    const loaded = human.models.loaded();
    console.log("loaded models", loaded);
    statusEl.textContent = "Starting camera…";
    await setupCamera();
    syncCanvas();
    window.addEventListener("resize", syncCanvas);
    statusEl.textContent = "Ready";
    // fixed interval is more reliable than rAF for heavy TF.js work
    setInterval(tick, 250);
  } catch (err) {
    statusEl.textContent = "Camera/models failed — use HTTPS or localhost";
    console.error(err);
  }
}

main();
