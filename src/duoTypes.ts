import type {Character} from './bearScene';
export type Activity = 'idle' | 'typing' | 'mouse';
export type InteractionKind = 'pet' | 'poke' | 'heart';
export const interactionDurations: Record<InteractionKind,number> = {pet:2400,poke:1800,heart:4560};
export interface DuoState {activity:Activity;action:string|null;startedAt:number;busyUntil:number}
export interface DuoMember {id:string;name:string;character:Character;online:boolean;acceptInteractions:boolean;state:DuoState}
export interface DuoInteraction {id:string;target:string;from:string;kind:InteractionKind;playAt:number}
export interface DesktopDuoState {at:number;character:Character;activity:Activity;action:string|null;elapsed:number;busyFor:number}
export interface DesktopPairView {at:number;me:DuoMember;peer:DuoMember|null;serverOffset:number;reactions:DuoInteraction[];bubbles:{from:string;text:string;expiresAt:number}[]}
export const duoKeys={state:'yierbubu-duo-state',lease:'yierbubu-duo-lease',command:'yierbubu-duo-command',view:'yierbubu-duo-view',request:'yierbubu-duo-request'};
