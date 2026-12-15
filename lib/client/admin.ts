'use client';
import { useCallback, useState } from 'react';
import { friendlyPass } from '@/lib/passnames';

/** State that survives leaving Admin (e.g. to watch a lesson) and coming back with Back. */
export function useKept<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    if (typeof window === 'undefined') return init;
    try { const s = sessionStorage.getItem('adm_' + key); return s ? (JSON.parse(s) as T) : init; } catch { return init; }
  });
  const set = useCallback((x: T) => { setV(x); try { sessionStorage.setItem('adm_' + key, JSON.stringify(x)); } catch { /* ignore */ } }, [key]);
  return [v, set];
}
/** Put the page back where it was, once its list has loaded (one saved spot per Admin page). */
export function restoreScroll() {
  try {
    const k = 'adm_scroll_' + location.pathname;
    const y = Number(sessionStorage.getItem(k) || 0);
    sessionStorage.removeItem(k);
    if (y > 0) requestAnimationFrame(() => window.scrollTo(0, y));
  } catch { /* ignore */ }
}
export const keepScroll = () => { try { sessionStorage.setItem('adm_scroll_' + location.pathname, String(window.scrollY)); } catch { /* ignore */ } };

export type Kind = 'guest' | 'converted' | 'direct' | 'owner' | 'empty';
export interface U {
  id: string; name: string | null; email: string | null; phone: string | null; avatar_url: string | null;
  created_at: string; last_seen: string | null; free_lessons: number; net_signups?: number; credits: number; pass_until: string | null; pass_name: string | null; lessons: number;
  paid_pesewas?: number; paid_count?: number; kind?: Kind; converted_at?: string | null;
}
export interface L { id: string; title: string | null; query: string; status: string; plays?: number; step_count: number | null; created_at: string; by?: string | null; charge?: string | null; usd?: number; state?: string; written?: number; hidden?: boolean; hidden_reason?: string | null; error?: string | null; ai?: string | null }
export interface Pay { reference: string; amount_pesewas: number; credits: number; pass_days: number; pass_name: string | null; provider: string; status: string; created_at: string; note?: string | null }
export interface Act { kind: string; at: string; lesson: string | null }
export interface Fb { kind: string; lesson_id: string | null; up: boolean | null; reasons: string[]; body: string | null; created_at: string }
export interface Detail {
  user: U; lessons: L[]; questions: number; payments: Pay[]; totalUsd: number; onboarded?: boolean | null;
  kind?: Kind; kindLabel?: string; convertedAt?: string | null; activeDays?: number; finished?: number; fails?: number; activity?: Act[]; feedback?: Fb[];
}

export const day = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const when = (s: string) => new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const ago = (s: string | null) => {
  if (!s) return 'never';
  const m = (Date.now() - new Date(s).getTime()) / 60000;
  if (m < 2) return 'just now';
  if (m < 60) return `${Math.round(m)} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
};
export const money = (x: number) => (x > 0 && x < 0.001 ? '<$0.001' : `$${x.toFixed(x < 1 ? 3 : 2)}`);
export const ced = (n: number) => `GH₵ ${n.toFixed(n % 1 ? 2 : 0)}`;
export function plan(u: U) {
  if (u.kind === 'guest') return 'Guest · never signed in';
  if (u.pass_until && new Date(u.pass_until).getTime() > Date.now()) {
    const d = Math.ceil((new Date(u.pass_until).getTime() - Date.now()) / 864e5);
    return `${friendlyPass(u.pass_name)} · ${d} day${d > 1 ? 's' : ''}`;
  }
  // free_lessons = free new lessons left today (daily allowance, shared by accounts on one phone)
  if (u.credits) return `Starter · ${u.credits} left` + (u.free_lessons ? ` · ${u.free_lessons} free today` : '');
  return u.free_lessons ? `Free · ${u.free_lessons} left today` : 'Free · none left today';
}
export const paidLine = (u: U) => (u.paid_pesewas ? `Paid GH₵ ${(u.paid_pesewas / 100).toFixed(0)}${(u.paid_count || 0) > 1 ? ` · ${u.paid_count} payments` : ''}` : 'Never paid');
export const KIND_SHORT: Record<Kind, string> = { guest: 'Guest', converted: 'Guest, then signed in', direct: 'Signed in', owner: 'Owner', empty: 'Opened only' };

/** GET an owner API as JSON, with the server's own error message when it fails. */
export async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `Could not load (error ${r.status}).`);
  return j as T;
}
