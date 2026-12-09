/**
 * Acceso tipado a los documentos de la app (sobre DocStore): configuración de
 * perfiles, objetivos, memoria, automatizaciones y viajes. Valida al leer y al
 * escribir: un documento dañado o de otra versión nunca rompe la interfaz.
 */
import type { DocStore } from '../data/DocStore';
import { normalizeRule, validateRule, type Rule } from '../domain/automations';
import type { ProfileId } from '../domain/extras';
import { normalizeMemory, validateMemoryText, type MemoryItem, type MemoryKind } from '../domain/memory';
import { defaultProfileConfig, normalizeProfileConfig, validateGoal, type Goal, type ProfileConfig } from '../domain/profiles';
import { PROFILES } from '../domain/extras';
import { normalizeTrip, validateTripBasics, type Trip } from '../domain/trips';
import { AppError } from '../utils/errors';

export const KIND = { profile: 'profile', goal: 'goal', memory: 'memory', memoryMeta: 'memory_meta', rule: 'automation', trip: 'trip' } as const;

export class Workspace {
  constructor(
    readonly docs: DocStore,
    private readonly newId: () => string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private id() {
    return this.newId().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  }

  // ---------------- Perfiles
  async profileConfigs(): Promise<Record<ProfileId, ProfileConfig>> {
    const stored = new Map((await this.docs.list(KIND.profile)).map((d) => [d.id, d.data]));
    return Object.fromEntries(PROFILES.map((p) => [p, stored.has(p) ? normalizeProfileConfig(p, stored.get(p)) : defaultProfileConfig(p)])) as Record<ProfileId, ProfileConfig>;
  }
  async saveProfileConfig(p: ProfileId, cfg: ProfileConfig): Promise<void> {
    await this.docs.put(KIND.profile, p, normalizeProfileConfig(p, cfg));
  }

  // ---------------- Objetivos
  async goals(): Promise<Goal[]> {
    return (await this.docs.list<Goal>(KIND.goal))
      .map((d) => {
        const v = validateGoal(d.data);
        return v.ok ? { ...v.value, id: d.id, createdAt: d.data.createdAt ?? d.updatedAt } : null;
      })
      .filter((g): g is Goal => g !== null)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  async saveGoal(raw: Partial<Goal>): Promise<Goal> {
    const v = validateGoal(raw);
    if (!v.ok) throw new AppError('validation', v.error);
    const goal: Goal = { ...v.value, id: raw.id ?? this.id(), createdAt: raw.createdAt ?? this.now().toISOString() };
    await this.docs.put(KIND.goal, goal.id, goal);
    return goal;
  }
  removeGoal(id: string) {
    return this.docs.remove(KIND.goal, id);
  }

  // ---------------- Memoria
  async memories(): Promise<MemoryItem[]> {
    return (await this.docs.list(KIND.memory))
      .map((d) => normalizeMemory(d.data, d.id))
      .filter((m): m is MemoryItem => m !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async saveMemory(raw: { id?: string; text: string; kind: MemoryKind; enabled?: boolean; source?: 'manual' | 'learned'; key?: string | null; createdAt?: string }): Promise<MemoryItem> {
    const v = validateMemoryText(raw.text);
    if (!v.ok) throw new AppError('validation', v.error);
    const item: MemoryItem = { id: raw.id ?? this.id(), text: v.value, kind: raw.kind, enabled: raw.enabled !== false, source: raw.source ?? 'manual', key: raw.key ?? null, createdAt: raw.createdAt ?? this.now().toISOString() };
    await this.docs.put(KIND.memory, item.id, item);
    return item;
  }
  removeMemory(id: string) {
    return this.docs.remove(KIND.memory, id);
  }
  /** Patrones que el usuario descartó (no se vuelven a sugerir). */
  async dismissedKeys(): Promise<string[]> {
    const d = await this.docs.get<{ keys?: unknown }>(KIND.memoryMeta, 'dismissed');
    return Array.isArray(d?.data.keys) ? d.data.keys.filter((k): k is string => typeof k === 'string').slice(0, 500) : [];
  }
  async dismissKey(key: string) {
    const keys = await this.dismissedKeys();
    if (!keys.includes(key)) await this.docs.put(KIND.memoryMeta, 'dismissed', { keys: [...keys, key].slice(-500) });
  }

  // ---------------- Automatizaciones
  async rules(): Promise<Rule[]> {
    return (await this.docs.list(KIND.rule))
      .map((d) => normalizeRule(d.data, d.id))
      .filter((r): r is Rule => r !== null)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  async saveRule(raw: Partial<Rule>): Promise<Rule> {
    const v = validateRule(raw);
    if (!v.ok) throw new AppError('validation', v.error);
    const rule: Rule = { ...v.value, id: raw.id ?? this.id(), history: raw.history ?? [], lastRunDate: raw.lastRunDate ?? null, createdAt: raw.createdAt ?? this.now().toISOString() };
    await this.docs.put(KIND.rule, rule.id, rule);
    return rule;
  }
  /** Guarda una regla ya validada (historial, última ejecución). */
  async storeRule(rule: Rule): Promise<void> {
    await this.docs.put(KIND.rule, rule.id, rule);
  }
  removeRule(id: string) {
    return this.docs.remove(KIND.rule, id);
  }

  // ---------------- Viajes
  async trips(): Promise<Trip[]> {
    return (await this.docs.list(KIND.trip))
      .map((d) => normalizeTrip(d.data, d.id))
      .filter((t): t is Trip => t !== null)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  }
  async trip(id: string): Promise<Trip | null> {
    const d = await this.docs.get(KIND.trip, id);
    return d ? normalizeTrip(d.data, id) : null;
  }
  async saveTrip(raw: Partial<Trip> & Pick<Trip, 'name' | 'destination' | 'startDate' | 'endDate'>): Promise<Trip> {
    const v = validateTripBasics(raw);
    if (!v.ok) throw new AppError('validation', v.error);
    const id = raw.id ?? this.id();
    const trip = normalizeTrip(
      { transports: [], bookings: [], packing: [], documents: [], activities: [], notes: '', aiPlan: null, createdAt: this.now().toISOString(), ...raw },
      id,
    );
    if (!trip) throw new AppError('validation', 'Datos del viaje no válidos');
    await this.docs.put(KIND.trip, id, trip);
    return trip;
  }
  removeTrip(id: string) {
    return this.docs.remove(KIND.trip, id);
  }
}
