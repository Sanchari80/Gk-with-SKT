// add recent
document.getElementById('addRecentBtn').addEventListener('click', ()=>{
  const q = document.getElementById('rq').value;
  const options = [document.getElementById('ro1').value, document.getElementById('ro2').value, document.getElementById('ro3').value, document.getElementById('ro4').value];
  const answer = document.getElementById('ra').value;
  if(!q || !answer) return alert('প্রশ্ন ও উত্তর দরকার');
  fetch('/api/admin/add', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ type:'recent', item: { question: q, options, answer } })
  }).then(r=>r.json()).then(d=>{
    if(d.success) { 
      alert('Recent question added'); 
      document.getElementById('rq').value='';
      document.getElementById('ro1').value='';
      document.getElementById('ro2').value='';
      document.getElementById('ro3').value='';
      document.getElementById('ro4').value='';
      document.getElementById('ra').value='';
    }
  });
});

// add weekly
document.getElementById('addWeeklyBtn').addEventListener('click', ()=>{
  const week = document.getElementById('wdate').value;
  const q = document.getElementById('wq').value;
  const options = [document.getElementById('wo1').value, document.getElementById('wo2').value, document.getElementById('wo3').value, document.getElementById('wo4').value];
  const answer = document.getElementById('wa').value;
  if(!week || !q || !answer) return alert('সব ফিল্ড পূরণ করুন');
  const item = { week, questions: [ { id: 'w' + Date.now(), question: q, options, answer } ] };
  fetch('/api/admin/add', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ type:'weekly', item })
  }).then(r=>r.json()).then(d=>{
    if(d.success) { 
      alert('Weekly question added'); 
      document.getElementById('wq').value='';
      document.getElementById('wo1').value='';
      document.getElementById('wo2').value='';
      document.getElementById('wo3').value='';
      document.getElementById('wo4').value='';
      document.getElementById('wa').value='';
    }
  });
});

// load users
document.getElementById('loadUsers').addEventListener('click', ()=>{
  fetch('/api/recent') // we will fetch users differently
});
function loadUsersFromData(){
  fetch('/api/weekly').then(()=>{}); // just placeholder
  // Actually we need users - but there's no GET /api/users; use user summary via known usernames or modify server if needed.
  // For demo purpose, we'll request a small endpoint we add easily:
  fetch('/api/_admin/users').then(r=>r.json()).then(d=>{
    const el = document.getElementById('usersList');
    el.innerHTML = '';
    d.users.forEach(u=>{
      const div = document.createElement('div');
      div.innerHTML = `
        <div class="user-info">
          <div>
            <strong><i class="fas fa-user"></i> ${u.username}</strong>
            ${u.email ? `<br><small><i class="fas fa-envelope"></i> ${u.email}</small>` : ''}
            <br><span class="stars-info"><i class="fas fa-star" style="color: #ffd700;"></i> ${u.stars || 0} stars</span>
          </div>
          <button onclick="addStar('${u.username}')" class="btn btn-secondary btn-small"><i class="fas fa-plus"></i> +1 Star</button>
        </div>`;
      el.appendChild(div);
    });
  });
}
window.addEventListener('load', ()=>{ /* nothing */ });

// add star function
function addStar(username){
  fetch('/api/user/addStar', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ username, stars:1 }) })
  .then(r=>r.json()).then(d=>{ if(d.success) { alert('Added 1 star. New total: ' + d.stars); loadUsersFromData(); }});
}

// small shim: call loadUsersFromData when user clicks Load Users
document.getElementById('loadUsers').onclick = loadUsersFromData;

// Load and display visitor count
function loadVisitors() {
  fetch("/api/visitor-stats")
    .then(res => res.json())
    .then(data => {
      document.getElementById("visitorCount").innerText =
        "Total Visitors: " + data.total + " | Today: " + data.today;
    })
    .catch(err => {
      console.error("Error loading visitors:", err);
      document.getElementById("visitorCount").innerText = "Error loading visitors";
    });
}

// Load visitors on page load
loadVisitors();

