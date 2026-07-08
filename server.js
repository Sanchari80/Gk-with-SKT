// server.js
const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3626;
const DATA_FILE = path.join(__dirname, 'data.json');

app.use(express.json({ limit: '2mb' }));

// serve public and admin static files
app.use(express.static(path.join(__dirname, 'public')));
app.use('/admin', express.static(path.join(__dirname, 'admin')));

// helper: load and save data
function loadData() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const data = JSON.parse(raw);
    // ensure new collections exist (backward compatible)
    if (!Array.isArray(data.games)) data.games = [];
    if (!Array.isArray(data.leaderboard)) data.leaderboard = [];
    if (!Array.isArray(data.users)) data.users = [];
    if (!Array.isArray(data.recentQuestions)) data.recentQuestions = [];
    if (!Array.isArray(data.weeklyExam)) data.weeklyExam = [];
    return data;
  } catch (e) {
    console.error('Failed to read data.json', e);
    return { recentQuestions: [], weeklyExam: [], users: [], games: [], leaderboard: [], visitors: { total: 0, today: 0, lastDate: '' } };
  }
}
function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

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
  visitors.total += 1;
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
// item may include optional topic & language fields (any language, any topic)
app.post('/api/admin/add', (req, res) => {
  const { type, item } = req.body;
  const data = loadData();
  if (type === 'recent') {
    const nextId = data.recentQuestions.length ? (Math.max(...data.recentQuestions.map(q => q.id)) + 1) : 1;
    item.id = nextId;
    item.topic = (item.topic || '').trim();
    item.language = (item.language || '').trim();
    data.recentQuestions.push(item);
  } else if (type === 'weekly') {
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
      // preserve original id
      item.id = data.recentQuestions[index].id;
      data.recentQuestions[index] = item;
    } else if (type === 'weekly') {
      if (typeof subIndex === 'number') {
        item.id = data.weeklyExam[index].questions[subIndex].id;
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
  // never send password back to the browser
  const { password: _p, ...safeUser } = user;
  res.json({ success: true, user: safeUser });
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

// user summary (safe - no password)
app.get('/api/user/:username', (req, res) => {
  const username = req.params.username;
  const data = loadData();
  const user = data.users.find(u => u.username === username);
  if (!user) return res.json({ success: false, message: 'User not found' });
  const { password: _p, ...safeUser } = user;
  res.json({ success: true, user: safeUser });
});

// Admin helper: return all users (passwords stripped for safety)
app.get('/api/_admin/users', (req, res) => {
  const data = loadData();
  const users = data.users.map(u => ({ username: u.username, email: u.email, stars: u.stars || 0 }));
  res.json({ users });
});

// ======================================================
//                GAME ARENA (1v1 Challenge)
// ======================================================
//
// Flow:
//  1. Challenger creates a game -> builds the question set the OPPONENT will play
//  2. Opponent accepts           -> builds the question set the CHALLENGER will play
//  3. Both play their own set (per-question time limit, points for right answers)
//  4. When both finish -> winner decided, stars awarded, leaderboard entry created
//
// Questions can come from ANY source: the question bank (random) and/or
// custom questions written by the players in ANY language on ANY topic.

const ALLOWED_COUNTS = [5, 10, 25, 50, 100];
const ALLOWED_TIMES = [10, 15, 20, 30];
const POINTS_CORRECT = 10;   // points for a correct answer within time
const POINTS_SPEED_BONUS = 5; // extra if answered within half the time limit
const WINNER_STARS = 3;
const DRAW_STARS = 1;

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Clean and validate a custom question written by a player (any language / topic)
function normalizeCustomQuestion(raw, idx) {
  if (!raw || typeof raw.question !== 'string') return null;
  const question = raw.question.trim();
  const options = (raw.options || []).map(o => String(o || '').trim()).filter(Boolean);
  const answer = String(raw.answer || '').trim();
  if (!question || options.length < 2 || !answer) return null;
  if (!options.includes(answer)) options.push(answer); // answer must be an option
  return {
    id: 'c' + idx + '_' + Math.random().toString(36).slice(2, 8),
    question,
    options: shuffle(options.slice(0, 6)),
    answer,
    topic: String(raw.topic || '').trim(),
    language: String(raw.language || '').trim(),
    source: 'custom'
  };
}

// Build a question set: custom questions first, fill the rest randomly from the bank
function buildQuestionSet(data, count, customQuestions) {
  const set = [];
  (customQuestions || []).forEach((raw, idx) => {
    if (set.length >= count) return;
    const q = normalizeCustomQuestion(raw, idx);
    if (q) set.push(q);
  });
  if (set.length < count) {
    const fill = shuffle(data.recentQuestions).slice(0, count - set.length);
    fill.forEach(q => set.push({
      id: 'b' + q.id + '_' + Math.random().toString(36).slice(2, 8),
      question: q.question,
      options: shuffle([...q.options]),
      answer: q.answer,
      topic: q.topic || '',
      language: q.language || '',
      source: 'bank'
    }));
  }
  return set;
}

// Remove answers before sending questions to the player
function sanitizeQuestions(questions) {
  return questions.map(q => ({
    id: q.id, question: q.question, options: q.options,
    topic: q.topic || '', language: q.language || ''
  }));
}

// Public game summary (no questions, no answers)
function gameSummary(g) {
  return {
    id: g.id,
    status: g.status,
    createdAt: g.createdAt,
    finishedAt: g.finishedAt || null,
    settings: g.settings,
    challenger: playerSummary(g.challenger),
    opponent: playerSummary(g.opponent),
    result: g.result || null
  };
}
function playerSummary(p) {
  return {
    username: p.username,
    finished: !!p.finished,
    score: p.finished ? p.score : null,
    correct: p.finished ? p.correct : null,
    total: p.questions ? p.questions.length : 0
  };
}

function findGame(data, gameId) {
  return data.games.find(g => g.id === gameId);
}

// list of users a player can challenge (safe: no passwords)
app.get('/api/users/public', (req, res) => {
  const data = loadData();
  res.json({ users: data.users.map(u => ({ username: u.username, stars: u.stars || 0 })) });
});

// CREATE game (challenger builds opponent's question set)
app.post('/api/game/create', (req, res) => {
  const { challenger, opponent, questionCount, timePerQuestion, customQuestions } = req.body;
  const data = loadData();

  if (!challenger || !opponent) return res.json({ success: false, message: 'Challenger and opponent required' });
  if (challenger === opponent) return res.json({ success: false, message: 'Cannot challenge yourself' });
  if (!data.users.find(u => u.username === challenger)) return res.json({ success: false, message: 'Challenger not found' });
  if (!data.users.find(u => u.username === opponent)) return res.json({ success: false, message: 'Opponent not found' });

  const count = ALLOWED_COUNTS.includes(Number(questionCount)) ? Number(questionCount) : 10;
  const perQ = ALLOWED_TIMES.includes(Number(timePerQuestion)) ? Number(timePerQuestion) : 15;

  const opponentSet = buildQuestionSet(data, count, customQuestions);
  if (!opponentSet.length) return res.json({ success: false, message: 'No questions created — bank is empty and no custom questions provided' });

  const game = {
    id: 'g' + Date.now() + Math.random().toString(36).slice(2, 6),
    status: 'pending', // pending -> active -> finished | declined | cancelled
    createdAt: new Date().toISOString(),
    settings: { questionCount: count, timePerQuestion: perQ },
    challenger: { username: challenger, questions: [], answers: null, score: 0, correct: 0, finished: false },
    opponent: { username: opponent, questions: opponentSet, answers: null, score: 0, correct: 0, finished: false }
  };
  data.games.push(game);
  saveData(data);
  res.json({ success: true, game: gameSummary(game) });
});

// ACCEPT game (opponent builds challenger's question set)
app.post('/api/game/accept', (req, res) => {
  const { gameId, username, customQuestions } = req.body;
  const data = loadData();
  const game = findGame(data, gameId);
  if (!game) return res.json({ success: false, message: 'Game not found' });
  if (game.status !== 'pending') return res.json({ success: false, message: 'This game is no longer pending' });
  if (game.opponent.username !== username) return res.json({ success: false, message: 'Only the opponent can accept the game' });

  const challengerSet = buildQuestionSet(data, game.settings.questionCount, customQuestions);
  if (!challengerSet.length) return res.json({ success: false, message: 'Failed to create question set' });

  game.challenger.questions = challengerSet;
  game.status = 'active';
  game.acceptedAt = new Date().toISOString();
  saveData(data);
  res.json({ success: true, game: gameSummary(game) });
});

// DECLINE game (opponent)
app.post('/api/game/decline', (req, res) => {
  const { gameId, username } = req.body;
  const data = loadData();
  const game = findGame(data, gameId);
  if (!game) return res.json({ success: false, message: 'Game not found' });
  if (game.status !== 'pending') return res.json({ success: false, message: 'This game is no longer pending' });
  if (game.opponent.username !== username) return res.json({ success: false, message: 'Only the opponent can decline the game' });
  game.status = 'declined';
  saveData(data);
  res.json({ success: true });
});

// CANCEL game (challenger cancels a pending game) — delete it entirely
app.post('/api/game/cancel', (req, res) => {
  const { gameId, username } = req.body;
  const data = loadData();
  const idx = data.games.findIndex(g => g.id === gameId);
  if (idx === -1) return res.json({ success: false, message: 'Game not found' });
  const game = data.games[idx];
  if (game.challenger.username !== username) return res.json({ success: false, message: 'Only the challenger can cancel the game' });
  if (game.status !== 'pending') return res.json({ success: false, message: 'Only pending games can be cancelled' });
  data.games.splice(idx, 1);
  saveData(data);
  res.json({ success: true });
});

// LIST my games (both roles) — newest first
app.get('/api/games/:username', (req, res) => {
  const username = req.params.username;
  const data = loadData();
  const games = data.games
    .filter(g => g.challenger.username === username || g.opponent.username === username)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(gameSummary);
  res.json({ success: true, games });
});

// GET my question set for playing (answers stripped!)
app.get('/api/game/:id/play', (req, res) => {
  const username = req.query.username;
  const data = loadData();
  const game = findGame(data, req.params.id);
  if (!game) return res.json({ success: false, message: 'Game not found' });
  if (game.status !== 'active') return res.json({ success: false, message: 'Game is not active' });

  let player = null;
  if (game.challenger.username === username) player = game.challenger;
  else if (game.opponent.username === username) player = game.opponent;
  if (!player) return res.json({ success: false, message: 'You are not a player in this game' });
  if (player.finished) return res.json({ success: false, message: 'You have already finished playing' });

  res.json({
    success: true,
    settings: game.settings,
    questions: sanitizeQuestions(player.questions)
  });
});

// SUBMIT answers — scored on the server
// body: { gameId, username, answers: [{ id, answer, timeTaken }] }
app.post('/api/game/submit', (req, res) => {
  const { gameId, username, answers } = req.body;
  const data = loadData();
  const game = findGame(data, gameId);
  if (!game) return res.json({ success: false, message: 'Game not found' });
  if (game.status !== 'active') return res.json({ success: false, message: 'Game is not active' });

  let player = null, other = null;
  if (game.challenger.username === username) { player = game.challenger; other = game.opponent; }
  else if (game.opponent.username === username) { player = game.opponent; other = game.challenger; }
  if (!player) return res.json({ success: false, message: 'You are not a player in this game' });
  if (player.finished) return res.json({ success: false, message: 'You have already submitted your answers' });

  const timeLimit = game.settings.timePerQuestion;
  let score = 0, correct = 0;
  const detail = [];
  player.questions.forEach(q => {
    const a = (answers || []).find(x => x.id === q.id);
    const timeTaken = a ? Math.max(0, Number(a.timeTaken) || 0) : timeLimit;
    const given = a ? a.answer : null;
    const isCorrect = given !== null && given === q.answer && timeTaken <= timeLimit;
    let pts = 0;
    if (isCorrect) {
      pts = POINTS_CORRECT + (timeTaken <= timeLimit / 2 ? POINTS_SPEED_BONUS : 0);
      correct++;
      score += pts;
    }
    detail.push({ id: q.id, correct: isCorrect, points: pts });
  });

  player.score = score;
  player.correct = correct;
  player.finished = true;
  player.finishedAt = new Date().toISOString();
  player.answers = answers || [];

  let result = null;
  // both finished -> finalize game
  if (other.finished) {
    game.status = 'finished';
    game.finishedAt = new Date().toISOString();
    const c = game.challenger, o = game.opponent;
    if (c.score === o.score) {
      result = { draw: true, champion: null, championPoints: c.score, runnerUpPoints: o.score };
      awardStars(data, c.username, DRAW_STARS);
      awardStars(data, o.username, DRAW_STARS);
    } else {
      const champ = c.score > o.score ? c : o;
      const loser = c.score > o.score ? o : c;
      result = {
        draw: false,
        champion: champ.username,
        runnerUp: loser.username,
        championPoints: champ.score,
        runnerUpPoints: loser.score,
        championCorrect: champ.correct,
        runnerUpCorrect: loser.correct
      };
      awardStars(data, champ.username, WINNER_STARS);
    }
    game.result = result;
    // leaderboard entry with full game details
    data.leaderboard.push({
      id: 'lb' + Date.now() + Math.random().toString(36).slice(2, 5),
      gameId: game.id,
      date: game.finishedAt,
      draw: result.draw,
      champion: result.champion,
      runnerUp: result.draw ? null : result.runnerUp,
      players: [
        { username: c.username, points: c.score, correct: c.correct, total: c.questions.length },
        { username: o.username, points: o.score, correct: o.correct, total: o.questions.length }
      ],
      settings: game.settings
    });
  }

  saveData(data);
  const me = data.users.find(u => u.username === username);
  res.json({
    success: true,
    score, correct,
    total: player.questions.length,
    detail,
    gameFinished: game.status === 'finished',
    result,
    stars: me ? me.stars : 0
  });
});

function awardStars(data, username, stars) {
  const user = data.users.find(u => u.username === username);
  if (user) user.stars = (user.stars || 0) + stars;
}

// LEADERBOARD: champions ranking + recent finished games
app.get('/api/leaderboard', (req, res) => {
  const data = loadData();
  const agg = {};
  data.leaderboard.forEach(e => {
    e.players.forEach(p => {
      if (!agg[p.username]) agg[p.username] = { username: p.username, wins: 0, gamesPlayed: 0, totalPoints: 0 };
      agg[p.username].gamesPlayed++;
      agg[p.username].totalPoints += p.points;
    });
    if (!e.draw && e.champion && agg[e.champion]) agg[e.champion].wins++;
  });
  const champions = Object.values(agg).sort((a, b) => b.wins - a.wins || b.totalPoints - a.totalPoints);
  const recentGames = [...data.leaderboard].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 30);
  res.json({ success: true, champions, recentGames });
});

// ===================== ADMIN CRUD =====================

// Admin: update user (email / password / stars)
app.post('/api/admin/user/update', (req, res) => {
  const { username, email, password, stars } = req.body;
  const data = loadData();
  const user = data.users.find(u => u.username === username);
  if (!user) return res.json({ success: false, message: 'User not found' });
  if (typeof email === 'string') user.email = email.trim();
  if (typeof password === 'string' && password.trim()) user.password = password.trim();
  if (stars !== undefined && stars !== null && stars !== '') user.stars = Math.max(0, Number(stars) || 0);
  saveData(data);
  res.json({ success: true });
});

// Admin: delete user (and their pending/active games)
app.post('/api/admin/user/delete', (req, res) => {
  const { username } = req.body;
  const data = loadData();
  const idx = data.users.findIndex(u => u.username === username);
  if (idx === -1) return res.json({ success: false, message: 'User not found' });
  data.users.splice(idx, 1);
  data.games = data.games.filter(g =>
    g.status === 'finished' || (g.challenger.username !== username && g.opponent.username !== username)
  );
  saveData(data);
  res.json({ success: true });
});

// Admin: list all games
app.get('/api/admin/games', (req, res) => {
  const data = loadData();
  const games = [...data.games].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map(gameSummary);
  res.json({ success: true, games });
});

// Admin: delete a game
app.post('/api/admin/game/delete', (req, res) => {
  const { gameId } = req.body;
  const data = loadData();
  const idx = data.games.findIndex(g => g.id === gameId);
  if (idx === -1) return res.json({ success: false, message: 'Game not found' });
  data.games.splice(idx, 1);
  saveData(data);
  res.json({ success: true });
});

// Admin: delete a leaderboard entry
app.post('/api/admin/leaderboard/delete', (req, res) => {
  const { id } = req.body;
  const data = loadData();
  const idx = data.leaderboard.findIndex(e => e.id === id);
  if (idx === -1) return res.json({ success: false, message: 'Entry not found' });
  data.leaderboard.splice(idx, 1);
  saveData(data);
  res.json({ success: true });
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
