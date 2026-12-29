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

/** 演出の差し替え（管理画面で動画・画像を登録） */
export interface EffectSettings {
  mode?: 'replace' | 'before';   // replace: 元の演出の代わりに再生 / before: 再生後に元の演出も行う
  start?: number; end?: number;  // 再生範囲（秒）。end 未指定なら最後まで
  volume?: number;               // 0〜1
  fit?: 'cover' | 'contain';     // 液晶への収め方
  skip?: boolean;                // タップでスキップ可
  duration?: number;             // 画像の表示秒数
  caption?: string;              // 重ねて表示する文字
  captionColor?: string;
  fadeIn?: number;               // フェード（秒）
  scope?: 'lcd' | 'cabinet';     // 表示範囲: 液晶のみ / 台全体
  showSlot?: boolean;            // 台全体に出すとき、スロット（リール・操作パネル）を見せる
  timing?: 'lever' | 'stop';     // ゲームごとの演出: レバーオン時（リール回転中に液晶で再生）/ 全リール停止後
}
export interface EffectOverride {
  id: string; model: string; machine_id: string | null; slot: string;
  media_url: string; media_path: string | null; media_type: 'video' | 'image';
  settings: EffectSettings; enabled: boolean; updated_at?: string;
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
  inviteAdmin(email: string): Promise<'granted' | 'invited'>;
  effectsAll(): Promise<EffectOverride[]>;
  uploadEffect(file: File, onProgress?: (p: number) => void): Promise<{ url: string; path: string }>;
  saveEffect(e: Omit<EffectOverride, 'id'> & { id?: string }): Promise<void>;
  /** 台レイアウト（部品の位置・大きさ）を保存。空オブジェクトで初期状態に戻す */
  saveLayout(model: string, layout: CabinetLayout): Promise<void>;
  deleteEffect(e: EffectOverride): Promise<void>;
}

/** 台レイアウト: 筐体の形（wide=横長 / tall=縦長）→ 部品キー → 移動量(px, 筐体座標)と倍率 */
/** s: 全体の倍率、sx / sy: 横だけ・縦だけの倍率（s に掛ける。省略時 1） */
export type PartLayout = { x: number; y: number; s: number; sx?: number; sy?: number };
export type CabinetLayout = Partial<Record<'wide' | 'tall', Record<string, PartLayout>>>;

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
  /** その台で有効な演出差し替え（台個別 > 機種全体） */
  effects(model: string, machineId: string): Promise<EffectOverride[]>;
  /** 保存済み素材の再生用URL（ローカルデモは IndexedDB の Blob） */
  mediaUrl(url: string): Promise<string>;
  /** 機種の台レイアウト（未設定なら {}） */
  layout(model: string): Promise<CabinetLayout>;
  admin: AdminApi;
}

export class ApiError extends Error {
  constructor(public code: string, message: string) { super(message); }
}
