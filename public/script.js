let currentUser = null;
let weeklyData = [];
let currentExam = null;
let examTimerInterval = null;

// Check if user is logged in from localStorage
function checkLoginStatus() {
  const storedUser = localStorage.getItem('currentUser');
  if (storedUser) {
    try {
      currentUser = JSON.parse(storedUser);
    } catch (e) {
      localStorage.removeItem('currentUser');
    }
  }
}

// Initialize login status
checkLoginStatus();

// load recent questions
fetch('/api/recent').then(r=>r.json()).then(list=>{
  const el = document.getElementById('recentList');
  list.forEach((q,i)=>{
    const div = document.createElement('div');
    div.innerHTML = `<strong>${i+1}. ${q.question}</strong><br>উত্তর: ${q.answer}`;
    el.appendChild(div);
  });
});

// load weekly
fetch('/api/weekly').then(r=>r.json()).then(data=>{
  weeklyData = data;
  setupCountdown();
});

function setupCountdown(){
  const cd = document.getElementById('countdown');
  if(!weeklyData.length){ cd.innerText = 'পরবর্তী সাপ্তাহিক পরীক্ষা নির্ধারিত হয়নি।'; return; }
  // find next exam date (first in array)
  const next = weeklyData[0];
  const examDate = new Date(next.week + 'T20:00:00'); // assuming 8pm server time
  const update = ()=>{
    const now = new Date();
    const diff = examDate - now;
    if(diff <= 0){
      cd.innerHTML = '<strong>আজ পরীক্ষার দিন! "পরীক্ষা শুরু করো" বাটনে ক্লিক করো (লগইন প্রয়োজন)।</strong>';
      clearInterval(examTimerInterval);
      return;
    }
    const d = Math.floor(diff/(1000*60*60*24));
    const h = Math.floor((diff%(1000*60*60*24))/(1000*60*60));
    const m = Math.floor((diff%(1000*60*60))/(1000*60));
    const s = Math.floor((diff%(1000*60))/1000);
    cd.innerText = `পরবর্তী পরীক্ষা শুরু: ${d}d ${h}h ${m}m ${s}s`;
  };
  update();
  examTimerInterval = setInterval(update, 1000);
}

// Start exam (3 minutes timer) - requires login
document.getElementById('startBtn').addEventListener('click', ()=>{
  if(!currentUser){ 
    alert('পরীক্ষা চালানোর জন্য লগইন করুন।');
    window.location.href = '/account.html';
    return; 
  }
  const today = new Date().toISOString().split('T')[0];
  const exam = weeklyData.find(w=>w.week === today) || weeklyData[0]; // for demo allow next
  if(!exam){ alert('আজ কোনো পরীক্ষা নেই।'); return; }
  currentExam = exam;
  showExam(exam);
});

function showExam(exam){
  const area = document.getElementById('examArea');
  area.classList.remove('hidden');
  area.innerHTML = '';
  const form = document.createElement('form');
  exam.questions.forEach((q, idx) => {
    const block = document.createElement('div');
    block.innerHTML = `<p><strong>${idx+1}. ${q.question}</strong></p>`;
    q.options.forEach(opt=>{
      const id = `q_${q.id}_${opt}`;
      block.innerHTML += `<label style="margin-right:10px"><input type="radio" name="q_${q.id}" value="${opt}"> ${opt}</label>`;
    });
    form.appendChild(block);
  });
  const submitBtn = document.createElement('button');
  submitBtn.type = 'button';
  submitBtn.className = 'btn btn-submit-exam';
  submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> <span>Submit Exam</span>';
  submitBtn.onclick = submitExamAnswers;
  form.appendChild(submitBtn);
  area.appendChild(form);

  // start 3-minute timer
  let timeLeft = 3*60;
  const timerDiv = document.createElement('div');
  timerDiv.style.marginTop = '10px';
  area.prepend(timerDiv);
  const timerInterval = setInterval(()=>{
    const mm = Math.floor(timeLeft/60);
    const ss = timeLeft%60;
    timerDiv.innerText = `Time left: ${mm}:${ss < 10 ? '0'+ss : ss}`;
    timeLeft--;
    if(timeLeft < 0){
      clearInterval(timerInterval);
      submitExamAnswers();
    }
  }, 1000);
}

function submitExamAnswers(){
  if(!currentUser || !currentExam){ alert('Exam not active'); return; }
  const answers = [];
  currentExam.questions.forEach(q=>{
    const radios = document.getElementsByName('q_' + q.id);
    let chosen = null;
    for(const r of radios){ if(r.checked){ chosen = r.value; break; } }
    answers.push({ id: q.id, answer: chosen });
  });

  fetch('/api/submitExam', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ username: currentUser.username, week: currentExam.week, answers })
  }).then(r=>r.json()).then(resp=>{
    if(resp.success){
      alert(`উত্তরের সংখ্যা: ${resp.correct}/${resp.total}\nস্টার পাওয়া: ${resp.award}\nমোট স্টার এখন: ${resp.stars}`);
      // Update user in localStorage
      currentUser.stars = resp.stars;
      localStorage.setItem('currentUser', JSON.stringify(currentUser));
      document.getElementById('examArea').classList.add('hidden');
    } else {
      alert('Submit error: ' + resp.message);
    }
  });
}

// Login check for exam button - update after DOM loads
document.addEventListener('DOMContentLoaded', () => {
  const startBtn = document.getElementById('startBtn');
  if (currentUser) {
    startBtn.innerHTML = '<i class="fas fa-play-circle"></i> পরীক্ষা শুরু করো';
  } else {
    startBtn.innerHTML = '<i class="fas fa-play-circle"></i> পরীক্ষা শুরু করো (লগইন লাগবে)';
  }
});

