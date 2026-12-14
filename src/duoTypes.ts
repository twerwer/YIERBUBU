import type {Together,TogetherCommand} from './together';
import type {RpsCommand,RpsGame} from './rpsGame';
import type {PartnerReminderKind, Presence, ReminderResponse} from './presence';
import type {Character} from './bearScene';
import catalog from '../pair-interactions.json';
import type {PairTyping} from './pairTyping';
import type {DailyInput} from './dailyInput';

export type Activity = 'idle' | 'typing' | 'mouse';
export type InteractionKind = keyof typeof catalog;
export interface PartnerAction { label:string; ms:number; group:string; owner?:string; scene?:string }
export const partnerActions: Record<InteractionKind,PartnerAction> = catalog;
export const interactionDurations = Object.fromEntries(Object.entries(catalog).map(([id, action]) => [id, action.ms])) as Record<InteractionKind,number>;
export type SceneKind = {[K in InteractionKind]:typeof catalog[K] extends {scene:string}?K:never}[InteractionKind];
export interface PairScene {id:string;kind:SceneKind;from:string;playAt:number;automatic:boolean}
export function isScene(kind:string):kind is SceneKind {
  return Object.hasOwn(partnerActions,kind) && !!partnerActions[kind as InteractionKind].scene;
}
export const legacyInteractions: readonly InteractionKind[] = ['pet','poke','heart'];
export interface DuoState extends PairTyping {mode?:Presence;activity:Activity;action:string|null;startedAt:number;busyUntil:number}
export interface DuoMember {id:string;name:string;character:Character;online:boolean;acceptInteractions:boolean;interactionVersion?:number;sceneVersion?:number;togetherVersion?:number;dailyInput?:DailyInput;state:DuoState;reminderVersion?:number;reminderReplyVersion?:number;rpsVersion?:number;poolVersion?:number}
export interface DuoInteraction {id:string;target:string;from:string;kind:InteractionKind;playAt:number}
export interface DesktopDuoState extends PairTyping {screenX?:number;hidden?:boolean;mode?:Presence;modeElapsed?:number;at:number;character:Character;activity:Activity;action:string|null;elapsed:number;busyFor:number}
export interface DesktopPairView {together?:Together;scene?:PairScene;selfOnLeft?:boolean;at:number;me:DuoMember;peer:DuoMember|null;serverOffset:number;reactions:DuoInteraction[];bubbles:{from:string;text:string;expiresAt:number}[];unread?:number;reminderSupported?:boolean;reminderStatus?:{text:string;until:number};rps?:RpsGame|null;rpsSupported?:boolean;poolSupported?:boolean;rpsNotice?:{text:string;until:number}}
export type DesktopPairRequest = {id:string;at:number} & ({together:TogetherCommand} | {kind:InteractionKind} | {reminder:PartnerReminderKind} | {rps:RpsCommand} | {reply:{id:string;response:ReminderResponse}});
export const duoKeys={partnerX:'yierbubu-partner-x',state:'yierbubu-duo-state',lease:'yierbubu-duo-lease',command:'yierbubu-duo-command',view:'yierbubu-duo-view',request:'yierbubu-duo-request',partnerReminder:'yierbubu-duo-partner-reminder'};
