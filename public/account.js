let currentUser = null;

// Check if user is already logged in
function checkLoginStatus() {
  const storedUser = localStorage.getItem('currentUser');
  if (storedUser) {
    try {
      currentUser = JSON.parse(storedUser);
      showSummary();
    } catch (e) {
      localStorage.removeItem('currentUser');
    }
  }
}

// register
document.getElementById('regBtn').addEventListener('click', ()=>{
  const username = document.getElementById('regUser').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const password = document.getElementById('regPass').value;
  if(!username || !password) return alert('ইউজারনেম এবং পাসওয়ার্ড প্রয়োজন');
  fetch('/api/user/register', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ username, email, password })
  }).then(r=>r.json()).then(d=>{
    if(d.success) {
      alert('রেজিস্টার সফল হয়েছে। এখন লগইন করুন।');
      document.getElementById('regUser').value = '';
      document.getElementById('regEmail').value = '';
      document.getElementById('regPass').value = '';
    } else {
      alert(d.message);
    }
  });
});

// login
document.getElementById('loginBtn').addEventListener('click', ()=>{
  const username = document.getElementById('loginUser').value.trim();
  const password = document.getElementById('loginPass').value;
  if(!username || !password) return alert('ইউজারনেম এবং পাসওয়ার্ড দিন');
  fetch('/api/user/login', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ username, password })
  }).then(r=>r.json()).then(d=>{
    if(d.success){
      currentUser = d.user;
      localStorage.setItem('currentUser', JSON.stringify(currentUser));
      alert(`স্বাগতম ${currentUser.username}!`);
      showSummary();
      // Optionally redirect to home after 1 second
      setTimeout(async () => {
        const result = await confirm('হোমপেজে যেতে চান?');
        if (result) {
          window.location.href = '/';
        }
      }, 1000);
    } else {
      alert(d.message);
    }
  });
});

function showSummary(){
  document.getElementById('authArea').classList.add('hidden');
  document.getElementById('summary').classList.remove('hidden');
  document.getElementById('userName').innerText = currentUser.username;
  refreshUserSummary();
}

function refreshUserSummary(){
  if(!currentUser) return;
  fetch(`/api/user/${encodeURIComponent(currentUser.username)}`).then(r=>r.json()).then(d=>{
    if(d.success){
      currentUser = d.user;
      localStorage.setItem('currentUser', JSON.stringify(currentUser));
      document.getElementById('userStars').innerText = currentUser.stars || 0;
    }
  });
}

document.getElementById('logoutBtn').addEventListener('click', ()=>{
  currentUser = null;
  localStorage.removeItem('currentUser');
  document.getElementById('authArea').classList.remove('hidden');
  document.getElementById('summary').classList.add('hidden');
  document.getElementById('loginUser').value = '';
  document.getElementById('loginPass').value = '';
});

// Initialize on page load
checkLoginStatus();

