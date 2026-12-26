const state = {
  session: null,
  timer: null,
  startedAt: null,
  mediaRecorder: null,
  chunks: [],
  recordingStartedAt: null,
  audioBlob: null,
  stream: null,
};

const $ = (id) => document.getElementById(id);

async function api(path, options = {}) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `${response.status} ${response.statusText}`);
  return body;
}

function formatSeconds(total) {
  const sign = total < 0 ? '+' : '';
  const absolute = Math.abs(Math.round(total));
  const minutes = String(Math.floor(absolute / 60)).padStart(2, '0');
  const seconds = String(absolute % 60).padStart(2, '0');
  return `${sign}${minutes}:${seconds}`;
}

function showError(error) {
  alert(error.message || String(error));
}

function startTimer() {
  clearInterval(state.timer);
  const render = () => {
    const elapsed = (Date.now() - state.startedAt) / 1000;
    $('timer').textContent = formatSeconds(state.session.targetSeconds - elapsed);
  };
  render();
  state.timer = setInterval(render, 500);
}

function resetRecorder() {
  if (state.stream) state.stream.getTracks().forEach((track) => track.stop());
  state.stream = null;
  state.mediaRecorder = null;
  state.chunks = [];
  state.audioBlob = null;
  $('recordButton').disabled = false;
  $('recordButton').textContent = 'Enable microphone and record';
  $('stopButton').disabled = true;
  $('submitAudio').disabled = true;
}

async function startSession() {
  try {
    $('resultCard').classList.add('hidden');
    const { session } = await api('/api/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: $('type').value, targetSeconds: Number($('targetSeconds').value) }),
    });
    state.session = session;
    state.startedAt = Date.now();
    resetRecorder();
    $('sessionCard').classList.remove('hidden');
    $('sessionType').textContent = session.type === 'system_design' ? 'System design' : 'Behavioral';
    $('promptText').textContent = session.promptText;
    $('storyHints').innerHTML = (session.storyHints || []).length
      ? session.storyHints.map((story) => `<div class="story-hint"><strong>STAR bank hint:</strong> ${escapeHtml(story.title)} <span class="muted">${escapeHtml((story.tags || []).join(', '))}</span></div>`).join('')
      : '';
    $('typedAnswer').value = '';
    startTimer();
  } catch (error) {
    showError(error);
  }
}

async function toggleRecording() {
  try {
    if (!state.session) return;
    if (!state.mediaRecorder) {
      state.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      state.mediaRecorder = new MediaRecorder(state.stream);
      state.chunks = [];
      state.mediaRecorder.addEventListener('dataavailable', (event) => {
        if (event.data.size) state.chunks.push(event.data);
      });
      state.mediaRecorder.addEventListener('stop', () => {
        state.audioBlob = new Blob(state.chunks, { type: state.mediaRecorder.mimeType || 'audio/webm' });
        $('submitAudio').disabled = !state.audioBlob.size;
      });
    }
    state.chunks = [];
    state.recordingStartedAt = Date.now();
    state.mediaRecorder.start();
    $('recordButton').disabled = true;
    $('recordButton').textContent = 'Recording…';
    $('stopButton').disabled = false;
  } catch (error) {
    showError(new Error(`Microphone unavailable: ${error.message}`));
  }
}

function stopRecording() {
  if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') state.mediaRecorder.stop();
  $('recordButton').disabled = false;
  $('recordButton').textContent = 'Record again';
  $('stopButton').disabled = true;
}

async function submitAudio() {
  try {
    if (!state.session || !state.audioBlob) return;
    const elapsed = state.recordingStartedAt ? Math.round((Date.now() - state.recordingStartedAt) / 1000) : null;
    const body = await state.audioBlob.arrayBuffer();
    const { session } = await api(`/api/sessions/${state.session.id}/audio`, {
      method: 'POST',
      headers: { 'content-type': state.audioBlob.type || 'audio/webm', 'x-duration-seconds': String(elapsed || '') },
      body,
    });
    finishSession(session);
  } catch (error) {
    showError(error);
  }
}

async function submitText() {
  try {
    if (!state.session) return;
    const elapsed = Math.round((Date.now() - state.startedAt) / 1000);
    const { session } = await api(`/api/sessions/${state.session.id}/submit-text`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ transcript: $('typedAnswer').value, actualDurationSeconds: elapsed }),
    });
    finishSession(session);
  } catch (error) {
    showError(error);
  }
}

async function cancelSession() {
  if (!state.session) return;
  try {
    await api(`/api/sessions/${state.session.id}/cancel`, { method: 'POST' });
    clearInterval(state.timer);
    resetRecorder();
    $('sessionCard').classList.add('hidden');
    state.session = null;
  } catch (error) {
    showError(error);
  }
}

function dimensionName(key) {
  return key.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());
}

function renderResult(session) {
  const score = session.score;
  $('scoreSummary').innerHTML = `
    <div class="score-number">${score.overall}/100</div>
    <div class="muted">${escapeHtml(score.provider)} · ${escapeHtml(score.rubricVersion)} · estimated ${score.estimatedDurationSeconds}s</div>
    <div class="dimension-grid">${Object.entries(score.dimensions).map(([key, value]) => `<div class="dimension">${dimensionName(key)}<strong>${value}</strong></div>`).join('')}</div>
    ${score.warning ? `<p class="story-hint">${escapeHtml(score.warning)}</p>` : ''}
  `;
  $('transcript').textContent = session.transcript;
  $('feedback').innerHTML = score.feedback.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  $('resultCard').classList.remove('hidden');
}

function finishSession(session) {
  clearInterval(state.timer);
  resetRecorder();
  state.session = null;
  $('sessionCard').classList.add('hidden');
  renderResult(session);
  loadHistory();
}

async function loadHistory() {
  try {
    const history = await api('/api/history');
    const types = history.byType || {};
    $('trendSummary').innerHTML = ['system_design', 'behavioral'].map((type) => {
      const trend = types[type] || { count: 0 };
      const improvement = trend.improvement === null || trend.improvement === undefined ? 'n/a' : `${trend.improvement >= 0 ? '+' : ''}${trend.improvement}`;
      return `<div class="trend-card"><strong>${type === 'system_design' ? 'System design' : 'Behavioral'}</strong><br>${trend.count || 0} sessions · improvement ${improvement}</div>`;
    }).join('');
    if (!history.sessions.length) {
      $('historyRows').innerHTML = '<tr><td colspan="4">No completed sessions yet.</td></tr>';
      return;
    }
    $('historyRows').innerHTML = history.sessions.slice(0, 20).map((session) => `
      <tr>
        <td>${new Date(session.completedAt).toLocaleString()}</td>
        <td>${session.type === 'system_design' ? 'System design' : 'Behavioral'}</td>
        <td><strong>${session.score.overall}</strong></td>
        <td>${escapeHtml(session.promptText)}</td>
      </tr>`).join('');
  } catch (error) {
    console.error(error);
  }
}

async function importStory() {
  try {
    const markdown = $('storyMarkdown').value;
    const result = await api('/api/stories/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ markdown }),
    });
    $('storyMarkdown').value = '';
    await loadStories();
    alert(`Imported ${result.imported} STAR stor${result.imported === 1 ? 'y' : 'ies'}.`);
  } catch (error) {
    showError(error);
  }
}

async function loadStories() {
  try {
    const { stories } = await api('/api/stories');
    $('storyCount').textContent = `${stories.length} stories in bank: ${stories.slice(0, 5).map((story) => story.title).join(' · ')}${stories.length > 5 ? '…' : ''}`;
  } catch (error) {
    console.error(error);
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character]));
}

$('startSession').addEventListener('click', startSession);
$('recordButton').addEventListener('click', toggleRecording);
$('stopButton').addEventListener('click', stopRecording);
$('submitAudio').addEventListener('click', submitAudio);
$('submitText').addEventListener('click', submitText);
$('cancelSession').addEventListener('click', cancelSession);
$('importStory').addEventListener('click', importStory);

loadHistory();
loadStories();
