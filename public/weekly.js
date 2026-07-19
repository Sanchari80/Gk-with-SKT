// ===================================================
//  weekly.js — Weekly Test 2.0
//  One AI-generated 50-question exam per user per week,
//  on the user's chosen topic. 12:30 total timer.
//  Scores go to the weekly leaderboard.
// ===================================================
(function () {
  'use strict';

  let currentUser = null;
  try { currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null'); } catch (e) {}

  const $ = id => document.getElementById(id);
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  let exam = null;            // { id, questions, secondsLeft, total }
  let timerInterval = null;
  let submitted = false;

  // ---------- initial status ----------
  function init() {
    if (!currentUser) {
      $('statusArea').innerHTML = `
        <div class="empty-note">
          <i class="fas fa-lock"></i> You must log in to take the weekly test.
          <br><a href="/account.html" class="btn btn-primary" style="display:inline-block;text-decoration:none;margin-top:12px">Login / Register</a>
        </div>`;
      loadLeaderboard();
      return;
    }
    fetch('/api/weekly/status?username=' + encodeURIComponent(currentUser.username))
      .then(r => r.json())
      .then(d => {
        if (d.taken && d.result) {
          showTakenCard(d.result);
        } else if (d.inProgress) {
          $('statusArea').innerHTML = `
            <div class="empty-note">⏳ You have an exam in progress (${d.secondsLeft}s left).
            Press the button below to resume it — unanswered time counts down!</div>`;
          $('setupArea').classList.remove('hidden');
          $('startBtn').innerHTML = '<i class="fas fa-play"></i> Resume My Exam';
        } else {
          $('setupArea').classList.remove('hidden');
        }
        loadLeaderboard();
      })
      .catch(() => { $('statusArea').innerHTML = '<div class="empty-note">Failed to load status.</div>'; });
  }

  function showTakenCard(r) {
    $('setupArea').classList.add('hidden');
    $('statusArea').innerHTML = `
      <div class="wk-result-card">
        <div><i class="fas fa-check-circle" style="color:#34d399;font-size:2rem"></i></div>
        <p style="margin:8px 0">You've taken this week's exam${r.topic ? ` on <strong>${esc(r.topic)}</strong>` : ''}!</p>
        <div class="big">${r.score} points</div>
        <p style="color:var(--text-dim)">${r.correct}/${r.total} correct · come back next week for a new exam</p>
      </div>`;
  }

  // ---------- start / resume ----------
  $('startBtn').addEventListener('click', () => {
    const topic = $('wkTopic').value.trim();
    const language = $('wkLang').value.trim() || 'English';
    const difficulty = $('wkDifficulty').value;

    const btn = $('startBtn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> AI is building your 50-question paper... (30-60s)';

    fetch('/api/weekly/start', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: currentUser.username, topic, language, difficulty })
    }).then(r => r.json()).then(d => {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-wand-magic-sparkles"></i> Generate & Start (50 Questions)';
      if (!d.success) {
        if (d.alreadyTaken) init();
        return alert(d.message || 'Could not start the exam');
      }
      exam = d.exam;
      $('setupArea').classList.add('hidden');
      $('statusArea').innerHTML = '';
      renderExam();
    }).catch(err => {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-wand-magic-sparkles"></i> Generate & Start (50 Questions)';
      alert('Network error: ' + err.message);
    });
  });

  // ---------- render exam ----------
  function renderExam() {
    const area = $('examArea');
    area.classList.remove('hidden');

    let html = `<div class="countdown-timer" id="examTimer">⏱ --:--</div>
      <p style="color:var(--text-dim);text-align:center;margin-bottom:15px">
        ${exam.total} questions${exam.topic ? ` · ${esc(exam.topic)}` : ''} — answer as many as you can before time runs out!
      </p>
      <form id="examForm">`;
    exam.questions.forEach((q, i) => {
      html += `<div><p>${i + 1}. ${esc(q.question)}</p>`;
      (q.options || []).forEach(opt => {
        if (!opt) return;
        html += `<label><input type="radio" name="q_${esc(q.id)}" value="${esc(opt)}"> ${esc(opt)}</label>`;
      });
      html += `</div>`;
    });
    html += `<button type="submit" class="btn btn-primary btn-submit-exam"><span>Submit Exam</span> <i class="fas fa-paper-plane"></i></button></form>`;
    area.innerHTML = html;
    area.scrollIntoView({ behavior: 'smooth' });

    // total countdown (server told us how many seconds remain)
    let left = exam.secondsLeft;
    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      left--;
      const m = Math.floor(left / 60), s = Math.max(0, left % 60);
      const el = $('examTimer');
      if (el) {
        el.innerText = `⏱ ${m}:${String(s).padStart(2, '0')}`;
        if (left <= 60) el.style.color = '#fca5a5';
      }
      if (left <= 0) {
        clearInterval(timerInterval);
        submitExam(true);
      }
    }, 1000);

    $('examForm').addEventListener('submit', e => {
      e.preventDefault();
      clearInterval(timerInterval);
      submitExam(false);
    });
  }

  // ---------- submit ----------
  function submitExam(timedOut) {
    if (submitted) return;
    submitted = true;

    const answers = exam.questions.map(q => {
      const sel = document.querySelector(`input[name="q_${CSS.escape(String(q.id))}"]:checked`);
      return { id: q.id, answer: sel ? sel.value : null };
    });

    $('examArea').innerHTML = '<div class="empty-note"><i class="fas fa-spinner fa-spin"></i> Submitting & scoring your paper...</div>';

    fetch('/api/weekly/submit', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: currentUser.username, answers })
    }).then(r => r.json()).then(d => {
      $('examArea').classList.add('hidden');
      $('examArea').innerHTML = '';
      if (!d.success) {
        alert(d.message || 'Submit failed');
        init();
        return;
      }
      currentUser.stars = d.stars;
      localStorage.setItem('currentUser', JSON.stringify(currentUser));

      alert(
        `${timedOut ? "⏰ Time's up! Your paper was auto-submitted.\n\n" : ''}` +
        `Score: ${d.score} points\n` +
        `Correct: ${d.correct}/${d.total}\n` +
        `Stars earned: +${d.award} ⭐ (total ${d.stars})\n` +
        `This week's rank: #${d.rank} 🏆`,
        'success', 'Exam Complete!'
      );
      showTakenCard({ topic: exam.topic, score: d.score, correct: d.correct, total: d.total });
      loadLeaderboard();
    }).catch(() => {
      submitted = false;
      alert('Network error while submitting — please try again.');
      $('examArea').classList.remove('hidden');
    });
  }

  // ---------- leaderboard ----------
  function loadLeaderboard() {
    fetch('/api/weekly/leaderboard').then(r => r.json()).then(d => {
      $('lbWeekKey').innerText = d.weekKey || '';
      renderRows($('lbThisWeek'), d.thisWeek || [], 'No one has taken this week\'s exam yet — be the first!');
      renderRows($('lbAllTime'), d.allTime || [], 'No results yet.');
    }).catch(() => {});
  }

  function renderRows(el, rows, emptyMsg) {
    el.innerHTML = '';
    if (!rows.length) {
      el.innerHTML = `<div class="empty-note">${emptyMsg}</div>`;
      return;
    }
    rows.forEach((r, i) => {
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
      const div = document.createElement('div');
      div.className = 'lb-row' + (i === 0 ? ' lb-top' : '');
      div.innerHTML = `
        <span class="lb-rank">${medal}</span>
        <span class="lb-name">${esc(r.username)}</span>
        <span class="lb-stat"><i class="fas fa-bolt"></i> ${r.score} pts</span>
        <span class="lb-stat"><i class="fas fa-check"></i> ${r.correct}/${r.total}</span>
        ${r.topic ? `<span class="lb-stat"><i class="fas fa-tag"></i> ${esc(r.topic)}</span>` : ''}
        <span class="lb-stat">${new Date(r.date).toLocaleDateString()}</span>`;
      el.appendChild(div);
    });
  }

  init();
})();