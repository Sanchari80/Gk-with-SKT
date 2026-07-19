// server.js — MongoDB (Mongoose) version
// All API endpoints are IDENTICAL to the previous data.json version,
// so no frontend file needs any change.
require('dotenv').config();
const express = require('express');
const path = require('path');
const mongoose = require('mongoose');

const app = express();
const PORT = process.env.PORT || 3626;
const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error('❌ MONGODB_URI missing. Create a .env file (see .env.example).');
  process.exit(1);
}

app.use(express.json({ limit: '2mb' }));

// serve public and admin static files
app.use(express.static(path.join(__dirname, 'public')));
app.use('/admin', express.static(path.join(__dirname, 'admin')));

// ======================================================
//                    MONGOOSE MODELS
// ======================================================
const questionSchema = new mongoose.Schema({
  id: { type: Number, unique: true, index: true },
  question: String,
  options: [String],
  answer: String,
  topic: { type: String, default: '' },
  language: { type: String, default: '' }
}, { versionKey: false });

const weeklyExamSchema = new mongoose.Schema({
  week: { type: String, index: true }, // YYYY-MM-DD
  questions: [{
    _id: false,
    id: String,
    question: String,
    options: [String],
    answer: String
  }]
}, { versionKey: false });

const userSchema = new mongoose.Schema({
  username: { type: String, unique: true, index: true },
  email: { type: String, default: '' },
  password: String,
  stars: { type: Number, default: 0 },
  // profile fields
  avatar: { type: String, default: '' },   // profile picture (base64 data URL, stored in MongoDB)
  location: { type: String, default: '' },
  institute: { type: String, default: '' },   // educational institute
  github: { type: String, default: '' },
  linkedin: { type: String, default: '' },
  // set to 'admin' directly in MongoDB to mark someone as admin
  role: { type: String, default: 'user' }
}, { versionKey: false, timestamps: true });

const gamePlayerSchema = new mongoose.Schema({
  _id: false,
  username: String,
  questions: [{
    _id: false,
    id: String, question: String, options: [String], answer: String,
    topic: String, language: String, source: String
  }],
  answers: { type: Array, default: null },
  score: { type: Number, default: 0 },
  correct: { type: Number, default: 0 },
  finished: { type: Boolean, default: false },
  finishedAt: String
});

const gameSchema = new mongoose.Schema({
  id: { type: String, unique: true, index: true },
  status: { type: String, default: 'pending' }, // pending -> active -> finished | declined
  createdAt: String,
  acceptedAt: String,
  finishedAt: String,
  deadline: String,   // active games auto-finish after this time
  settings: { questionCount: Number, timePerQuestion: Number },
  challenger: gamePlayerSchema,
  opponent: gamePlayerSchema,
  result: { type: mongoose.Schema.Types.Mixed, default: null }
}, { versionKey: false });

const leaderboardSchema = new mongoose.Schema({
  id: { type: String, unique: true, index: true },
  gameId: String,
  date: String,
  draw: Boolean,
  champion: String,
  runnerUp: String,
  players: [{
    _id: false,
    username: String, points: Number, correct: Number, total: Number
  }],
  settings: { questionCount: Number, timePerQuestion: Number }
}, { versionKey: false });

const visitorSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: 'main' },
  total: { type: Number, default: 0 },
  today: { type: Number, default: 0 },
  lastDate: { type: String, default: '' }
}, { versionKey: false });

const Question = mongoose.model('Question', questionSchema);
const WeeklyExam = mongoose.model('WeeklyExam', weeklyExamSchema);
const User = mongoose.model('User', userSchema);
const Game = mongoose.model('Game', gameSchema);
const Leaderboard = mongoose.model('Leaderboard', leaderboardSchema);
const weeklyAttemptSchema = new mongoose.Schema({
  id: { type: String, unique: true, index: true },
  username: { type: String, index: true },
  weekKey: { type: String, index: true },   // e.g. "2026-W29" — one attempt per user per week
  topic: String,
  language: String,
  difficulty: String,
  questions: [{
    _id: false,
    id: String, question: String, options: [String], answer: String,
    topic: String, language: String, source: String
  }],
  startedAt: String,
  deadline: String,
  finished: { type: Boolean, default: false },
  finishedAt: String,
  score: { type: Number, default: 0 },     // points (10 per correct)
  correct: { type: Number, default: 0 },
  total: { type: Number, default: 0 }
}, { versionKey: false });
weeklyAttemptSchema.index({ username: 1, weekKey: 1 }, { unique: true });

const WeeklyAttempt = mongoose.model('WeeklyAttempt', weeklyAttemptSchema);

const Visitor = mongoose.model('Visitor', visitorSchema);

// small helper for async routes
const wrap = fn => (req, res) => fn(req, res).catch(err => {
  console.error(err);
  res.status(500).json({ success: false, message: 'Server error', error: err.message });
});

// strip password from a user doc
function safeUser(u) {
  const { password, ...rest } = u.toObject ? u.toObject() : u;
  return rest;
}

// ======================================================
//                 VISITOR COUNTER
// ======================================================
app.get('/api/track-visit', wrap(async (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  let v = await Visitor.findOne({ key: 'main' });
  if (!v) v = new Visitor({ key: 'main' });
  v.total += 1;
  if (v.lastDate !== today) { v.today = 1; v.lastDate = today; }
  else v.today += 1;
  await v.save();
  res.json({ message: 'Visit counted' });
}));

app.get('/api/visitor-stats', wrap(async (req, res) => {
  const v = await Visitor.findOne({ key: 'main' }) || { total: 0, today: 0, lastDate: '' };
  res.json({ total: v.total, today: v.today, lastDate: v.lastDate });
}));

// ======================================================
//                 QUESTIONS / WEEKLY
// ======================================================
app.get('/api/recent', wrap(async (req, res) => {
  const qs = await Question.find({}, { _id: 0 }).sort({ id: 1 }).limit(200);
  res.json(qs);
}));

app.get('/api/weekly', wrap(async (req, res) => {
  const ws = await WeeklyExam.find({}, { _id: 0 }).sort({ _id: 1 });
  res.json(ws);
}));

// ======================================================
//              ADMIN AUTHENTICATION
//  Password lives in .env (ADMIN_PASSWORD). Login returns
//  a 12-hour token; every /api/admin/* and /api/_admin/*
//  route below is blocked without a valid token.
// ======================================================
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const adminTokens = new Map(); // token -> expiry timestamp

function makeAdminToken() {
  return 'adm_' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

app.post('/api/admin/login', (req, res) => {
  if (!ADMIN_PASSWORD) {
    return res.json({ success: false, message: 'ADMIN_PASSWORD is not set in .env' });
  }
  if ((req.body.password || '') !== ADMIN_PASSWORD) {
    return res.json({ success: false, message: 'Wrong password' });
  }
  // clean expired tokens occasionally
  for (const [t, exp] of adminTokens) if (exp < Date.now()) adminTokens.delete(t);
  const token = makeAdminToken();
  adminTokens.set(token, Date.now() + 12 * 3600 * 1000); // valid 12 hours
  res.json({ success: true, token });
});

function requireAdmin(req, res, next) {
  const t = req.headers['x-admin-token'];
  const exp = t && adminTokens.get(t);
  if (exp && exp > Date.now()) return next();
  res.status(401).json({ success: false, message: 'Admin login required' });
}
// guard everything admin from this point on (login route above stays open)
app.use(['/api/admin', '/api/_admin'], requireAdmin);

// /admin or /admin/ -> admin panel page
app.get(['/admin', '/admin/'], (req, res) => {
  res.sendFile(path.join(__dirname, 'admin', 'admin.html'));
});

// Admin: add question (body: { type: 'recent'|'weekly', item })
app.post('/api/admin/add', wrap(async (req, res) => {
  const { type, item } = req.body;
  if (type === 'recent') {
    const last = await Question.findOne().sort({ id: -1 });
    const nextId = last ? last.id + 1 : 1;
    await Question.create({
      id: nextId,
      question: item.question,
      options: item.options || [],
      answer: item.answer,
      topic: (item.topic || '').trim(),
      language: (item.language || '').trim()
    });
  } else if (type === 'weekly') {
    // item = { week, questions: [...] }
    const existing = await WeeklyExam.findOne({ week: item.week });
    if (existing) {
      existing.questions = existing.questions.concat(item.questions);
      await existing.save();
    } else {
      await WeeklyExam.create({ week: item.week, questions: item.questions });
    }
  } else {
    return res.status(400).json({ success: false, message: 'Invalid type' });
  }
  res.json({ success: true });
}));

// Admin: update — index-based, same contract as before
app.post('/api/admin/update', wrap(async (req, res) => {
  const { type, index, subIndex, item } = req.body;
  if (type === 'recent') {
    const list = await Question.find().sort({ id: 1 });
    const target = list[index];
    if (!target) return res.json({ success: false, message: 'Question not found' });
    target.question = item.question;
    target.options = item.options || [];
    target.answer = item.answer;
    target.topic = (item.topic || '').trim();
    target.language = (item.language || '').trim();
    await target.save(); // original numeric id preserved
  } else if (type === 'weekly') {
    const list = await WeeklyExam.find().sort({ _id: 1 });
    const weekDoc = list[index];
    if (!weekDoc) return res.json({ success: false, message: 'Exam not found' });
    if (typeof subIndex === 'number') {
      if (!weekDoc.questions[subIndex]) return res.json({ success: false, message: 'Question not found' });
      const oldId = weekDoc.questions[subIndex].id;
      weekDoc.questions[subIndex] = { ...item, id: oldId };
    } else {
      weekDoc.week = item.week || weekDoc.week;
      if (item.questions) weekDoc.questions = item.questions;
    }
    await weekDoc.save();
  } else {
    return res.status(400).json({ success: false, message: 'Invalid type' });
  }
  res.json({ success: true });
}));

// Admin: delete — index-based, same contract as before
app.post('/api/admin/delete', wrap(async (req, res) => {
  const { type, index, subIndex } = req.body;
  if (type === 'recent') {
    const list = await Question.find().sort({ id: 1 });
    const target = list[index];
    if (!target) return res.json({ success: false, message: 'Question not found' });
    await Question.deleteOne({ _id: target._id });
  } else if (type === 'weekly') {
    const list = await WeeklyExam.find().sort({ _id: 1 });
    const weekDoc = list[index];
    if (!weekDoc) return res.json({ success: false, message: 'Exam not found' });
    if (typeof subIndex === 'number') {
      weekDoc.questions.splice(subIndex, 1);
      await weekDoc.save();
    } else {
      await WeeklyExam.deleteOne({ _id: weekDoc._id });
    }
  } else {
    return res.status(400).json({ success: false, message: 'Invalid type' });
  }
  res.json({ success: true });
}));

// ======================================================
//                       USERS
// ======================================================
app.post('/api/user/register', wrap(async (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !password) return res.json({ success: false, message: 'Required fields missing' });
  const exists = await User.findOne({ username });
  if (exists) return res.json({ success: false, message: 'Username exists' });
  await User.create({ username: username.trim(), email: (email || '').trim(), password, stars: 0 });
  res.json({ success: true });
}));

app.post('/api/user/login', wrap(async (req, res) => {
  const { username, password } = req.body;
  const user = await User.findOne({ username, password });
  if (!user) return res.json({ success: false, message: 'Invalid credentials' });
  res.json({ success: true, user: safeUser(user) });
}));

app.post('/api/user/addStar', wrap(async (req, res) => {
  const { username, stars } = req.body;
  const user = await User.findOneAndUpdate(
    { username },
    { $inc: { stars: Number(stars || 0) } },
    { new: true }
  );
  if (!user) return res.json({ success: false, message: 'User not found' });
  res.json({ success: true, stars: user.stars });
}));

// Submit weekly exam answers
app.post('/api/submitExam', wrap(async (req, res) => {
  const { username, week, answers } = req.body;
  const weekObj = await WeeklyExam.findOne({ week });
  if (!weekObj) return res.json({ success: false, message: 'No exam scheduled for this date' });

  const questions = weekObj.questions;
  let correct = 0;
  for (const q of questions) {
    const userAnsObj = (answers || []).find(a => a.id === q.id);
    if (userAnsObj && userAnsObj.answer === q.answer) correct++;
  }

  const total = questions.length || 1;
  const award = correct === total ? 3 : Math.round((correct / total) * 3);

  const user = await User.findOneAndUpdate(
    { username },
    { $inc: { stars: award } },
    { new: true }
  );
  if (!user) return res.json({ success: false, message: 'User not found' });

  res.json({ success: true, correct, total, award, stars: user.stars });
}));

// user summary (safe - no password)
app.get('/api/user/:username', wrap(async (req, res) => {
  const user = await User.findOne({ username: req.params.username });
  if (!user) return res.json({ success: false, message: 'User not found' });
  res.json({ success: true, user: safeUser(user) });
}));

// Admin helper: return all users (passwords stripped)
app.get('/api/_admin/users', wrap(async (req, res) => {
  const users = await User.find().sort({ createdAt: 1 });
  res.json({ users: users.map(u => ({ username: u.username, email: u.email, stars: u.stars || 0 })) });
}));

// ======================================================
//              SEARCH & PUBLIC PROFILES
// ======================================================

// Search users by name (public) — every registered account is searchable
app.get('/api/users/search', wrap(async (req, res) => {
  const q = (req.query.q || '').trim();
  // escape regex special chars so any name is safe to search
  const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = q ? { username: { $regex: safe, $options: 'i' } } : {};
  const users = await User.find(filter).sort({ username: 1 }).limit(30);
  res.json({
    success: true,
    users: users.map(u => ({
      username: u.username,
      stars: u.stars || 0,
      role: u.role || 'user',
      avatar: u.avatar || '',
      location: u.location || '',
      institute: u.institute || ''
    }))
  });
}));

// Public profile (no password, no email)
app.get('/api/profile/:username', wrap(async (req, res) => {
  const u = await User.findOne({ username: req.params.username });
  if (!u) return res.json({ success: false, message: 'User not found' });
  res.json({
    success: true,
    profile: {
      username: u.username,
      stars: u.stars || 0,
      role: u.role || 'user',
      avatar: u.avatar || '',
      location: u.location || '',
      institute: u.institute || '',
      github: u.github || '',
      linkedin: u.linkedin || '',
      joined: u.createdAt
    }
  });
}));

// Upload / change own profile picture (stored in MongoDB, so it never gets lost)
app.post('/api/profile/avatar', wrap(async (req, res) => {
  const { username, avatar } = req.body;
  const u = await User.findOne({ username });
  if (!u) return res.json({ success: false, message: 'User not found' });
  if (typeof avatar !== 'string' || !avatar.startsWith('data:image/')) {
    return res.json({ success: false, message: 'Invalid image data' });
  }
  // client resizes to 256x256 JPEG (~20-50KB); hard cap for safety
  if (avatar.length > 400000) {
    return res.json({ success: false, message: 'Image too large — please try a smaller photo' });
  }
  u.avatar = avatar;
  await u.save();
  res.json({ success: true });
}));

// Update own profile (location / institute / github / linkedin)
app.post('/api/profile/update', wrap(async (req, res) => {
  const { username, location, institute, github, linkedin } = req.body;
  const u = await User.findOne({ username });
  if (!u) return res.json({ success: false, message: 'User not found' });
  if (typeof location === 'string') u.location = location.trim();
  if (typeof institute === 'string') u.institute = institute.trim();
  if (typeof github === 'string') u.github = github.trim();
  if (typeof linkedin === 'string') u.linkedin = linkedin.trim();
  await u.save();
  res.json({ success: true });
}));

// ======================================================
//                GAME ARENA (1v1 Challenge)
// ======================================================
const ALLOWED_COUNTS = [5, 10, 25, 50, 100];
const TIME_PER_QUESTION = 15;      // fixed: 15 seconds per question (auto)
const DEADLINE_GRACE = 30;         // extra seconds so a player mid-question isn't cut off unfairly
const POINTS_CORRECT = 10;
const POINTS_SPEED_BONUS = 5;
const WINNER_STARS = 3;
const DRAW_STARS = 1;

// finalize a game: decide champion, award stars, write leaderboard entry
async function finalizeGame(game) {
  game.status = 'finished';
  game.finishedAt = new Date().toISOString();
  const c = game.challenger, o = game.opponent;

  // did anyone actually play? (never-submitted players have answers === null)
  const cPlayed = Array.isArray(c.answers);
  const oPlayed = Array.isArray(o.answers);

  let result;
  if (c.score === o.score) {
    result = { draw: true, champion: null, championPoints: c.score, runnerUpPoints: o.score };
    if (cPlayed || oPlayed) { // no reward if the game simply expired untouched
      await User.updateOne({ username: c.username }, { $inc: { stars: DRAW_STARS } });
      await User.updateOne({ username: o.username }, { $inc: { stars: DRAW_STARS } });
    }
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
    await User.updateOne({ username: champ.username }, { $inc: { stars: WINNER_STARS } });
  }
  game.result = result;

  // only record on the leaderboard if at least one player actually played
  if (cPlayed || oPlayed) {
    await Leaderboard.create({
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
  await game.save();
  return result;
}

// auto-finish active games whose total time (questions × 30s) has run out
async function finalizeExpiredGames() {
  const now = new Date();
  const expired = await Game.find({ status: 'active', deadline: { $lt: now.toISOString() } });
  for (const game of expired) {
    // whoever hasn't submitted gets 0 (their answers stay null = never played)
    for (const p of [game.challenger, game.opponent]) {
      if (!p.finished) {
        p.finished = true;
        p.finishedAt = now.toISOString();
        p.score = 0;
        p.correct = 0;
      }
    }
    await finalizeGame(game);
  }
}
// sweep once a minute, and also lazily on list/leaderboard requests
setInterval(() => finalizeExpiredGames().catch(err => console.error('expiry sweep:', err)), 60 * 1000);

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function normalizeCustomQuestion(raw, idx) {
  if (!raw || typeof raw.question !== 'string') return null;
  const question = raw.question.trim();
  const options = (raw.options || []).map(o => String(o || '').trim()).filter(Boolean);
  const answer = String(raw.answer || '').trim();
  if (!question || options.length < 2 || !answer) return null;
  if (!options.includes(answer)) options.push(answer);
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

// Build a question set: custom first, fill the rest randomly from the bank
async function buildQuestionSet(count, customQuestions) {
  const set = [];
  (customQuestions || []).forEach((raw, idx) => {
    if (set.length >= count) return;
    const q = normalizeCustomQuestion(raw, idx);
    if (q) set.push(q);
  });
  if (set.length < count) {
    // efficient random sample straight from MongoDB
    const fill = await Question.aggregate([{ $sample: { size: count - set.length } }]);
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

function sanitizeQuestions(questions) {
  return questions.map(q => ({
    id: q.id, question: q.question, options: q.options,
    topic: q.topic || '', language: q.language || ''
  }));
}

function gameSummary(g) {
  return {
    id: g.id,
    status: g.status,
    createdAt: g.createdAt,
    finishedAt: g.finishedAt || null,
    deadline: g.deadline || null,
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

// list of users a player can challenge (safe: no passwords)
app.get('/api/users/public', wrap(async (req, res) => {
  const users = await User.find().sort({ username: 1 });
  res.json({ users: users.map(u => ({ username: u.username, stars: u.stars || 0 })) });
}));

// CREATE game
app.post('/api/game/create', wrap(async (req, res) => {
  const { challenger, opponent, questionCount, timePerQuestion, customQuestions } = req.body;

  if (!challenger || !opponent) return res.json({ success: false, message: 'Challenger and opponent required' });
  if (challenger === opponent) return res.json({ success: false, message: 'Cannot challenge yourself' });
  if (!await User.findOne({ username: challenger })) return res.json({ success: false, message: 'Challenger not found' });
  if (!await User.findOne({ username: opponent })) return res.json({ success: false, message: 'Opponent not found' });

  const count = ALLOWED_COUNTS.includes(Number(questionCount)) ? Number(questionCount) : 10;
  const perQ = TIME_PER_QUESTION; // fixed 15s per question — not client-configurable

  const opponentSet = await buildQuestionSet(count, customQuestions);
  if (!opponentSet.length) return res.json({ success: false, message: 'No questions created — bank is empty and no custom questions provided' });

  const game = await Game.create({
    id: 'g' + Date.now() + Math.random().toString(36).slice(2, 6),
    status: 'pending',
    createdAt: new Date().toISOString(),
    settings: { questionCount: count, timePerQuestion: perQ },
    challenger: { username: challenger, questions: [], answers: null, score: 0, correct: 0, finished: false },
    opponent: { username: opponent, questions: opponentSet, answers: null, score: 0, correct: 0, finished: false }
  });
  res.json({ success: true, game: gameSummary(game) });
}));

// ACCEPT game
app.post('/api/game/accept', wrap(async (req, res) => {
  const { gameId, username, customQuestions } = req.body;
  const game = await Game.findOne({ id: gameId });
  if (!game) return res.json({ success: false, message: 'Game not found' });
  if (game.status !== 'pending') return res.json({ success: false, message: 'This game is no longer pending' });
  if (game.opponent.username !== username) return res.json({ success: false, message: 'Only the opponent can accept the game' });

  const challengerSet = await buildQuestionSet(game.settings.questionCount, customQuestions);
  if (!challengerSet.length) return res.json({ success: false, message: 'Failed to create question set' });

  game.challenger.questions = challengerSet;
  game.status = 'active';
  game.acceptedAt = new Date().toISOString();
  // total game time = questions × 15s (+ small grace); after this the game auto-finishes
  const totalSeconds = game.settings.questionCount * TIME_PER_QUESTION + DEADLINE_GRACE;
  game.deadline = new Date(Date.now() + totalSeconds * 1000).toISOString();
  await game.save();
  res.json({ success: true, game: gameSummary(game) });
}));

// DECLINE game
app.post('/api/game/decline', wrap(async (req, res) => {
  const { gameId, username } = req.body;
  const game = await Game.findOne({ id: gameId });
  if (!game) return res.json({ success: false, message: 'Game not found' });
  if (game.status !== 'pending') return res.json({ success: false, message: 'This game is no longer pending' });
  if (game.opponent.username !== username) return res.json({ success: false, message: 'Only the opponent can decline the game' });
  game.status = 'declined';
  await game.save();
  res.json({ success: true });
}));

// CANCEL game (challenger cancels a pending game)
app.post('/api/game/cancel', wrap(async (req, res) => {
  const { gameId, username } = req.body;
  const game = await Game.findOne({ id: gameId });
  if (!game) return res.json({ success: false, message: 'Game not found' });
  if (game.challenger.username !== username) return res.json({ success: false, message: 'Only the challenger can cancel the game' });
  if (game.status !== 'pending') return res.json({ success: false, message: 'Only pending games can be cancelled' });
  await Game.deleteOne({ id: gameId });
  res.json({ success: true });
}));

// LIST my games
app.get('/api/games/:username', wrap(async (req, res) => {
  await finalizeExpiredGames(); // auto-finish any timed-out games first
  const username = req.params.username;
  const games = await Game.find({
    $or: [{ 'challenger.username': username }, { 'opponent.username': username }]
  }).sort({ createdAt: -1 });
  res.json({ success: true, games: games.map(gameSummary) });
}));

// GET my question set for playing (answers stripped!)
app.get('/api/game/:id/play', wrap(async (req, res) => {
  const username = req.query.username;
  const game = await Game.findOne({ id: req.params.id });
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
}));

// SUBMIT answers — scored on the server
app.post('/api/game/submit', wrap(async (req, res) => {
  const { gameId, username, answers } = req.body;
  const game = await Game.findOne({ id: gameId });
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
  if (other.finished) {
    result = await finalizeGame(game); // decides champion, awards stars, writes leaderboard, saves
  } else {
    await game.save();
  }
  const me = await User.findOne({ username });
  res.json({
    success: true,
    score, correct,
    total: player.questions.length,
    detail,
    gameFinished: game.status === 'finished',
    result,
    stars: me ? me.stars : 0
  });
}));

// LEADERBOARD
app.get('/api/leaderboard', wrap(async (req, res) => {
  await finalizeExpiredGames();
  const entries = await Leaderboard.find();
  const agg = {};
  entries.forEach(e => {
    e.players.forEach(p => {
      if (!agg[p.username]) agg[p.username] = { username: p.username, wins: 0, gamesPlayed: 0, totalPoints: 0 };
      agg[p.username].gamesPlayed++;
      agg[p.username].totalPoints += p.points;
    });
    if (!e.draw && e.champion && agg[e.champion]) agg[e.champion].wins++;
  });
  const champions = Object.values(agg).sort((a, b) => b.wins - a.wins || b.totalPoints - a.totalPoints);
  const recentGames = [...entries]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 30);
  res.json({ success: true, champions, recentGames });
}));

// ===================== ADMIN CRUD =====================
app.post('/api/admin/user/update', wrap(async (req, res) => {
  const { username, email, password, stars } = req.body;
  const user = await User.findOne({ username });
  if (!user) return res.json({ success: false, message: 'User not found' });
  if (typeof email === 'string') user.email = email.trim();
  if (typeof password === 'string' && password.trim()) user.password = password.trim();
  if (stars !== undefined && stars !== null && stars !== '') user.stars = Math.max(0, Number(stars) || 0);
  await user.save();
  res.json({ success: true });
}));

app.post('/api/admin/user/delete', wrap(async (req, res) => {
  const { username } = req.body;
  const result = await User.deleteOne({ username });
  if (result.deletedCount === 0) return res.json({ success: false, message: 'User not found' });
  // remove their unfinished games
  await Game.deleteMany({
    status: { $ne: 'finished' },
    $or: [{ 'challenger.username': username }, { 'opponent.username': username }]
  });
  res.json({ success: true });
}));

app.get('/api/admin/games', wrap(async (req, res) => {
  await finalizeExpiredGames();
  const games = await Game.find().sort({ createdAt: -1 });
  res.json({ success: true, games: games.map(gameSummary) });
}));

app.post('/api/admin/game/delete', wrap(async (req, res) => {
  const result = await Game.deleteOne({ id: req.body.gameId });
  if (result.deletedCount === 0) return res.json({ success: false, message: 'Game not found' });
  res.json({ success: true });
}));

app.post('/api/admin/leaderboard/delete', wrap(async (req, res) => {
  const result = await Leaderboard.deleteOne({ id: req.body.id });
  if (result.deletedCount === 0) return res.json({ success: false, message: 'Entry not found' });
  res.json({ success: true });
}));

// ======================================================
//        AI QUESTION GENERATOR (Google Gemini API)
// ======================================================
// Shared helper — used by both the admin panel and players in Game Arena
// `avoid` = list of question strings the AI must NOT repeat (for multi-batch generation)
async function generateAIQuestions({ topic, language, count, difficulty, avoid }) {
  const API_KEY = process.env.GEMINI_API_KEY;
  if (!API_KEY) {
    throw new Error('GEMINI_API_KEY is missing in .env — get one from https://aistudio.google.com/apikey');
  }

  const n = Math.min(Math.max(Number(count) || 10, 1), 25); // 1–25 per batch

  // keep the avoid list bounded so the prompt stays small
  const avoidList = Array.isArray(avoid) ? avoid.slice(-60).map(q => String(q).trim()).filter(Boolean) : [];
  const avoidBlock = avoidList.length
    ? `\n\nDo NOT repeat or closely rephrase any of these already-used questions:\n${avoidList.map(q => '- ' + q).join('\n')}\nEvery generated question must be about a DIFFERENT fact than the ones above.`
    : '';

  const prompt = `Generate ${n} unique multiple-choice general knowledge quiz questions.

Topic: ${topic || 'general knowledge (mixed)'}
Language: write ALL question text, options and answers in ${language || 'English'}
Difficulty: ${difficulty || 'medium'}

Rules:
- Each question must have exactly 4 options with only ONE correct answer.
- The "answer" value must EXACTLY match one of the 4 options (character for character).
- Questions must be factual, unambiguous, and family-friendly.
- Cover varied subtopics — do not ask multiple questions about the same fact.
- Do not number the questions.
- Respond with ONLY a raw JSON array. No markdown fences, no explanation, no extra text.

Format:
[{"question":"...","options":["...","...","...","..."],"answer":"..."}]${avoidBlock}`;

  const model = process.env.AI_MODEL || 'gemini-3.1-flash-lite';
  const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': API_KEY,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        maxOutputTokens: 8192,
        temperature: 0.8
      }
    })
  });

  const data = await resp.json();
  if (data.error) {
    throw new Error('AI API error: ' + (data.error.message || data.error.status));
  }

  const text = (((data.candidates || [])[0] || {}).content?.parts || [])
    .map(p => p.text || '')
    .join('\n');

  let list;
  try {
    list = JSON.parse(text.replace(/```json|```/g, '').trim());
    if (!Array.isArray(list)) throw new Error('not an array');
  } catch (e) {
    throw new Error('Could not parse AI response as JSON. Please try again.');
  }

  // validate: must have question, 2+ options, answer must be one of the options
  return list.filter(q =>
    q && typeof q.question === 'string' && q.question.trim() &&
    Array.isArray(q.options) && q.options.length >= 2 &&
    typeof q.answer === 'string' && q.options.includes(q.answer)
  ).map(q => ({
    question: q.question.trim(),
    options: q.options.map(o => String(o).trim()),
    answer: String(q.answer).trim()
  }));
}

// ADMIN: generate questions and save them into the question bank
// POST /api/admin/ai-generate  { topic, language, count, difficulty }
app.post('/api/admin/ai-generate', wrap(async (req, res) => {
  const { topic, language, count, difficulty } = req.body;

  let valid;
  try {
    valid = await generateAIQuestions({ topic, language, count, difficulty });
  } catch (e) {
    return res.json({ success: false, message: e.message });
  }

  // insert with next ids, skipping duplicates already in the bank
  const last = await Question.findOne().sort({ id: -1 });
  let nextId = last ? last.id + 1 : 1;
  const inserted = [];
  for (const q of valid) {
    const dup = await Question.findOne({ question: q.question });
    if (dup) continue;
    await Question.create({
      id: nextId++,
      question: q.question,
      options: q.options,
      answer: q.answer,
      topic: (topic || '').trim(),
      language: (language || 'English').trim()
    });
    inserted.push(q.question);
  }

  res.json({
    success: true,
    valid: valid.length,
    inserted: inserted.length,
    skippedDuplicates: valid.length - inserted.length,
    questions: inserted
  });
}));

// PLAYERS: generate questions for a game challenge (NOT saved to the bank).
// Requires a registered account in the database.
// POST /api/game/ai-questions  { username, topic, language, count, difficulty }
app.post('/api/game/ai-questions', wrap(async (req, res) => {
  const { username, topic, language, count, difficulty, avoid } = req.body;

  // account must exist in the database
  const user = await User.findOne({ username });
  if (!user) {
    return res.json({ success: false, message: 'You must be logged in with a registered account to use AI question generation.' });
  }

  let questions;
  try {
    questions = await generateAIQuestions({ topic, language, count, difficulty, avoid });
  } catch (e) {
    return res.json({ success: false, message: e.message });
  }

  res.json({
    success: true,
    questions: questions.map(q => ({
      question: q.question,
      options: q.options,
      answer: q.answer,
      topic: (topic || '').trim(),
      language: (language || 'English').trim()
    }))
  });
}));

// ADMIN: fix/update EXISTING bank questions with AI (batch of up to 15 ids).
// Translates question + options + answer into the target language, guarantees
// 4 valid options with an exactly-matching answer, and updates MongoDB in place.
// POST /api/admin/ai-fix  { ids: [1,2,...], targetLanguage }
app.post('/api/admin/ai-fix', wrap(async (req, res) => {
  const API_KEY = process.env.GEMINI_API_KEY;
  if (!API_KEY) {
    return res.json({ success: false, message: 'GEMINI_API_KEY is missing in .env' });
  }

  const { ids, targetLanguage } = req.body;
  if (!Array.isArray(ids) || !ids.length) {
    return res.json({ success: false, message: 'No question ids provided' });
  }
  const lang = (targetLanguage || 'English').trim();

  const questions = await Question.find({ id: { $in: ids.slice(0, 15) } }).sort({ id: 1 });
  if (!questions.length) return res.json({ success: false, message: 'Questions not found' });

  const payload = questions.map(q => ({ id: q.id, question: q.question, options: q.options, answer: q.answer }));

  const prompt = `You are cleaning up a quiz question bank. Below is a JSON array of multiple-choice questions.
For EACH question, return a corrected version with the SAME "id":
- Translate the question, ALL options and the answer into ${lang}. If something is already in ${lang}, keep it but still fix any issues.
- Ensure there are EXACTLY 4 plausible, distinct options.
- Ensure "answer" EXACTLY matches one of the 4 options (character for character).
- Fix factual errors, typos and broken formatting, but keep each question about the SAME fact.
Respond with ONLY a raw JSON array in the same order. No markdown fences, no explanation.

Format:
[{"id":1,"question":"...","options":["...","...","...","..."],"answer":"..."}]

Input questions:
${JSON.stringify(payload)}`;

  const model = process.env.AI_MODEL || 'gemini-3.1-flash-lite';
  const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8192, temperature: 0.2 }
    })
  });

  const data = await resp.json();
  if (data.error) {
    return res.json({ success: false, message: 'AI API error: ' + (data.error.message || data.error.status) });
  }

  const text = (((data.candidates || [])[0] || {}).content?.parts || []).map(p => p.text || '').join('\n');
  let list;
  try {
    list = JSON.parse(text.replace(/```json|```/g, '').trim());
    if (!Array.isArray(list)) throw new Error('not an array');
  } catch (e) {
    return res.json({ success: false, message: 'Could not parse AI response. Try this batch again.' });
  }

  let fixed = 0;
  for (const item of list) {
    if (!item || typeof item.id === 'undefined') continue;
    if (typeof item.question !== 'string' || !item.question.trim()) continue;
    if (!Array.isArray(item.options) || item.options.length < 2) continue;
    if (typeof item.answer !== 'string' || !item.options.includes(item.answer)) continue;

    const q = await Question.findOne({ id: item.id });
    if (!q) continue;
    q.question = item.question.trim();
    q.options = item.options.map(o => String(o).trim());
    q.answer = item.answer.trim();
    q.language = lang;
    await q.save();
    fixed++;
  }

  res.json({ success: true, requested: questions.length, fixed });
}));

// ======================================================
//     WEEKLY TEST 2.0 — one AI exam per user per week
//     50 questions on the user's chosen topic,
//     15s/question total budget, results -> leaderboard
// ======================================================
const WEEKLY_QUESTIONS = 50;
const WEEKLY_SECONDS_PER_Q = 15;                       // 50 x 15s = 12:30 total
const WEEKLY_TOTAL_SECONDS = WEEKLY_QUESTIONS * WEEKLY_SECONDS_PER_Q;
const WEEKLY_GRACE = 30;

// ISO week key, e.g. "2026-W29"
function isoWeekKey(d = new Date()) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
  return date.getUTCFullYear() + '-W' + String(week).padStart(2, '0');
}

function sanitizeWeekly(attempt, secondsLeft) {
  return {
    id: attempt.id,
    topic: attempt.topic,
    language: attempt.language,
    total: attempt.questions.length,
    totalSeconds: WEEKLY_TOTAL_SECONDS,
    secondsLeft: Math.max(0, Math.floor(secondsLeft)),
    questions: attempt.questions.map(q => ({ id: q.id, question: q.question, options: q.options }))
  };
}

// auto-finish weekly attempts whose time ran out without a submit (score 0)
async function finalizeExpiredWeekly() {
  const now = new Date().toISOString();
  await WeeklyAttempt.updateMany(
    { finished: false, deadline: { $lt: now } },
    { $set: { finished: true, finishedAt: now, score: 0, correct: 0 } }
  );
}

// STATUS: has this user taken this week's exam?
app.get('/api/weekly/status', wrap(async (req, res) => {
  await finalizeExpiredWeekly();
  const username = (req.query.username || '').trim();
  const weekKey = isoWeekKey();
  if (!username) return res.json({ success: true, weekKey, taken: false, inProgress: false });

  const attempt = await WeeklyAttempt.findOne({ username, weekKey });
  if (!attempt) return res.json({ success: true, weekKey, taken: false, inProgress: false });
  if (attempt.finished) {
    return res.json({
      success: true, weekKey, taken: true, inProgress: false,
      result: { topic: attempt.topic, correct: attempt.correct, total: attempt.total, score: attempt.score, date: attempt.finishedAt }
    });
  }
  const secondsLeft = (new Date(attempt.deadline) - Date.now()) / 1000;
  return res.json({ success: true, weekKey, taken: false, inProgress: true, secondsLeft: Math.max(0, Math.floor(secondsLeft)) });
}));

// START (or resume): generates 50 AI questions on the user's chosen topic
app.post('/api/weekly/start', wrap(async (req, res) => {
  await finalizeExpiredWeekly();
  const { username, topic, language, difficulty } = req.body;
  const user = await User.findOne({ username });
  if (!user) return res.json({ success: false, message: 'You must be logged in with a registered account.' });

  const weekKey = isoWeekKey();
  const existing = await WeeklyAttempt.findOne({ username, weekKey });
  if (existing) {
    if (existing.finished) {
      return res.json({ success: false, alreadyTaken: true, message: 'You have already taken this week\'s exam. Come back next week!' });
    }
    // resume an in-progress attempt
    const secondsLeft = (new Date(existing.deadline) - Date.now()) / 1000;
    return res.json({ success: true, resumed: true, exam: sanitizeWeekly(existing, secondsLeft) });
  }

  // generate 50 AI questions in two batches (second batch avoids the first's questions)
  let questions = [];
  try {
    const b1 = await generateAIQuestions({ topic, language, count: 25, difficulty });
    questions = questions.concat(b1);
    const b2 = await generateAIQuestions({ topic, language, count: 25, difficulty, avoid: b1.map(q => q.question) });
    b2.forEach(q => {
      const dup = questions.some(x => x.question.trim().toLowerCase() === q.question.trim().toLowerCase());
      if (!dup) questions.push(q);
    });
  } catch (e) {
    return res.json({ success: false, message: e.message });
  }

  // top up from the bank if the AI came up a few short
  if (questions.length < WEEKLY_QUESTIONS) {
    const fill = await Question.aggregate([{ $sample: { size: WEEKLY_QUESTIONS - questions.length } }]);
    fill.forEach(q => questions.push({ question: q.question, options: [...q.options], answer: q.answer }));
  }
  questions = questions.slice(0, WEEKLY_QUESTIONS).map((q, i) => ({
    id: 'wk' + i + '_' + Math.random().toString(36).slice(2, 7),
    question: q.question,
    options: shuffle(q.options),
    answer: q.answer,
    topic: (topic || '').trim(),
    language: (language || 'English').trim(),
    source: 'ai'
  }));
  if (!questions.length) return res.json({ success: false, message: 'Could not build a question set — try a different topic.' });

  const now = Date.now();
  const attempt = await WeeklyAttempt.create({
    id: 'wa' + now + Math.random().toString(36).slice(2, 5),
    username, weekKey,
    topic: (topic || 'General Knowledge').trim(),
    language: (language || 'English').trim(),
    difficulty: (difficulty || 'medium').trim(),
    questions,
    total: questions.length,
    startedAt: new Date(now).toISOString(),
    deadline: new Date(now + (WEEKLY_TOTAL_SECONDS + WEEKLY_GRACE) * 1000).toISOString()
  });

  res.json({ success: true, resumed: false, exam: sanitizeWeekly(attempt, WEEKLY_TOTAL_SECONDS) });
}));

// SUBMIT: scored server-side, stars awarded, saved for the leaderboard
app.post('/api/weekly/submit', wrap(async (req, res) => {
  const { username, answers } = req.body;
  const weekKey = isoWeekKey();
  const attempt = await WeeklyAttempt.findOne({ username, weekKey, finished: false });
  if (!attempt) return res.json({ success: false, message: 'No exam in progress — it may have expired or was already submitted.' });

  if (new Date() > new Date(new Date(attempt.deadline).getTime() + 15000)) {
    attempt.finished = true;
    attempt.finishedAt = new Date().toISOString();
    attempt.score = 0; attempt.correct = 0;
    await attempt.save();
    return res.json({ success: false, message: 'Time was already up — this attempt scored 0. See you next week!' });
  }

  let correct = 0;
  attempt.questions.forEach(q => {
    const a = (answers || []).find(x => x.id === q.id);
    if (a && a.answer === q.answer) correct++;
  });
  const total = attempt.questions.length || 1;
  const score = correct * 10;
  const award = correct === total ? 3 : Math.round((correct / total) * 3);

  attempt.finished = true;
  attempt.finishedAt = new Date().toISOString();
  attempt.correct = correct;
  attempt.score = score;
  await attempt.save();

  const user = await User.findOneAndUpdate({ username }, { $inc: { stars: award } }, { new: true });

  // this week's rank
  const better = await WeeklyAttempt.countDocuments({ weekKey, finished: true, score: { $gt: score } });

  res.json({
    success: true, correct, total, score, award,
    stars: user ? user.stars : 0,
    rank: better + 1
  });
}));

// WEEKLY LEADERBOARD: this week's rankings + all-time best scores
app.get('/api/weekly/leaderboard', wrap(async (req, res) => {
  await finalizeExpiredWeekly();
  const weekKey = isoWeekKey();
  const weekRows = await WeeklyAttempt.find({ weekKey, finished: true })
    .sort({ score: -1, finishedAt: 1 }).limit(20);

  const all = await WeeklyAttempt.find({ finished: true, score: { $gt: 0 } });
  const bestByUser = {};
  all.forEach(a => {
    if (!bestByUser[a.username] || a.score > bestByUser[a.username].score) bestByUser[a.username] = a;
  });
  const allTime = Object.values(bestByUser)
    .sort((a, b) => b.score - a.score).slice(0, 10);

  const row = a => ({ username: a.username, topic: a.topic, correct: a.correct, total: a.total, score: a.score, weekKey: a.weekKey, date: a.finishedAt });
  res.json({ success: true, weekKey, thisWeek: weekRows.map(row), allTime: allTime.map(row) });
}));

// ======================================================
//        GLOBAL LEADERBOARD (games + weekly exams)
//        searchable worldwide by name / city / country
// ======================================================

// Game champions with player locations (from profiles)
// GET /api/global/games?q=dhaka
app.get('/api/global/games', wrap(async (req, res) => {
  const q = (req.query.q || '').trim().toLowerCase();

  const entries = await Leaderboard.find().sort({ date: -1 }).limit(300);

  // join with user profiles for locations
  const names = new Set();
  entries.forEach(e => (e.players || []).forEach(p => names.add(p.username)));
  const users = await User.find({ username: { $in: [...names] } });
  const profile = {};
  users.forEach(u => { profile[u.username] = { location: u.location || '', stars: u.stars || 0, role: u.role || 'user' }; });

  let rows = entries.map(e => ({
    id: e.id,
    date: e.date,
    draw: e.draw,
    champion: e.champion,
    runnerUp: e.runnerUp,
    championLocation: e.champion ? (profile[e.champion] ? profile[e.champion].location : '') : '',
    players: (e.players || []).map(p => ({
      username: p.username, points: p.points, correct: p.correct, total: p.total,
      location: profile[p.username] ? profile[p.username].location : ''
    })),
    settings: e.settings
  }));

  if (q) {
    rows = rows.filter(r =>
      (r.champion || '').toLowerCase().includes(q) ||
      (r.championLocation || '').toLowerCase().includes(q) ||
      r.players.some(p =>
        p.username.toLowerCase().includes(q) ||
        (p.location || '').toLowerCase().includes(q)
      )
    );
  }

  res.json({ success: true, games: rows.slice(0, 100) });
}));

// Global weekly exam results — every week, searchable, filterable by week
// GET /api/global/weekly?week=2026-W29&q=dhaka
app.get('/api/global/weekly', wrap(async (req, res) => {
  await finalizeExpiredWeekly();
  const week = (req.query.week || '').trim();
  const q = (req.query.q || '').trim().toLowerCase();

  const filter = { finished: true };
  if (week) filter.weekKey = week;

  const attempts = await WeeklyAttempt.find(filter).sort({ weekKey: -1, score: -1, finishedAt: 1 }).limit(500);

  const names = [...new Set(attempts.map(a => a.username))];
  const users = await User.find({ username: { $in: names } });
  const profile = {};
  users.forEach(u => { profile[u.username] = { location: u.location || '', stars: u.stars || 0 }; });

  let rows = attempts.map(a => {
    const total = a.total || a.questions.length || 1;
    return {
      username: a.username,
      weekKey: a.weekKey,
      topic: a.topic || '',
      score: a.score,
      correct: a.correct,
      total,
      starsEarned: a.correct === total ? 3 : Math.round((a.correct / total) * 3),
      profileStars: profile[a.username] ? profile[a.username].stars : 0,
      location: profile[a.username] ? profile[a.username].location : '',
      date: a.finishedAt
    };
  });

  if (q) {
    rows = rows.filter(r =>
      r.username.toLowerCase().includes(q) ||
      (r.location || '').toLowerCase().includes(q) ||
      (r.topic || '').toLowerCase().includes(q)
    );
  }

  const weeks = (await WeeklyAttempt.distinct('weekKey')).sort().reverse();
  res.json({ success: true, weeks, rows: rows.slice(0, 100) });
}));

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

// ======================================================
//        CONNECT TO MONGODB, THEN START SERVER
// ======================================================
mongoose.connect(MONGODB_URI, { dbName: process.env.DB_NAME || 'gkwithskt' })
  .then(() => {
    console.log('✅ Connected to MongoDB');
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`✅ Server running on http://localhost:${PORT}`);
    }).on('error', (err) => {
      console.error('❌ Server failed to start:', err);
      if (err.code === 'EADDRINUSE') {
        console.error(`Port ${PORT} is already in use. Please use a different port.`);
      }
      process.exit(1);
    });
  })
  .catch(err => {
    console.error('❌ MongoDB connection failed:', err.message);
    console.error('   Check your MONGODB_URI in the .env file and Atlas Network Access settings.');
    process.exit(1);
  });