import type {Character} from './bearScene';
import catalog from '../pair-interactions.json';

export type Activity = 'idle' | 'typing' | 'mouse';
export type InteractionKind = keyof typeof catalog;
export interface PartnerAction { label:string; ms:number; group:string; owner?:string }
export const partnerActions: Record<InteractionKind,PartnerAction> = catalog;
export const interactionDurations = Object.fromEntries(Object.entries(catalog).map(([id, action]) => [id, action.ms])) as Record<InteractionKind,number>;
export const legacyInteractions: readonly InteractionKind[] = ['pet','poke','heart'];
export interface DuoState {activity:Activity;action:string|null;startedAt:number;busyUntil:number}
export interface DuoMember {id:string;name:string;character:Character;online:boolean;acceptInteractions:boolean;interactionVersion?:number;state:DuoState}
export interface DuoInteraction {id:string;target:string;from:string;kind:InteractionKind;playAt:number}
export interface DesktopDuoState {at:number;character:Character;activity:Activity;action:string|null;elapsed:number;busyFor:number}
export interface DesktopPairView {at:number;me:DuoMember;peer:DuoMember|null;serverOffset:number;reactions:DuoInteraction[];bubbles:{from:string;text:string;expiresAt:number}[];unread?:number}
export const duoKeys={state:'yierbubu-duo-state',lease:'yierbubu-duo-lease',command:'yierbubu-duo-command',view:'yierbubu-duo-view',request:'yierbubu-duo-request'};
