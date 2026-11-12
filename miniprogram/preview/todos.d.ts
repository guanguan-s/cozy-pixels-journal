export interface PreviewTodo { id: string; text: string; completed: boolean }
export interface TodoDraft { date: string; id?: string; text: string; completed: boolean }
export interface TodoPreview {
  list(date: string): PreviewTodo[];
  getDates(): string[];
  save(input: TodoDraft): PreviewTodo;
  setCompleted(input: { date: string; id: string; completed: boolean }): PreviewTodo;
  remove(input: { date: string; id: string }): void;
}
export function createTodoPreview(today: string, mode: string): TodoPreview;
