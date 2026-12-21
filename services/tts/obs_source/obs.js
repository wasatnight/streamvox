const token = location.hash.slice(1);
const consumer = crypto.randomUUID();
const overlay = document.querySelector('#on-air');
const unlock = document.querySelector('#unlock');
const speaker = document.querySelector('#speaker');
const caption = document.querySelector('#caption');
const platform = document.querySelector('#platform');
const platformMark = document.querySelector('#platform-mark');
const canvas = document.querySelector('#wave');
const alertCard = document.querySelector('#live-alert');
const alertText = document.querySelector('#alert-text');
const alertVideo = document.querySelector('#alert-video');
const alertAudio = document.querySelector('#alert-audio');
const drawing = canvas.getContext('2d');
const samples = new Float32Array(256);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const options = new URLSearchParams(location.search);
const visible = options.get('mode') !== 'audio';
if (options.get('layout') === 'vertical') alertCard.dataset.layout = 'vertical';
let current, feedback = 'idle', audio, audioURL, context, gain, analyser;
let failures = 0;
let requiresActivation = false;
let liveAlert, acknowledgedAlert, alertTimer;

function finishAlert(acknowledge = false) {
  if (!liveAlert) return;
  clearTimeout(alertTimer);
  if (acknowledge) acknowledgedAlert = liveAlert;
  liveAlert = undefined;
  alertCard.hidden = true;
  alertVideo.hidden = true;
  for (const media of [alertVideo, alertAudio]) {
    media.pause();
    if (media.src.startsWith('blob:')) URL.revokeObjectURL(media.src);
    media.removeAttribute('src');
    media.load();
  }
}

async function showAlert(item) {
  if (!item || item.id === liveAlert || item.id === acknowledgedAlert) return;
  finishAlert();
  liveAlert = item.id;
  alertText.textContent = item.text;
  alertVideo.muted = item.audio;
  const media = await Promise.allSettled([['video', alertVideo], ['audio', alertAudio]].map(async ([slot, player]) => {
    if (!item[slot]) return;
    const response = await fetch('/obs/alert-media/' + item.kind + '/' + slot + '?consumer=' + consumer, {
      credentials: 'omit', headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return [player, await response.blob()];
  }));
  if (liveAlert !== item.id) return;
  alertCard.hidden = !visible;
  alertTimer = setTimeout(() => finishAlert(true), item.seconds * 1000);
  for (const result of media) {
    if (result.status !== 'fulfilled' || !result.value) continue;
    const [player, blob] = result.value;
    if (player === alertVideo) {
      player.hidden = !visible;
      player.muted = Boolean(media[1].status === 'fulfilled' && media[1].value);
    }
    player.volume = item.volume / 100;
    player.src = URL.createObjectURL(blob);
    void player.play().catch(error => {
      if (error.name === 'NotAllowedError') {
        requiresActivation = true;
        unlock.hidden = false;
      } else if (player === alertVideo) player.hidden = true;
    });
  }
}

function draw(values) {
  drawing.clearRect(0, 0, canvas.width, canvas.height);
  drawing.strokeStyle = '#f995d2';
  drawing.lineWidth = 2;
  drawing.beginPath();
  const wave = values.length && !reduced.matches ? values : [0, 0];
  wave.forEach((sample, index) => {
    const x = canvas.width * index / (wave.length - 1);
    const y = canvas.height * (0.5 - sample * 0.45);
    if (index) drawing.lineTo(x, y);
    else drawing.moveTo(x, y);
  });
  drawing.stroke();
}

function reset() {
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  if (audioURL) URL.revokeObjectURL(audioURL);
  current = audioURL = undefined;
  feedback = 'idle';
  overlay.hidden = true;
  unlock.hidden = !requiresActivation;
}

// Bound compressor overshoot while leaving normal speech levels linear.
const voiceCeilingCurve = Float32Array.from({ length: 4097 }, (_, index) => {
  const sample = index / 2048 - 1;
  const threshold = 10 ** (-3 / 20);
  const range = 10 ** (-1 / 20) - threshold;
  const magnitude = Math.abs(sample);
  if (magnitude <= threshold) return sample;
  return Math.sign(sample) * (threshold + range * Math.tanh((magnitude - threshold) / range));
});

function graph() {
  if (context) return;
  context = new AudioContext();
  audio = new Audio();
  const input = context.createMediaElementSource(audio);
  gain = context.createGain();
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 4;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.1;
  analyser = context.createAnalyser();
  analyser.fftSize = samples.length;
  const peakGuard = context.createWaveShaper();
  peakGuard.curve = voiceCeilingCurve;
  input.connect(gain).connect(limiter).connect(peakGuard).connect(analyser).connect(context.destination);
  audio.addEventListener('ended', () => { feedback = 'ended'; });
  audio.addEventListener('error', () => { feedback = 'error'; });
}

function local(path, init = {}) {
  return fetch(path, { ...init, credentials: 'omit', signal: AbortSignal.timeout(2200), headers: {
    Authorization: 'Bearer ' + token, ...init.headers,
  } });
}

async function play() {
  try {
    let timer;
    try {
      await Promise.race([
        Promise.all([context.resume(), audio.play()]),
        new Promise((_, reject) => { timer = setTimeout(() => reject(Error('audio_blocked')), 2000); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
    feedback = 'playing';
    requiresActivation = false;
    unlock.hidden = true;
  } catch {
    audio.pause();
    feedback = 'error';
    requiresActivation = true;
    unlock.hidden = false;
  }
}

unlock.addEventListener('click', async () => {
  // Prime CEF first. If the earlier clip was rejected, play it again from the studio.
  for (const player of [alertVideo, alertAudio]) {
    if (liveAlert && player.hasAttribute('src') && player.paused && !player.ended) void player.play().catch(() => {});
  }
  graph();
  await context.resume();
  requiresActivation = false;
  unlock.hidden = true;
});

async function process(item) {
  if (!item) {
    if (current) reset();
    return;
  }
  if (current !== item.id) {
    reset();
    current = item.id;
    speaker.textContent = item.title;
    speaker.style.color = item.authorColor || '';
    caption.textContent = item.text;
    platform.textContent = item.source;
    const mark = ['twitch', 'kick', 'tiktok'].includes(item.platform) ? '/obs/platforms/' + item.platform + '.svg' : '';
    platformMark.hidden = !mark;
    if (mark && platformMark.getAttribute('src') !== mark) platformMark.src = mark;
    if (item.route === 'obs') {
      graph();
      const response = await local('/obs/audio/' + item.id + '?consumer=' + consumer);
      if (!response.ok) { feedback = 'error'; return; }
      audioURL = URL.createObjectURL(await response.blob());
      audio.src = audioURL;
    }
  }
  overlay.hidden = !visible || item.state !== 'playing' || feedback === 'ended';
  if (item.route === 'desktop') {
    draw(item.wave);
    return;
  }
  if (feedback === 'ended' || feedback === 'error') return;
  gain.gain.setTargetAtTime(item.gain, context.currentTime, 0.015);
  if (item.state === 'paused') {
    audio.pause();
    feedback = 'paused';
  } else if (audio.paused) await play();
  if (analyser) {
    analyser.getFloatTimeDomainData(samples);
    draw(Array.from(samples.filter((_, index) => index % 8 === 0)));
  }
}

async function poll() {
  let peak = 0;
  let wave = [];
  if (analyser && feedback === 'playing') {
    analyser.getFloatTimeDomainData(samples);
    peak = Math.min(2, samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0));
    wave = Array.from(samples.filter((_, index) => index % 8 === 0));
  }
  try {
    const response = await local('/obs/receiver', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: consumer, clip: current, state: feedback, peak, wave, alert: acknowledgedAlert }),
    });
    if (response.status === 403) { reset(); finishAlert(); return; }
    if (!response.ok) throw Error();
    const result = await response.json();
    failures = 0;
    if (result.active && result.alert) void showAlert(result.alert);
    else finishAlert();
    if (!result.active || !result.playback) {
      if (current) reset();
    } else await process(result.playback);
  } catch {
    if (++failures >= 3) {
      if (current) reset();
      finishAlert();
    }
  }
  setTimeout(poll, 160);
}

if (token) void poll();
