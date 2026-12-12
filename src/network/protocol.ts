import type { GameAction, AiDifficulty, BattleDifficulty, SoftDropPreset, TileStyleSelection, MatchOptionSelections, TeamId } from '../domain/types';
import type { EncodedMatchState, PredictionCheckpoint } from '../simulation/match';
export const PROTOCOL_VERSION = 3;
export const RULES_VERSION = 'ready-start-survival-pressure-v2';
export const ARENA_PREPARATION_TIMEOUT_MS = 30_000;
export const RETURN_WINDOW_MS = 30_000;
export const HEARTBEAT_MS = 2_000;
export const HEALTH_TIMEOUT_MS = 6_000;
export const MAX_INPUT_BYTES = 4096;
export const MAX_SNAPSHOT_BYTES = 256 * 1024;
export const MAX_PENDING_INPUTS = 64;
export const MAX_PREDICTION_TICKS = 120;
export const MAX_INPUT_LEAD_TICKS = 60;
export const MAX_INPUT_LATENESS_TICKS = 120;
export const PREDICTION_TIMEOUT_MS = 2000;
export type NetworkMode = 'survival' | 'battle' | 'team-battle';
export interface RoomRules extends Partial<MatchOptionSelections> { mode?: NetworkMode; durationMinutes?: number; battleDifficulty: BattleDifficulty; softDrop: SoftDropPreset }
export interface SeatPreferences { tileStyle?: TileStyleSelection; teamId?: TeamId }
export interface BotTemplate { difficulty: AiDifficulty; tileStyle: TileStyleSelection; teamId: TeamId }
export interface CreateSetup { rules?: RoomRules; profile?: SeatPreferences; bots?: BotTemplate[] }
export interface Credential { roomId: string; participantId: string; token: string }
export interface HeldControls { left: boolean; right: boolean; down: boolean }
export interface InputEnvelope {
  type: 'input'; matchId: string; connectionEpoch: number; inputEpoch: number; sequence: number;
  held: HeldControls; rotate: boolean;
  targetTick: number; spawnSerial: number; actions: GameAction[];
}
export type ClientCommand = InputEnvelope
  | { type: 'ping'; nonce: number }
  | { type: 'hello'; credential: Credential; protocol: number; rulesVersion: string; snapshotAcks?: boolean; snapshotDeltas?: boolean }
  | { type: 'snapshot-ack'; snapshotId: string }
  | { type: 'ack'; revision: number; visible: boolean }
  | { type: 'heartbeat'; visible: boolean }
  | { type: 'ready'; ready: boolean }
  | { type: 'arena-prepared'; matchId: string }
  | { type: 'profile'; name: string; tileStyle: TileStyleSelection }
  | { type: 'team'; teamId: TeamId }
  | { type: 'rules'; rules: RoomRules }
  | { type: 'start' | 'pause' | 'resume' | 'leave' | 'lobby' }
  | { type: 'exclude'; participantId: string }
  | { type: 'ai-add' }
  | { type: 'ai-update'; participantId: string; tileStyle: TileStyleSelection; difficulty: AiDifficulty; teamId?: TeamId }
  | { type: 'ai-remove'; participantId: string };
export interface PublicSeat {
  kind: 'human' | 'ai'; difficulty: AiDifficulty | null;
  id: string; name: string; tileStyle: TileStyleSelection; teamId?: TeamId; seatOrder: number; ready: boolean;
  connected: boolean; retained: boolean; absence: {episodeId: number; remainingMs: number; blocksGameplay: boolean} | null;
}
export interface LobbySummary {
  id: string; name: string; mode?: NetworkMode; count: number; capacity: 8; protected: boolean;
  phase: 'waiting' | 'countdown' | 'playing' | 'paused' | 'results';
}
export interface ClientSnapshot {
  type: 'snapshot'; protocol: typeof PROTOCOL_VERSION; rulesVersion: string; serviceId: string; revision: number;
  room: LobbySummary; rules: RoomRules; creatorId: string | null; seats: PublicSeat[];
  ownId: string; connectionEpoch: number; inputEpoch: number; inputAck: number;
  repeatSequence: number; repeatOrdinal: number;
  inputResult?: {sequence: number; appliedTick: number; lateCount: number; mismatchCount: number; disposition: 'applied' | 'late' | 'piece-mismatch'};
  prediction?: PredictionCheckpoint | null;
  matchId: string | null; tick: number; state: EncodedMatchState | null;
  /** Retained human arenas still preparing; the server holds pre-play time. */
  preparing?: string[];
  manualPausedBy: string | null; events: RoomEvent[];
}
export interface RoomEvent { id: string; kind: 'start' | 'pause' | 'resume' | 'absence' | 'return' | 'elimination' | 'results' | 'creator'; participantId?: string }
export type ServerMessage = ClientSnapshot | {type: 'error'; code: string; message: string} | {type: 'ended'|'replaced'; message: string};
export const EMPTY_HELD: HeldControls = { left: false, right: false, down: false };
export function validHeld(value: unknown): value is HeldControls {
  if (!value || typeof value !== 'object') return false;
  const held = value as Record<string, unknown>;
  return typeof held.left === 'boolean' && typeof held.right === 'boolean' && typeof held.down === 'boolean';
}
