// migrate.js — one-time import of data.json into MongoDB
// Usage:  node migrate.js
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error('❌ MONGODB_URI missing in .env');
  process.exit(1);
}

const DATA_FILE = path.join(__dirname, 'data.json');

async function run() {
  console.log('⏳ Connecting to MongoDB...');
  await mongoose.connect(MONGODB_URI, { dbName: process.env.DB_NAME || 'gkwithskt' });
  console.log('✅ Connected');

  const db = mongoose.connection.db;
  const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));

  // Collections (names match the Mongoose models in server.js)
  const col = {
    questions: db.collection('questions'),
    weeklyexams: db.collection('weeklyexams'),
    users: db.collection('users'),
    games: db.collection('games'),
    leaderboards: db.collection('leaderboards'),
    visitors: db.collection('visitors')
  };

  // --- Questions ---
  if (Array.isArray(raw.recentQuestions) && raw.recentQuestions.length) {
    await col.questions.deleteMany({});
    await col.questions.insertMany(raw.recentQuestions.map(q => ({
      id: q.id,
      question: q.question,
      options: q.options || [],
      answer: q.answer,
      topic: q.topic || '',
      language: q.language || ''
    })));
    console.log(`✅ Imported ${raw.recentQuestions.length} questions`);
  }

  // --- Weekly exams ---
  if (Array.isArray(raw.weeklyExam) && raw.weeklyExam.length) {
    await col.weeklyexams.deleteMany({});
    await col.weeklyexams.insertMany(raw.weeklyExam);
    console.log(`✅ Imported ${raw.weeklyExam.length} weekly exam(s)`);
  }

  // --- Users (skip ones that already exist, so re-running is safe) ---
  if (Array.isArray(raw.users)) {
    let added = 0;
    for (const u of raw.users) {
      const exists = await col.users.findOne({ username: u.username });
      if (!exists) {
        await col.users.insertOne({
          username: u.username,
          email: u.email || '',
          password: u.password,
          stars: u.stars || 0,
          createdAt: new Date(),
          updatedAt: new Date()
        });
        added++;
      }
    }
    console.log(`✅ Imported ${added} user(s) (${raw.users.length - added} already existed)`);
  }

  // --- Games ---
  if (Array.isArray(raw.games) && raw.games.length) {
    for (const g of raw.games) {
      const exists = await col.games.findOne({ id: g.id });
      if (!exists) await col.games.insertOne(g);
    }
    console.log(`✅ Imported ${raw.games.length} game(s)`);
  }

  // --- Leaderboard ---
  if (Array.isArray(raw.leaderboard) && raw.leaderboard.length) {
    for (const e of raw.leaderboard) {
      const exists = await col.leaderboards.findOne({ id: e.id });
      if (!exists) await col.leaderboards.insertOne(e);
    }
    console.log(`✅ Imported ${raw.leaderboard.length} leaderboard entrie(s)`);
  }

  // --- Visitors ---
  if (raw.visitors) {
    await col.visitors.updateOne(
      { key: 'main' },
      { $set: { total: raw.visitors.total || 0, today: raw.visitors.today || 0, lastDate: raw.visitors.lastDate || '' } },
      { upsert: true }
    );
    console.log('✅ Imported visitor stats');
  }

  console.log('\n🎉 Migration complete! You can now run:  npm start');
  await mongoose.disconnect();
  process.exit(0);
}

run().catch(err => {
  console.error('❌ Migration failed:', err.message);
  process.exit(1);
});
