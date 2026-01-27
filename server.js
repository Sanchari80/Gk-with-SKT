// server.js
const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3626;
const DATA_FILE = path.join(__dirname, 'data.json');

app.use(express.json());

// serve public and admin static files
app.use(express.static(path.join(__dirname, 'public')));
app.use('/admin', express.static(path.join(__dirname, 'admin')));

// --- Visitor Counter System ---
function loadVisitors() {
  const data = loadData();
  return data.visitors || { total: 0, today: 0, lastDate: "" };
}

function saveVisitors(visData) {
  const data = loadData();
  data.visitors = visData;
  saveData(data);
}

// Count visitor
app.get("/api/track-visit", (req, res) => {
  let visitors = loadVisitors();

  const today = new Date().toISOString().split("T")[0];

  // Total visitor increase
  visitors.total += 1;

  // Daily reset
  if (visitors.lastDate !== today) {
    visitors.today = 1;
    visitors.lastDate = today;
  } else {
    visitors.today += 1;
  }

  saveVisitors(visitors);

  res.json({ message: "Visit counted" });
});

// Get visitor stats
app.get("/api/visitor-stats", (req, res) => {
  const visitors = loadVisitors();
  res.json(visitors);
});

// helper: load and save data
function loadData() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(raw);
  } catch (e) {
    console.error('Failed to read data.json', e);
    return { recentQuestions: [], weeklyExam: [], users: [] };
  }
}
function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// API: get recent questions (limit 200)
app.get('/api/recent', (req, res) => {
  const data = loadData();
  res.json(data.recentQuestions.slice(0, 200));
});

// API: get weekly exams
app.get('/api/weekly', (req, res) => {
  const data = loadData();
  res.json(data.weeklyExam);
});

// Admin: add question (body: { type: 'recent'|'weekly', item: {...} })
app.post('/api/admin/add', (req, res) => {
  const { type, item } = req.body;
  const data = loadData();
  if (type === 'recent') {
    // auto-assign id
    const nextId = data.recentQuestions.length ? (Math.max(...data.recentQuestions.map(q => q.id)) + 1) : 1;
    item.id = nextId;
    data.recentQuestions.push(item);
  } else if (type === 'weekly') {
    // item should be { week: 'YYYY-MM-DD', questions: [ {...} ] }
    const existing = data.weeklyExam.find(w => w.week === item.week);
    if (existing) {
      existing.questions = existing.questions.concat(item.questions);
    } else {
      data.weeklyExam.push(item);
    }
  } else {
    return res.status(400).json({ success: false, message: 'Invalid type' });
  }
  saveData(data);
  res.json({ success: true });
});

// Admin: update (body: { type, index, subIndex?, item })
app.post('/api/admin/update', (req, res) => {
  const { type, index, subIndex, item } = req.body;
  const data = loadData();
  try {
    if (type === 'recent') {
      data.recentQuestions[index] = item;
    } else if (type === 'weekly') {
      // index = weekIndex, subIndex = questionIndex
      if (typeof subIndex === 'number') {
        data.weeklyExam[index].questions[subIndex] = item;
      } else {
        data.weeklyExam[index] = item;
      }
    } else {
      return res.status(400).json({ success: false, message: 'Invalid type' });
    }
    saveData(data);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, message: 'Update failed', error: e.message });
  }
});

// Admin: delete (body: { type, index, subIndex? })
app.post('/api/admin/delete', (req, res) => {
  const { type, index, subIndex } = req.body;
  const data = loadData();
  try {
    if (type === 'recent') {
      data.recentQuestions.splice(index, 1);
    } else if (type === 'weekly') {
      if (typeof subIndex === 'number') {
        data.weeklyExam[index].questions.splice(subIndex, 1);
      } else {
        data.weeklyExam.splice(index, 1);
      }
    } else {
      return res.status(400).json({ success: false, message: 'Invalid type' });
    }
    saveData(data);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, message: 'Delete failed', error: e.message });
  }
});

// User: register
app.post('/api/user/register', (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !password) return res.json({ success: false, message: 'Required fields missing' });
  const data = loadData();
  if (data.users.find(u => u.username === username)) return res.json({ success: false, message: 'Username exists' });
  data.users.push({ username, email, password, stars: 0 });
  saveData(data);
  res.json({ success: true });
});

// User: login (simple)
app.post('/api/user/login', (req, res) => {
  const { username, password } = req.body;
  const data = loadData();
  const user = data.users.find(u => u.username === username && u.password === password);
  if (!user) return res.json({ success: false, message: 'Invalid credentials' });
  res.json({ success: true, user });
});

// User: add stars directly (admin or award)
app.post('/api/user/addStar', (req, res) => {
  const { username, stars } = req.body;
  const data = loadData();
  const user = data.users.find(u => u.username === username);
  if (!user) return res.json({ success: false, message: 'User not found' });
  user.stars = (user.stars || 0) + Number(stars || 0);
  saveData(data);
  res.json({ success: true, stars: user.stars });
});

// Submit weekly exam answers
// body: { username, week, answers: [ { id: qid, answer: '...' }, ... ] }
app.post('/api/submitExam', (req, res) => {
  const { username, week, answers } = req.body;
  const data = loadData();
  const weekObj = data.weeklyExam.find(w => w.week === week);
  if (!weekObj) return res.json({ success: false, message: 'No exam scheduled for this date' });

  const questions = weekObj.questions;
  let correct = 0;
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const userAnsObj = answers.find(a => a.id === q.id);
    if (userAnsObj && userAnsObj.answer === q.answer) correct++;
  }

  // Award stars: if all correct => 3, else round((correct/total)*3)
  const total = questions.length || 1;
  let award = 0;
  if (correct === total) award = 3;
  else award = Math.round((correct / total) * 3);

  const user = data.users.find(u => u.username === username);
  if (!user) return res.json({ success: false, message: 'User not found' });

  user.stars = (user.stars || 0) + award;
  saveData(data);

  res.json({ success: true, correct, total, award, stars: user.stars });
});

// user summary
app.get('/api/user/:username', (req, res) => {
  const username = req.params.username;
  const data = loadData();
  const user = data.users.find(u => u.username === username);
  if (!user) return res.json({ success: false, message: 'User not found' });
  res.json({ success: true, user });
});

// (server.js) Admin helper: return all users (for admin panel only)
app.get('/api/_admin/users', (req, res) => {
  const data = loadData();
  res.json({ users: data.users });
});

// Health check endpoint for cPanel
app.get('/health', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=UTF-8');
  res.status(200).send('OK');
});

// fallback to index.html
app.get('/', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=UTF-8');
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Listen on all interfaces (0.0.0.0) for cPanel compatibility
app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ Server running on http://0.0.0.0:${PORT}`);
  console.log(`✅ Environment PORT: ${process.env.PORT || 'not set'}`);
  console.log(`✅ Using PORT: ${PORT}`);
}).on('error', (err) => {
  console.error('❌ Server failed to start:', err);
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Please use a different port.`);
  }
  process.exit(1);
});

