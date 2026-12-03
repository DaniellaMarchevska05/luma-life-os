export interface Task {
  id: string;
  title: string;
  completed: boolean;
  priority: "low" | "medium" | "high";
  due_date: string | null;
  category: string;
}
export interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  source: "local" | "google";
  color: string;
}
export interface Habit {
  id: string;
  title: string;
  color: string;
  days: string[];
}
export interface Book {
  id: string;
  title: string;
  author: string;
  pages: number;
  total_pages: number;
  color: string;
  status: "reading" | "finished" | "wishlist";
  text_color?: string;
}
export interface Measurement {
  id: string;
  date: string;
  waist: number;
  hips: number;
  glutes: number;
}
export interface Workout {
  id: string;
  date: string;
  title: string;
  duration: number;
}
export interface Sticker {
  id: string;
  title: string;
  content: string;
  color: "butter" | "sage" | "lavender" | "peach" | "blue";
  x: number;
  y: number;
  rotation: number;
  shape?: "rectangle" | "rounded" | "circle" | "ticket";
  width?: number;
}
export interface Wish {
  id: string;
  title: string;
  query: string;
  max_price?: number | null;
  category: string;
  url?: string | null;
  image_url?: string | null;
}
export interface FocusSession {
  id: string;
  started_at: string;
  duration: number;
  completed: boolean;
}
export interface Profile {
  name: string;
  city: string;
  reading_goal: number;
  weekly_workout_goal?: number;
  photo?: string | null;
}
export interface Collections {
  tasks: Task;
  events: CalendarEvent;
  habits: Habit;
  books: Book;
  measurements: Measurement;
  workouts: Workout;
  stickers: Sticker;
  wishlist: Wish;
  focus_sessions: FocusSession;
}
export type Collection = keyof Collections;
export type Item = Collections[Collection];
export type AppState = { [K in Collection]: Collections[K][] } & {
  profile: Profile;
};
export interface Weather {
  temperature: number | null;
  condition: string;
  city: string;
  source: "live" | "demo" | "unavailable";
}
export interface Integration {
  id: string;
  name: string;
  status: string;
  description: string;
}
export interface Recommendation {
  id: string;
  title: string;
  price: number;
  currency: string;
  source: string;
  url: string;
  image?: string | null;
  image_index?: number | null;
  wishlist_id?: string;
  wishlist_title?: string;
  query?: string;
  image_alt?: string;
  reason: string;
  is_demo: boolean;
}
export interface ChatResponse {
  message: string;
  conversation_id: string;
  actions: unknown[];
  approval?: { id: string; summary: string; details?: string[] };
  mode: "demo" | "live";
}
export interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
  approval?: { id: string; summary: string; details?: string[] };
  mode?: string;
}
