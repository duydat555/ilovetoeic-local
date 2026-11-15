import { authFetch } from './backend';

export type CardGrade = 'again' | 'hard' | 'good' | 'easy';

export interface Flashcard {
  id: string;
  point: string;
  rule: string;
  exampleEn: string;
  exampleVi: string;
  reps: number;
  question?: { text: string; options: Record<string, string>; correct: string };
}

export interface FlashcardSummary { total: number; due: number; available: number }
export interface TutorAnswer { found: boolean; answer: string; sources: Array<{ id: string; text: string }> }
export interface PartRecommendation { part: number; level: number; mastery: number | null; answered: number; reason: string }
export interface Recommendations { items: PartRecommendation[]; focus: PartRecommendation | null; answered: number }

export const learningService = {
  flashcardSummary: () => authFetch<FlashcardSummary>('/ai/flashcards/summary'),
  generateFlashcards: () => authFetch<{ created: number; remaining: number }>('/ai/flashcards/generate', { method: 'POST', body: JSON.stringify({}) }),
  dueFlashcards: () => authFetch<{ cards: Flashcard[] }>('/ai/flashcards/due?limit=20').then((r) => r.cards),
  reviewFlashcard: (id: string, grade: CardGrade) =>
    authFetch<{ intervalDays: number; dueInMinutes: number }>(`/ai/flashcards/${encodeURIComponent(id)}/review`, { method: 'POST', body: JSON.stringify({ grade }) }),
  askTutor: (question: string) => authFetch<TutorAnswer>('/ai/grammar-tutor/ask', { method: 'POST', body: JSON.stringify({ question }) }),
  recommendations: () => authFetch<Recommendations>('/ai/recommendations'),
};
