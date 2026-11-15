import {
  ClipboardCheck,
  Flag,
  Headphones,
  Languages,
  LayoutDashboard,
  LibraryBig,
  MessageSquarePlus,
  Mic,
  Settings,
  Trophy,
  UserRound,
} from 'lucide-react';

export type FeatureKey =
  | 'arena'
  | 'dashboard'
  | 'mock_test'
  | 'vocabulary'
  | 'grammar'
  | 'listening'
  | 'ranking'
  | 'feedback'
  | 'ai_voice'
  | 'profile'
  | 'settings'
  | 'national_day_theme';

export type FeatureCategory = 'core' | 'learning' | 'tracking' | 'community';

export interface FeatureDefinition {
  key: FeatureKey;
  name: string;
  description: string;
  category: FeatureCategory;
  core: boolean;
  icon: typeof LayoutDashboard;
}

export const FEATURE_CATEGORIES: Array<{
  key: FeatureCategory;
  name: string;
  description: string;
}> = [
  {
    key: 'core',
    name: 'Tính năng cốt lõi',
    description: 'Luôn hiển thị để bảo đảm học sinh có thể sử dụng tài khoản bình thường.',
  },
  {
    key: 'learning',
    name: 'Học tập',
    description: 'Nội dung luyện tập và tài nguyên học TOEIC.',
  },
  {
    key: 'tracking',
    name: 'Đánh giá & Theo dõi',
    description: 'Kết quả, lỗi sai và bài tập được giao.',
  },
  {
    key: 'community',
    name: 'Cộng đồng',
    description: 'Tính năng thi đua và tương tác giữa học sinh.',
  },
];

export const FEATURE_DEFINITIONS: FeatureDefinition[] = [
  {
    key: 'ai_voice', name: 'Trò chuyện với AI', description: 'Luyện nói và hỏi đáp bằng giọng nói với trợ lý AI.',
    category: 'learning', core: false, icon: Mic,
  },
  {
    key: 'arena', name: 'Thách đấu', description: 'Thi đấu TOEIC cùng bạn bè và tích lũy XP.',
    category: 'community', core: false, icon: Trophy,
  },
  {
    key: 'dashboard',
    name: 'Tổng quan',
    description: 'Trang bắt đầu và tóm tắt hoạt động học tập.',
    category: 'core',
    core: true,
    icon: LayoutDashboard,
  },
  {
    key: 'profile',
    name: 'Hồ sơ cá nhân',
    description: 'Thông tin tài khoản và mục tiêu cá nhân.',
    category: 'core',
    core: true,
    icon: UserRound,
  },
  {
    key: 'settings',
    name: 'Cài đặt',
    description: 'Tuỳ chọn giao diện, thông báo và bảo mật.',
    category: 'core',
    core: true,
    icon: Settings,
  },
  {
    key: 'mock_test',
    name: 'Đề thi',
    description: 'Kho đề thi thử và các bài luyện Part.',
    category: 'learning',
    core: false,
    icon: ClipboardCheck,
  },
  {
    key: 'vocabulary',
    name: 'Từ vựng Flashcard',
    description: 'Ôn tập và lưu từ vựng bằng flashcard.',
    category: 'learning',
    core: false,
    icon: Languages,
  },
  {
    key: 'grammar',
    name: 'Ngữ pháp TOEIC',
    description: 'Bài học ngữ pháp trọng tâm cho kỳ thi TOEIC.',
    category: 'learning',
    core: false,
    icon: LibraryBig,
  },
  {
    key: 'listening',
    name: 'Luyện nghe TOEIC',
    description: 'Kho bài nghe chép chính tả và đa chế độ luyện phản xạ âm thanh.',
    category: 'learning',
    core: false,
    icon: Headphones,
  },
  {
    key: 'ranking',
    name: 'Bảng xếp hạng',
    description: 'Hiển thị xếp hạng thi đua giữa học sinh.',
    category: 'community',
    core: false,
    icon: Trophy,
  },
  {
    key: 'feedback',
    name: 'Góp ý & Phản hồi',
    description: 'Gửi ý kiến đóng góp và yêu cầu tính năng mới.',
    category: 'community',
    core: false,
    icon: MessageSquarePlus,
  },
  {
    key: 'national_day_theme',
    name: 'Giao diện Quốc khánh 2/9',
    description: 'Bật banner cờ đỏ sao vàng mừng Ngày Quốc khánh 2/9 cho học sinh.',
    category: 'community',
    core: false,
    icon: Flag,
  },
];

export const DEFAULT_FEATURE_FLAGS = Object.fromEntries(
  FEATURE_DEFINITIONS.map((feature) => [
    feature.key,
    !['national_day_theme', 'arena', 'ai_voice'].includes(feature.key),
  ]),
) as Record<FeatureKey, boolean>;

const ROUTE_FEATURE_RULES: Array<[string, FeatureKey]> = [
  ['/arena', 'arena'],
  ['/voice', 'ai_voice'],
  ['/ai-practice', 'ai_voice'],
  ['/ai-flashcards', 'ai_voice'],
  ['/grammar-tutor', 'ai_voice'],
  ['/assistant', 'ai_voice'],
  ['/schedule', 'ai_voice'],
  ['/practice/runner', 'mock_test'],
  ['/mock-test/exam', 'mock_test'],
  ['/practice-by-level', 'mock_test'],
  ['/vocabulary', 'vocabulary'],
  ['/mock-test', 'mock_test'],
  ['/grammar', 'grammar'],
  ['/listening', 'listening'],
  ['/ranking', 'ranking'],
  ['/feedback', 'feedback'],
  ['/results', 'mock_test'],
  ['/dashboard', 'dashboard'],
  ['/profile', 'profile'],
  ['/settings', 'settings'],
];

export const getFeatureForPath = (pathname: string) => (
  ROUTE_FEATURE_RULES.find(([path]) => pathname === path || pathname.startsWith(`${path}/`))?.[1]
);

export const featureDefinitionByKey = new Map(
  FEATURE_DEFINITIONS.map((feature) => [feature.key, feature]),
);
