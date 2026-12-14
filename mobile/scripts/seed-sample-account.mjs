#!/usr/bin/env node
/**
 * Fills a TEST account of the LOCAL backend with content that stresses the mobile UI: very long
 * words, meanings, notes, topic names, schedule titles and feedback, plus short and empty cases.
 *
 *   SEED_TOKEN=<session token of the test account> node mobile/scripts/seed-sample-account.mjs
 *   SEED_API=http://127.0.0.1:8000/api/v1 (default)
 *
 * Words and topics use fixed ids, so they overwrite themselves; schedule sessions and feedback are
 * added again on every run. Refuses any API
 * that is not a local address. Never commit tokens; the token comes only from the environment.
 */
const API = (process.env.SEED_API || "http://127.0.0.1:8000/api/v1").replace(/\/$/, "");
const TOKEN = process.env.SEED_TOKEN;
if (!TOKEN) throw new Error("Set SEED_TOKEN to the session token of the test account.");
if (!/^https?:\/\/(127\.0\.0\.1|localhost|192\.168\.|10\.)/.test(API))
  throw new Error(`Refusing a non-local API: ${API}`);

const call = async (path, method = "GET", body) => {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : {};
};

const LONG_VI =
  "Một nghĩa tiếng Việt rất dài để thử xem thẻ, danh sách và màn chi tiết có xuống dòng đúng, không bị cắt chữ và không làm phần tử chứa bị kéo giãn bất thường khi người học ghi chú nhiều ý cùng lúc";
const LONG_EN =
  "A deliberately long English definition that keeps going across several lines so that every card, row, sheet and flashcard that shows it has to wrap the text instead of clipping it or pushing neighbouring controls off the screen";
const LONG_NOTE =
  "Ghi chú cá nhân dài: nhớ phân biệt với từ gần nghĩa, hay gặp ở Part 5 và Part 6, thường đi với giới từ 'for' hoặc 'to'. Xem lại ví dụ trong đề ETS 2024 Test 3 và làm thêm ít nhất mười câu tương tự trước cuối tuần này.";

const base = [
  // [word, pos, short vi, topic]
  ["schedule", "n", "lịch trình", "Công sở"],
  ["invoice", "n", "hóa đơn", "Công sở"],
  ["reimburse", "v", "hoàn tiền", "Công sở"],
  ["postpone", "v", "hoãn lại", "Công sở"],
  ["agenda", "n", "chương trình họp", "Công sở"],
  ["colleague", "n", "đồng nghiệp", "Công sở"],
  ["deadline", "n", "hạn chót", "Công sở"],
  ["negotiate", "v", "thương lượng", "Kinh doanh"],
  ["revenue", "n", "doanh thu", "Kinh doanh"],
  ["subsidiary", "n", "công ty con", "Kinh doanh"],
  ["acquisition", "n", "thương vụ mua lại", "Kinh doanh"],
  ["merchandise", "n", "hàng hóa", "Kinh doanh"],
  ["itinerary", "n", "lịch trình chuyến đi", "Du lịch"],
  ["boarding", "n", "lên máy bay", "Du lịch"],
  ["accommodation", "n", "chỗ ở", "Du lịch"],
  ["refund", "n", "hoàn tiền", "Du lịch"],
  ["a", "art", "một", "Từ ngắn"],
  ["go", "v", "đi", "Từ ngắn"],
  ["up", "adv", "lên", "Từ ngắn"],
];
const longWords = [
  "internationalization",
  "uncharacteristically",
  "counterproductiveness",
  "telecommunications infrastructure",
  "responsibilities and obligations",
  "pharmaceutical manufacturer",
  "comprehensive reimbursement policy",
];

const words = [];
base.forEach(([word, pos, vi, topic], i) =>
  words.push({
    id: `seed-w-${i}`,
    word,
    phonetic: `/${word}/`,
    partOfSpeech: pos,
    meaningVi: vi,
    definitionEn: i % 3 === 0 ? LONG_EN : "",
    exampleEn: i % 2 ? "Please send me the " + word + " before Friday." : "",
    exampleVi: i % 2 ? "Vui lòng gửi cho tôi trước thứ Sáu." : "",
    synonyms: [],
    personalNote: i % 4 === 0 ? LONG_NOTE : "",
    aiSource: "local",
    topicId: `seed-t-${["Công sở", "Kinh doanh", "Du lịch", "Từ ngắn"].indexOf(topic)}`,
    topicName: topic,
    difficulty: ["easy", "medium", "hard"][i % 3],
    remembered: i % 5 === 0,
    bookmarked: true,
  }),
);
longWords.forEach((word, i) =>
  words.push({
    id: `seed-lw-${i}`,
    word,
    phonetic: "/" + word.split(" ")[0] + "/",
    partOfSpeech: "n",
    meaningVi: LONG_VI,
    definitionEn: LONG_EN,
    exampleEn:
      "The regional director explained that the " + word + " would be reviewed at the quarterly meeting, and every department head was asked to submit comments in writing before the end of the following week.",
    exampleVi:
      "Giám đốc khu vực giải thích rằng nội dung này sẽ được xem xét tại cuộc họp quý, và mọi trưởng phòng được yêu cầu gửi ý kiến bằng văn bản trước cuối tuần sau.",
    synonyms: ["extended", "lengthy", "protracted"],
    personalNote: LONG_NOTE,
    aiSource: "gemini",
    topicId: "seed-t-4",
    topicName: "Chủ đề có tên dài để thử xem tiêu đề và thẻ có bị cắt hoặc tràn không",
    difficulty: "hard",
    remembered: false,
    bookmarked: true,
  }),
);

const topics = [
  ["seed-t-0", "Công sở", "Từ vựng hay gặp ở văn phòng", 0],
  ["seed-t-1", "Kinh doanh", "", 1],
  ["seed-t-2", "Du lịch", "Đặt vé, khách sạn, hành lý", 2],
  ["seed-t-3", "Từ ngắn", "Từ rất ngắn", 3],
  [
    "seed-t-4",
    "Chủ đề có tên dài để thử xem tiêu đề và thẻ có bị cắt hoặc tràn không",
    "Mô tả cũng rất dài: gom các từ dài, nghĩa dài và ghi chú dài để kiểm tra mọi danh sách, thẻ, nút chọn và màn chỉnh sửa khi nội dung vượt quá chiều rộng màn hình điện thoại nhỏ.",
    4,
  ],
  ["seed-t-5", "Chủ đề trống", "Chưa có từ nào", 5],
];

const sessions = [
  ["Ôn lại toàn bộ từ vựng chuyên ngành kinh doanh và tài chính trước buổi kiểm tra giữa kỳ của lớp luyện thi buổi tối", "vocabulary", 45],
  ["Nghe", "listening", 15],
  ["Luyện Part 5 theo Level với ghi chú rất dài: xem lại các lỗi sai về giới từ, thì hoàn thành và mệnh đề quan hệ trong ba lượt gần nhất", "practice_level", 60],
  ["Thi thử đủ 200 câu", "mock_test", 120],
  ["Nói", "speaking", 20],
];

async function main() {
  // Vocabulary in batches of 20 (server limit), then topics that point at those words.
  for (let i = 0; i < words.length; i += 20)
    await call("/vocabulary/batch", "PUT", { items: words.slice(i, i + 20) });
  console.log(`vocabulary: ${words.length} words`);
  for (const [id, name, description, n] of topics) {
    const ids = words.filter((w) => w.topicId === id).map((w) => w.id);
    await call(`/vocabulary/topics/${id}`, "PUT", {
      id,
      name,
      icon: "FolderOpen",
      description,
      wordIds: ids,
    });
    void n;
  }
  console.log(`topics: ${topics.length}`);

  const start = new Date();
  for (const [i, [title, activity, minutes]] of sessions.entries()) {
    const d = new Date(start.getTime() + i * 86400000);
    await call("/schedule/sessions", "POST", {
      date: d.toISOString().slice(0, 10),
      startTime: ["06:30", "12:15", "19:00", "20:30", "21:45"][i],
      minutes,
      activity,
      part: activity === "practice_level" ? 5 : null,
      level: activity === "practice_level" ? 3 : null,
      title,
      note: i % 2 ? "" : LONG_NOTE,
    });
  }
  console.log(`schedule: ${sessions.length} sessions`);

  await call("/feedback", "POST", {
    type: "suggestion",
    title:
      "Góp ý có tiêu đề rất dài để thử xem danh sách góp ý của bạn có xuống dòng gọn gàng và giữ được bố cục",
    description: LONG_NOTE + " " + LONG_NOTE + " " + LONG_NOTE,
    images: [],
  });
  await call("/feedback", "POST", {
    type: "feature_request",
    title: "Ngắn",
    description: "Ok",
    images: [],
  });
  console.log("feedback: 2 items");
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
