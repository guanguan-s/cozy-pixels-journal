export interface CalendarCell { date: string; day: number; inMonth: boolean }
export function monthGrid(month: string): CalendarCell[];
export function anniversaryLabel(date: string, today: string): string;
export function todayInShanghai(now: number): string;
export function shiftMonth(month: string, offset: number): string;
export function formatDayHeading(date: string): string;
