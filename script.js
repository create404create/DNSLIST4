const TCPA_API = "https://api.uspeoplesearch.site/tcpa/v1?x=";
const PROXY    = "https://api.allorigins.win/raw?url=";

const fileInput    = document.getElementById('fileInput');
const startBtn     = document.getElementById('startBtn');
const statusEl     = document.getElementById('status');
const resultsEl    = document.getElementById('results');
const stateSelect  = document.getElementById('stateSelect');

const dlDNC        = document.getElementById('dlDNC');
const dlClean      = document.getElementById('dlClean');
const dlStateDNC   = document.getElementById('dlStateDNC');
const dlStateClean = document.getElementById('dlStateClean');

let numbers       = [];
let dncByState    = {};
let cleanByState  = {};
let currentIndex  = 0;
let isRunning     = false;

const DELAY_MS    = 12000;   // 12 seconds
const TIMEOUT_MS  = 25000;
const MAX_RETRIES = 3;

fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    numbers = e.target.result
      .split(/\r?\n/)
      .map(n => n.trim())
      .filter(n => /^\d{10}$/.test(n));

    statusEl.textContent = `Loaded ${numbers.length} valid numbers. Click Start.`;
    startBtn.disabled = false;
  };
  reader.readAsText(file);
});

startBtn.addEventListener('click', async () => {
  if (isRunning || numbers.length === 0) return;

  isRunning = true;
  startBtn.disabled = true;
  fileInput.disabled = true;

  dncByState = {};
  cleanByState = {};
  currentIndex = 0;
  resultsEl.innerHTML = '';
  stateSelect.innerHTML = '<option value="">All States</option>';

  dlDNC.disabled = dlClean.disabled = true;
  dlStateDNC.disabled = dlStateClean.disabled = true;

  statusEl.textContent = `Starting... 0 / ${numbers.length}`;

  await processNext();
});

async function processNext() {
  if (currentIndex >= numbers.length) {
    finishProcessing();
    return;
  }

  const phone = numbers[currentIndex];
  let retries = 0;
  let success = false;

  while (retries < MAX_RETRIES && !success) {
    try {
      const data = await fetchTCPA(phone);
      const state = data.state || "Unknown";

      if (!dncByState[state]) dncByState[state] = [];
      if (!cleanByState[state]) cleanByState[state] = [];

      const isDNC = (data.ndnc === "Yes" || data.sdnc === "Yes");

      if (isDNC) {
        dncByState[state].push(phone);
        appendResult(phone, "DNC", state, "dnc");
      } else {
        cleanByState[state].push(phone);
        appendResult(phone, "Clean", state, "clean");
      }

      success = true;
    } catch (err) {
      retries++;
      appendResult(phone, `Error (retry ${retries}/${MAX_RETRIES})`, null, "error");
      console.error(err);

      if (retries < MAX_RETRIES) {
        await delay(4000);
      }
    }
  }

  if (!success) {
    appendResult(phone, "Failed after retries", null, "error");
  }

  currentIndex++;
  statusEl.textContent = `Processing... ${currentIndex} / ${numbers.length}`;

  setTimeout(processNext, DELAY_MS);
}

async function fetchTCPA(phone) {
  const url = TCPA_API + phone;
  const proxyUrl = PROXY + encodeURIComponent(url);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(proxyUrl, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error("Invalid JSON from API");
    }

    if (json.status !== "ok") {
      throw new Error("API returned non-ok status");
    }

    return json;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error("Request timeout");
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

function appendResult(phone, msg, state = "", type = "") {
  const p = document.createElement('p');
  p.innerHTML = `<strong>${phone}</strong> → ${msg}`;
  if (state) p.innerHTML += ` <small>(${state})</small>`;
  p.className = type;
  resultsEl.appendChild(p);
  resultsEl.scrollTop = resultsEl.scrollHeight;
}

function finishProcessing() {
  isRunning = false;
  startBtn.disabled = false;
  fileInput.disabled = false;
  statusEl.textContent = `Done! ${numbers.length} numbers processed.`;

  populateStates();
  dlDNC.disabled = false;
  dlClean.disabled = false;
  dlStateDNC.disabled = false;
  dlStateClean.disabled = false;
}

function populateStates() {
  const states = new Set([...Object.keys(dncByState), ...Object.keys(cleanByState)]);
  stateSelect.innerHTML = '<option value="">All States</option>';
  [...states].sort().forEach(s => {
    const opt = document.createElement('option');
    opt.value = s;
    opt.textContent = s;
    stateSelect.appendChild(opt);
  });
}

dlDNC.addEventListener('click', () => {
  const all = Object.values(dncByState).flat().join('\n');
  download("dnc_all.txt", all);
});

dlClean.addEventListener('click', () => {
  const all = Object.values(cleanByState).flat().join('\n');
  download("clean_all.txt", all);
});

dlStateDNC.addEventListener('click', () => {
  const state = stateSelect.value;
  if (!state) return alert("Please select a state");
  const nums = dncByState[state] || [];
  download(`dnc_${state}.txt`, nums.join('\n'));
});

dlStateClean.addEventListener('click', () => {
  const state = stateSelect.value;
  if (!state) return alert("Please select a state");
  const nums = cleanByState[state] || [];
  download(`clean_${state}.txt`, nums.join('\n'));
});

function download(filename, content) {
  if (!content.trim()) return alert("No numbers to download");
  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
