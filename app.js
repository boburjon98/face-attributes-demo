import Human from "https://cdn.jsdelivr.net/npm/@vladmandic/human@3.3.5/+esm";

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
  wasmPath: "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-wasm@4.22.0/dist/",
  cacheSensitivity: 0,
  filter: { enabled: false },
  gesture: { enabled: false },
  body: { enabled: false },
  hand: { enabled: false },
  object: { enabled: false },
  segmentation: { enabled: false },
  face: {
    enabled: true,
    detector: { rotation: false, maxDetected: 1, minConfidence: 0.5 },
    mesh: { enabled: true },
    iris: { enabled: false },
    description: { enabled: false },
    emotion: { enabled: true },
    age: { enabled: true },
    gender: { enabled: true },
    race: { enabled: true },
  },
});

function topLabel(scores) {
  if (!scores || typeof scores !== "object") return null;
  let best = null;
  let bestScore = -1;
  for (const [label, score] of Object.entries(scores)) {
    if (typeof score === "number" && score > bestScore) {
      best = label;
      bestScore = score;
    }
  }
  return best ? { label: best, score: bestScore } : null;
}

function pct(n) {
  return `${Math.round((n || 0) * 100)}%`;
}

function resetCards() {
  ageEl.textContent = "—";
  sexEl.textContent = "—";
  raceEl.textContent = "—";
  moodEl.textContent = "—";
}

function renderFace(face) {
  if (typeof face.age === "number") {
    ageEl.textContent = `~${Math.round(face.age)} yrs`;
  } else {
    ageEl.textContent = "—";
  }

  if (face.gender) {
    const conf =
      typeof face.genderScore === "number" ? ` · ${pct(face.genderScore)}` : "";
    sexEl.textContent = `${face.gender}${conf}`;
  } else {
    sexEl.textContent = "—";
  }

  const race = topLabel(face.race);
  raceEl.textContent = race ? `${race.label} · ${pct(race.score)}` : "—";

  const mood = topLabel(face.emotion);
  moodEl.textContent = mood ? `${mood.label} · ${pct(mood.score)}` : "—";
}

function draw(face) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!face?.box) return;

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

async function loop() {
  if (video.readyState >= 2) {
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
  }
  requestAnimationFrame(loop);
}

async function main() {
  try {
    statusEl.textContent = "Loading models…";
    await human.load();
    await human.warmup();
    statusEl.textContent = "Starting camera…";
    await setupCamera();
    syncCanvas();
    window.addEventListener("resize", syncCanvas);
    statusEl.textContent = "Ready";
    loop();
  } catch (err) {
    statusEl.textContent = "Camera/models failed — use HTTPS or localhost";
    console.error(err);
  }
}

main();
