import type { Press } from '@core/index.ts';
import type { PublicState, LeverResponse, SettleResponse, Stats } from '@server';
export type { PublicState, LeverResponse, SettleResponse, Stats };

export interface Session { userId: string; name: string; coins: number; isAdmin: boolean; guest: boolean }

export interface HallMachine {
  id: string; number: number; name: string; enabled: boolean; occupied: boolean; mine: boolean;
  games: number; since_hit: number; big: number; reg: number; at: number; uat: number; mode: string; model: string; cz: number;
  history: { t: string; g: number; at: string }[];
}

export interface AdminMachine {
  id: string; number: number; name: string; setting: number; enabled: boolean; model: string;
  occupied_by: string | null; occupied_at: string | null;
  stats: Stats; mode: string; since_hit: number; pending: boolean;
}
export interface AdminUser { id: string; display_name: string; coins: number; is_admin: boolean; created_at: string }
export interface SpinRow {
  id: number; machine_id: string; user_id: string | null; game_no: number; mode: string; role: string;
  flag: string | null; bet: number; pay: number; stops: number[]; events: { t: string }[]; created_at: string;
}

export interface AdminApi {
  machines(): Promise<AdminMachine[]>;
  updateMachine(id: string, patch: Partial<{ setting: number; enabled: boolean; name: string; model: string }>): Promise<void>;
  addMachines(count: number, setting: number, name: string, model?: string): Promise<void>;
  deleteMachine(id: string): Promise<void>;
  resetMachine(id: string, keepState: boolean): Promise<void>;
  users(): Promise<AdminUser[]>;
  grant(userId: string, amount: number, reason: string): Promise<number>;
  setAdmin(userId: string, isAdmin: boolean): Promise<void>;
  spins(limit: number, machineId?: string): Promise<SpinRow[]>;
  getConfig(): Promise<{ initial_coins: number }>;
  setConfig(c: { initial_coins: number }): Promise<void>;
}

export interface Backend {
  kind: 'local' | 'supabase';
  session(): Promise<Session | null>;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, name: string): Promise<void>;
  signInGuest(): Promise<void>;
  signOut(): Promise<void>;
  hall(): Promise<HallMachine[]>;
  sit(machineId: string): Promise<boolean>;
  heartbeat(machineId: string): Promise<void>;
  state(machineId: string): Promise<PublicState>;
  lever(machineId: string): Promise<LeverResponse>;
  settle(machineId: string, presses: Press[]): Promise<SettleResponse>;
  leave(machineId: string): Promise<void>;
  admin: AdminApi;
}

export class ApiError extends Error {
  constructor(public code: string, message: string) { super(message); }
}
