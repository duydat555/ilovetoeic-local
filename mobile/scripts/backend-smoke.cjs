/* Local student API integration checks. Credentials live only in an external 0600 fixture.
   Executes the production mobile service adapters with Node's real HTTP transport.
   It is not a substitute for device UI/audio/WebSocket testing. */
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  ts = require("typescript");
const fixturePath = process.env.MOBILE_QA_FIXTURE;
if (!fixturePath)
  throw new Error(
    "Set MOBILE_QA_FIXTURE to the protected, disposable student fixture",
  );
const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
if (new URL(fixture.base).hostname !== "127.0.0.1")
  throw new Error("Loopback API only");
if (
  fixture.users.length !== 2 ||
  fixture.users.some((u) => !/^mobile-qa-.*@example\.invalid$/.test(u.email))
)
  throw new Error("Disposable student fixture required");
let token = fixture.users[0].token;
const root = path.resolve(__dirname, ".."),
  cache = new Map(),
  results = [];
const transport = (url, init = {}) =>
  fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(25000) });
let api;
const core = {
  API_URL: fixture.base,
  getApiToken: () => token,
  api: (...args) => api(...args),
  setApiToken: (t) => {
    token = t;
  },
};
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} };
  cache.set(file, module);
  const requireLocal = (id) => {
    if (id === "expo/fetch") return { fetch: transport };
    if (id === "@react-native-async-storage/async-storage")
      return {
        default: { getItem: async () => null, setItem: async () => {} },
      };
    if (!id.startsWith(".")) return require(id);
    let target = path.resolve(path.dirname(file), id);
    if (target.endsWith("/core/api")) return core;
    for (const suffix of ["", ".ts", ".tsx", ".js"])
      if (
        fs.existsSync(target + suffix) &&
        fs.statSync(target + suffix).isFile()
      )
        return load(target + suffix);
    throw new Error("Cannot load " + id);
  };
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  new Function("require", "module", "exports", js)(
    requireLocal,
    module,
    module.exports,
  );
  return module.exports;
}
const { createApiClient } = load(
  path.resolve(root, "../packages/shared/src/http.ts"),
);
api = createApiClient(fixture.base, () => token, transport);
const vocab = load(path.join(root, "src/services/vocabulary.ts")),
  topics = load(path.join(root, "src/services/vocabulary-topics.ts")),
  library = load(
    path.join(root, "src/services/systemVocabulary.ts"),
  ).systemVocabularyService;
const grammar = load(path.join(root, "src/services/grammar.ts")).grammarService,
  learning = load(path.join(root, "src/services/learning.ts")).learningApi;
const progress = load(path.join(root, "src/services/progress.ts")),
  schedule = load(path.join(root, "src/services/schedule.ts")).scheduleService,
  listening = load(
    path.join(root, "src/services/listening-native.ts"),
  ).listeningNative;
const assistant = load(
    path.join(root, "src/services/assistant.ts"),
  ).assistantService,
  feedback = load(path.join(root, "src/services/feedback.ts")).feedbackService;
const practice = load(path.join(root, "src/features/practice.ts"));
const json = (method, body) => ({ method, body: JSON.stringify(body) });
async function check(name, fn) {
  const t = Date.now();
  try {
    const evidence = await fn();
    results.push({
      name,
      status: "pass",
      ms: Date.now() - t,
      ...(evidence ? { evidence } : {}),
    });
  } catch (e) {
    results.push({
      name,
      status: "fail",
      ms: Date.now() - t,
      httpStatus: e.status ?? null,
      error: String(e.message).slice(0, 300),
    });
  }
  console.log(name + ": " + results.at(-1).status);
}
let word, topic, question, test, lesson, grammarQuestion, sessionId;
(async () => {
  await check("session / feature flags", async () => {
    const me = await api("/auth/me");
    assert.equal(me.user.id, fixture.users[0].id);
    const f = await api("/features/effective");
    assert.equal(f.data.flags.profile, true);
    return {
      arenaEnabled: f.data.flags.arena,
      aiEnabled: f.data.flags.ai_voice,
    };
  });
  await check("tests / full source", async () => {
    const all = await learning.tests();
    assert(all.length > 0);
    test = all[0];
    const q = await practice.testQuestions(test.id);
    assert(q.length > 0);
    assert(q.every((v) => v.id && v.part >= 1 && v.part <= 7));
    return { tests: all.length, questions: q.length };
  });
  await check("level summary / questions", async () => {
    const s = await learning.summary();
    const entry = s.find((s) => s.part === 5 && s.level === 1);
    assert(entry);
    const q = await learning.questions(5, 1);
    question = q[0];
    assert(question.id);
    return { summaryCount: entry.question_count, actualCount: q.length };
  });
  await check(
    "vocabulary write / read / recall / topic membership",
    async () => {
      word = {
        id: crypto.randomUUID(),
        word: "mobileqa",
        meaningVi: "từ kiểm thử",
        phonetic: "",
        partOfSpeech: "noun",
        topicId: "ai",
        topicName: "QA",
        exampleEn: "This is a test.",
        exampleVi: "Đây là kiểm thử.",
        remembered: false,
        bookmarked: true,
        aiSource: "local",
        difficulty: "medium",
      };
      await api("/vocabulary/" + word.id, json("PUT", word));
      assert((await vocab.getWords()).some((w) => w.id === word.id));
      await vocab.markWord(word, true);
      assert.equal(
        (await vocab.getWords()).find((w) => w.id === word.id).remembered,
        true,
      );
      topic = {
        id: "custom-" + crypto.randomUUID(),
        name: "Mobile QA topic",
        description: "Disposable",
        icon: "briefcase",
        wordIds: [word.id],
      };
      await topics.saveTopic(topic);
      const saved = (await topics.getTopics()).find((t) => t.id === topic.id);
      assert.equal(topics.topicWords(saved, await vocab.getWords()).length, 1);
      topic.name += " edited";
      await topics.saveTopic(topic);
      assert.equal(
        (await topics.getTopics()).find((t) => t.id === topic.id).name,
        topic.name,
      );
    },
  );
  await check("student data isolation", async () => {
    token = fixture.users[1].token;
    try {
      assert(!(await vocab.getWords()).some((w) => w.id === word.id));
      assert(!(await topics.getTopics()).some((t) => t.id === topic.id));
      await api("/vocabulary/" + word.id, { method: "DELETE" });
      await assert.rejects(
        api(
          "/vocabulary/" + word.id,
          json("PUT", { ...word, meaningVi: "foreign overwrite" }),
        ),
        (e) => e.status === 404,
      );
      await assert.rejects(
        api(
          "/vocabulary/batch",
          json("PUT", {
            items: [{ ...word, meaningVi: "foreign batch overwrite" }],
          }),
        ),
        (e) => e.status === 404,
      );
    } finally {
      token = fixture.users[0].token;
    }
    assert.equal(
      (await vocab.getWords()).find((w) => w.id === word.id).meaningVi,
      word.meaningVi,
    );
  });
  await check("topic deletion preserves notebook words", async () => {
    await topics.deleteTopic(topic.id);
    assert(!(await topics.getTopics()).some((t) => t.id === topic.id));
    assert((await vocab.getWords()).some((w) => w.id === word.id));
  });
  await check(
    "system vocabulary sets / topics / words / bookmark",
    async () => {
      const sets = await library.getSets();
      assert(sets.length);
      const set = await library.getSetDetail(sets[0].id);
      assert(set.topics?.length);
      const detail = await library.getTopicWords(set.topics[0].id);
      assert(detail.words.length);
      const w = detail.words[0];
      const before = await vocab.getWords();
      await library.bookmarkWord(w.id);
      assert(
        (await vocab.getWords()).some(
          (v) => v.word.toLowerCase() === w.word.toLowerCase(),
        ),
      );
      return { sets: sets.length, words: detail.words.length };
    },
  );
  await check("grammar catalog / question payload", async () => {
    const catalog = await grammar.getCatalog(true);
    assert(catalog.topics.length);
    const page = await grammar.getQuestions({ mode: "topic", limit: 1 });
    grammarQuestion = page.data[0];
    assert(grammarQuestion.membership_id);
    assert(grammarQuestion.question_id);
    return { questions: page.pagination.total };
  });
  await check("grammar answer save uses membership ID", async () => {
    const q = grammarQuestion;
    const body = {
      attemptId: crypto.randomUUID(),
      sourceType: "grammar",
      answeredAt: new Date().toISOString(),
      answers: [
        { questionId: q.membership_id, selectedAnswer: q.correct_answer },
      ],
    };
    const r = await api("/user-question-activity/batch", json("POST", body));
    assert.equal(r.saved, 1);
    await api("/user-question-activity/batch", json("POST", body));
  });
  await check("level answers / retry / history synchronization", async () => {
    const a = {
      id: crypto.randomUUID(),
      userId: fixture.users[0].id,
      mode: "practice",
      part: 5,
      level: 1,
      totalQuestions: 1,
      answeredQuestions: 1,
      correctAnswers: 1,
      accuracyRate: 100,
      timeSpentSeconds: 3,
      answers: { [question.id]: question.correct_answer },
      questionIds: [question.id],
      metadata: { source: "level_practice" },
      completedAt: new Date().toISOString(),
    };
    await practice.completePractice(a);
    await practice.completePractice(a);
    const saved = (await api("/study-attempts")).data.filter(
      (v) => v.id === a.id,
    );
    assert.equal(saved.length, 1);
    assert.equal(saved[0].totalQuestions, 1);
  });
  await check("wrong questions / source scope", async () => {
    for (const source of ["level", "test"]) {
      const r = await api("/wrong-questions?source_type=" + source);
      assert(Array.isArray(r.data));
    }
  });
  await check("weekly / radar / prediction / XP", async () => {
    const w = await progress.studyTimeService.getWeekly();
    assert.equal(w.data.days.length, 7);
    assert(
      (await progress.gamificationService.getSkillsRadar()).data.radarData
        .length === 7,
    );
    assert.equal(
      (await progress.gamificationService.getPrediction()).data.predictedRange
        .length,
      2,
    );
    assert.equal(
      typeof (await progress.gamificationService.getLevelInfo()).data.currentXp,
      "number",
    );
  });
  await check("daily goal save / read back", async () => {
    await progress.studyTimeService.updateDailyGoal(35);
    assert.equal(
      (await progress.studyTimeService.getWeekly()).data.dailyGoalMinutes,
      35,
    );
  });
  await check("target goal save / read back", async () => {
    await progress.gamificationService.updateTargetGoal({
      targetScore: 800,
      examDate: "2027-01-20",
    });
    assert.equal((await api("/auth/me")).user.targetScore, 800);
  });
  await check("notification preferences save / read back", async () => {
    await api(
      "/notifications/preferences",
      json("PUT", { studyReminders: true, reminderTime: "19:45" }),
    );
    assert.equal(
      (await api("/notifications/preferences")).reminderTime,
      "19:45",
    );
    assert(Array.isArray((await api("/notifications?limit=10")).data));
  });
  await check("schedule create / edit / status / delete", async () => {
    const s = await schedule.createSession({
      date: "2026-11-20",
      startTime: "19:00",
      minutes: 25,
      activity: "custom",
      part: null,
      level: null,
      title: "Mobile QA disposable",
      note: "Local integration test",
    });
    sessionId = s.id;
    assert(sessionId);
    await schedule.updateSession(sessionId, { status: "done" });
    assert.equal(
      (await schedule.getWeek("2026-11-16")).sessions.find(
        (x) => x.id === sessionId,
      ).status,
      "done",
    );
    await schedule.deleteSession(sessionId);
    assert(
      !(await schedule.getWeek("2026-11-16")).sessions.some(
        (x) => x.id === sessionId,
      ),
    );
  });
  await check("listening library / lesson / notes / progress", async () => {
    const list = await listening.sets(1, "", "all");
    assert(list.sets.length);
    lesson = await listening.detail(list.sets[0].id);
    assert(lesson.sentences.length);
    const q = lesson.sentences[0];
    assert.equal(typeof q.text, "string");
    assert(Array.isArray(q.distractors));
    assert(q.checkOptions);
    const sid = lesson.set.id;
    await api(
      "/listening/progress",
      json("POST", {
        set_id: sid,
        mode: "dictation",
        sentence_id: q.id,
        sentence_index: 0,
        score: 10,
        completed: true,
        hint_count: 0,
      }),
    );
    await api(
      "/listening/sets/" + sid + "/notes",
      json("POST", {
        sentence_id: q.id,
        word: "mobileqa",
        note: "Disposable QA note",
      }),
    );
    assert(
      (await listening.notes(sid)).notes.some((n) => n.word === "mobileqa"),
    );
    const refreshed = await listening.detail(sid);
    return {
      sentences: lesson.sentences.length,
      progressKeys: Object.keys(refreshed.progress ?? {}),
    };
  });
  await check("feedback submit / own history", async () => {
    const f = await feedback.submitFeedback({
      type: "suggestion",
      title: "Mobile QA disposable feedback",
      description: "Local integration fixture; remove with test account.",
    });
    assert(f.id);
    assert((await feedback.getMyFeedback()).some((v) => v.id === f.id));
  });
  await check("placement 8 questions / result", async () => {
    let history = [];
    let p;
    for (let i = 0; i < 9; i++) {
      p = await api("/placement/next", json("POST", { part: 5, history }));
      if (p.done) break;
      assert(p.question.id);
      history.push({
        question_id: p.question.id,
        selected: Object.keys(p.question.options)[0],
      });
    }
    assert.equal(p.done, true);
    assert(p.recommended_level >= 1 && p.recommended_level <= 5);
  });
  await check("AI history / flashcards / status", async () => {
    assert(Array.isArray(await assistant.list()));
    assert(
      Array.isArray((await api("/ai/practice/attempts?kind=writing")).attempts),
    );
    assert(Array.isArray((await api("/ai/flashcards/due?limit=2")).cards));
    return { status: await api("/ai/status") };
  });
  await check("negative auth / malformed input", async () => {
    const t = token;
    token = "invalid-qa-token";
    try {
      await assert.rejects(api("/auth/me"), (e) => e.status === 401);
    } finally {
      token = t;
    }
    await assert.rejects(
      api(
        "/notifications/preferences",
        json("PUT", { studyReminders: true, reminderTime: "99:99" }),
      ),
      (e) => [400, 422].includes(e.status),
    );
  });
  const report = {
    at: new Date().toISOString(),
    transport:
      "production mobile adapters + shared HTTP + real loopback backend; native bridge not exercised",
    results,
    summary: {
      pass: results.filter((r) => r.status === "pass").length,
      fail: results.filter((r) => r.status === "fail").length,
    },
  };
  fs.writeFileSync(
    process.env.MOBILE_QA_REPORT || "/tmp/toeic-mobile/backend-smoke.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report.summary));
  process.exitCode = report.summary.fail ? 1 : 0;
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
