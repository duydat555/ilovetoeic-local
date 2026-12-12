import type { VoiceMode, VoicePersona } from '../../services/ai';

export const MODE_OPTIONS: Array<{ value: VoiceMode; label: string; hint: string }> = [
  { value: 'assistant', label: 'Trợ lý TOEIC', hint: 'Hỏi đáp tự do, trả lời bằng tiếng Việt hoặc tiếng Anh theo cách bạn nói.' },
  { value: 'speaking', label: 'Luyện nói tiếng Anh', hint: 'Trò chuyện hoàn toàn bằng tiếng Anh, có gợi ý khi bạn bí từ.' },
  { value: 'roleplay', label: 'Nhập vai tình huống', hint: 'Đóng vai trong một tình huống công sở quen thuộc của TOEIC.' },
  { value: 'examiner', label: 'Phỏng vấn thử', hint: 'Giám khảo hỏi từng câu như bài thi nói, nhận xét ở cuối.' },
];

export const PERSONA_OPTIONS: Array<{ value: VoicePersona; label: string }> = [
  { value: 'friendly', label: 'Thân thiện' },
  { value: 'strict', label: 'Nghiêm khắc' },
  { value: 'humorous', label: 'Hài hước' },
  { value: 'colleague', label: 'Đồng nghiệp' },
  { value: 'hot_tempered', label: 'Nóng tính' },
];

export const SCENARIOS: Array<{ label: string; prompt: string }> = [
  { label: 'Phỏng vấn xin việc', prompt: 'A job interview for an office position at an international company. You are the hiring manager.' },
  { label: 'Đặt phòng khách sạn', prompt: 'A phone call to book a hotel room for a business trip. You are the receptionist.' },
  { label: 'Họp nhóm', prompt: 'A weekly team meeting where you are the team leader asking for project updates.' },
  { label: 'Khiếu nại dịch vụ', prompt: 'A customer calls to complain about a delayed delivery. You are the customer service agent.' },
  { label: 'Gọi cho khách hàng', prompt: 'You call a client to confirm the details of an upcoming meeting. You are the client.' },
];

export const EN_VOICES: Array<{ value: string; label: string }> = [
  { value: '', label: 'Mặc định (giọng trợ lý)' },
  { value: 'Quang Anh', label: 'Nam, giọng trợ lý: Quang Anh' },
  { value: 'am_michael', label: 'Nam, giọng Mỹ' },
  { value: 'bm_george', label: 'Nam, giọng Anh' },
  { value: 'af_heart', label: 'Nữ, giọng Mỹ' },
  { value: 'bf_emma', label: 'Nữ, giọng Anh' },
];

// Preset voices of VieNeu-TTS that ship with the app (names must match the engine's preset list).
export const VI_VOICES: Array<{ value: string; label: string }> = [
  { value: '', label: 'Mặc định (giọng trợ lý)' },
  { value: 'Quang Anh', label: 'Nam, giọng trợ lý: Quang Anh' },
  { value: 'Hải Đăng', label: 'Nam, giọng Bắc: Hải Đăng' },
  { value: 'Quang Sơn', label: 'Nam, giọng Trung: Quang Sơn' },
  { value: 'Trúc Ly', label: 'Nữ, giọng Bắc: Trúc Ly' },
];

export const STATE_LABEL: Record<string, string> = {
  connecting: 'Đang kết nối…',
  listening: 'Mình đang nghe bạn',
  'user-speaking': 'Bạn cứ nói nhé',
  thinking: 'Đang suy nghĩ…',
  'ai-speaking': 'Đang trả lời',
  muted: 'Micro đang tắt',
  idle: '',
};
