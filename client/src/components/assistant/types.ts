import type { AssistantPlan, AssistantSource } from '@/services/assistant';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: AssistantSource[];
  planningSince?: number | null;
  plan?: AssistantPlan | null;
  planState?: 'open' | 'saved' | 'dismissed';
  error?: string;
  streaming?: boolean;
}
