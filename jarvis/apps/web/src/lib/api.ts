import type {
  AccessEntry, BrainAccessEntry, BrainDetail, BrainFile, BrainImportResult, BrainInput, BrainItem, BrainListQuery, BrainMap, BrainOverview, BrainPatch,
  LedgerEntry, LedgerInput, LedgerSummary, LockPublic, LockSettings, LockStatus, PasskeyInfo, PermissionLevel, PlanStepStatus, PlanView, RoutineId,
  SystemState, SystemStateView, VisionResult, WatchTarget,
  AppInput,
  AutopilotGoal,
  AutopilotGoalInput,
  AutopilotProposal,
  AutopilotSettings,
  AutopilotView,
  Capability,
  NotifySettings,
  ParsedSchedule,
  QueueView,
  RiskLevel,
  AiSettings,
  AiStatus,
  ChatEvent,
  ChatMessageView,
  ConversationSummary,
  ElevenLabsSettings,
  AgentInfo,
  ConnectorInfo,
  AutomationView,
  AutomationRunView,
  BackupSettings,
  BackupStatus,
  BackupView,
  DiagnosticsReport,
  SecurityAlert,
  TaskView,
  TaskDivision,
  TaskPriority,
  AgentHistoryEntry,
  BoardTask,
  HouseState, OfficeFound, OfficeState,
  HomeSettings,
  HomeSnapshot,
  IntegrationStatus,
  Memory,
  MemoryHit,
  MemoryInput,
  MemoryLink,
  MemorySettings,
  SemanticStatus,
  ElevenLabsVoice,
  VoiceStatus,
  ApprovalRequest,
  AuditEntry,
  GrantInfo,
  HealthResponse,
  Principal,
  ToolDescriptor,
  ToolResult,
} from '@jarvis/shared';
import { readStore, writeStore } from './storage';
import { desktop } from './desktop';
import { isNative } from './platform';

const TOKEN_KEY = 'jarvis.token';
const CORE_URL_KEY = 'jarvis.coreUrl';
const SESSION_KEY = 'jarvis.session';
const readSession = () => { try { return window.sessionStorage.getItem(SESSION_KEY); } catch { return null; } };
const writeSession = (s: string | null) => { try { if (s) window.sessionStorage.setItem(SESSION_KEY, s); else window.sessionStorage.removeItem(SESSION_KEY); } catch { /* sin almacenamiento: vale para esta página */ } };

export interface DeviceInfo { id: string; name: string; platform: string; createdAt: string; lastSeenAt: string | null; lastIp: string | null; push: boolean }
export interface RemoteStatus { mode: 'off' | 'lan'; port: number; listening: boolean; error: string | null; addresses: string[]; urls: string[]; publicUrl: string | null }

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

/**
 * Cliente de la API del núcleo. El token local se guarda en este navegador.
 * En la app de escritorio (Fase 5) lo inyectará Electron y no habrá que escribirlo.
 */
export class CoreClient {
  // En la app de escritorio el token llega por el preload (nunca se guarda en el navegador).
  // En la app nativa la interfaz no la sirve el núcleo: su dirección se guarda al vincular.
  constructor(private base = isNative() ? readStore<string>(CORE_URL_KEY, '') : '', private token: string | null = desktop()?.token ?? readStore<string | null>(TOKEN_KEY, null)) {}

  get hasToken() {
    return !!this.token;
  }

  /** Sesión de desbloqueo: solo de esta ventana (se pierde al cerrarla). */
  private session: string | null = readSession();
  /** Avisa de que el núcleo está bloqueado. */
  onLocked: (() => void) | null = null;
  private touched = 0;
  get hasSession() { return !!this.session; }
  setSession(s: string | null) { this.session = s; writeSession(s); }
  /** Actividad de la persona: retrasa el bloqueo por inactividad (como mucho, un aviso cada 30 s). */
  touch() {
    if (!this.session || Date.now() - this.touched < 30_000) return;
    this.touched = Date.now();
    void this.req('/api/lock/touch', { method: 'POST', body: '{}' }).catch(() => undefined);
  }

  setToken(token: string | null) {
    this.token = token;
    if (!desktop()) writeStore(TOKEN_KEY, token);
  }

  get baseUrl() {
    return this.base;
  }

  /** Dirección del núcleo (solo app nativa o pruebas); vacía = mismo origen. */
  setBase(url: string) {
    this.base = url.replace(/\/+$/, '');
    writeStore(CORE_URL_KEY, this.base);
  }

  eventsUrl(): string {
    const q = `/api/events?token=${encodeURIComponent(this.token ?? '')}${this.session ? `&session=${encodeURIComponent(this.session)}` : ''}`;
    if (/^https?:\/\//.test(this.base)) return `${this.base.replace(/^http/, 'ws')}${q}`;
    const loc = window.location;
    const proto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${loc.host}${this.base}${q}`;
  }

  private async req<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    if (this.session) headers['x-jarvis-session'] = this.session;
    if (init.body) headers['content-type'] = 'application/json';
    let res: Response;
    try {
      res = await fetch(`${this.base}${path}`, { ...init, headers });
    } catch {
      throw new ApiError(0, 'No se puede contactar con el núcleo');
    }
    if (!res.ok) {
      let msg = res.statusText;
      let code: string | undefined;
      try {
        const b = (await res.json()) as { error?: string; code?: string };
        msg = b.error ?? msg;
        code = b.code;
      } catch {
        /* cuerpo vacío */
      }
      if (res.status === 423) this.onLocked?.();
      throw new ApiError(res.status, msg, code);
    }
    return (await res.json()) as T;
  }

  /** Quien pide el PIN en pantalla (AdultPinHost). null = la persona ha cancelado. */
  askAdultPin: ((message: string) => Promise<string | null>) | null = null;

  /** Repite la petición con el PIN de un adulto si el núcleo lo exige; el PIN no se guarda. */
  private async withPin<T>(send: (adultPin?: string) => Promise<T>): Promise<T> {
    let pin: string | undefined;
    for (;;) {
      try {
        return await send(pin);
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'adult_pin' || !this.askAdultPin) throw err;
        const typed = await this.askAdultPin(err.message);
        if (typed === null) throw new ApiError(403, 'Cancelado: no se ha hecho nada', 'cancelled');
        pin = typed;
      }
    }
  }

  // ── Bloqueo ──
  lockPublic = () => this.req<LockPublic>('/api/lock/public');
  lockWake = (how: 'sound' | 'open') => this.post<{ awake: boolean; state: SystemState }>('/api/lock/wake', { how });
  lockUnlock = (secret: string) => this.post<{ session: string }>('/api/lock/unlock', { secret });
  lockEmergency = () => this.post<{ lockdown: boolean }>('/api/lock/emergency');
  lockStatus = () => this.req<LockStatus>('/api/lock');
  lockSettings = (p: Partial<LockSettings>) => this.req<LockSettings>('/api/lock/settings', { method: 'PUT', body: JSON.stringify(p) });
  lockSecret = (secret: string, current?: string) => this.post<{ session?: string }>('/api/lock/secret', { secret, current });
  lockDisable = (current: string) => this.post<{ ok: boolean }>('/api/lock/disable', { current });
  lockNow = () => this.post<{ ok: boolean }>('/api/lock/now');
  lockRevoke = (id: string) => this.req<{ revoked: boolean }>(`/api/lock/sessions/${id}`, { method: 'DELETE' });
  accessLog = () => this.req<AccessEntry[]>('/api/lock/access-log');
  passkeyRegisterChallenge = () => this.post<{ challenge: string; rpId: string; exclude: string[] }>('/api/lock/passkey/register/challenge');
  passkeyRegister = (b: unknown) => this.post<PasskeyInfo>('/api/lock/passkey/register', b);
  passkeyLoginChallenge = () => this.post<{ challenge: string; rpId: string; ids: string[] }>('/api/lock/passkey/login/challenge');
  passkeyLogin = (b: unknown) => this.post<{ session: string }>('/api/lock/passkey/login', b);
  passkeyRemove = (id: string) => this.req<{ deleted: boolean }>(`/api/lock/passkey/${encodeURIComponent(id)}`, { method: 'DELETE' });
  systemState = () => this.req<SystemStateView>('/api/system/state');
  setMaintenance = (on: boolean) => this.post<SystemStateView>('/api/system/maintenance', { on });

  // ── Mi cerebro ──
  brain = () => this.req<BrainOverview>('/api/brain');
  brainItems = (q: BrainListQuery) => this.req<BrainItem[]>(`/api/brain/items?${new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]))}`);
  brainSearch = (q: string) => this.req<BrainItem[]>(`/api/brain/search?q=${encodeURIComponent(q)}`);
  brainItem = (id: string) => this.req<BrainDetail>(`/api/brain/items/${id}`);
  brainAdd = (i: BrainInput) => this.post<{ item: BrainItem; result: 'created' | 'duplicate' | 'replaced' }>('/api/brain/items', i);
  brainEdit = (id: string, p: Partial<BrainPatch>) => this.req<BrainItem>(`/api/brain/items/${id}`, { method: 'PATCH', body: JSON.stringify(p) });
  brainDelete = (id: string) => this.req<{ deleted: boolean }>(`/api/brain/items/${id}`, { method: 'DELETE' });
  brainClear = () => this.post<{ deleted: number }>('/api/brain/clear', { confirm: 'BORRAR' });
  brainMap = () => this.req<BrainMap>('/api/brain/map');
  brainAccess = () => this.req<BrainAccessEntry[]>('/api/brain/access');
  brainExport = () => this.req<BrainFile>('/api/brain/export');
  brainImport = (f: unknown) => this.post<BrainImportResult>('/api/brain/import', f);
  finance = () => this.req<{ summary: LedgerSummary; entries: LedgerEntry[] }>('/api/finance');
  financeAdd = (e: LedgerInput) => this.post<LedgerEntry>('/api/finance/entries', e);
  financeDelete = (id: string) => this.req<{ deleted: boolean }>(`/api/finance/entries/${id}`, { method: 'DELETE' });
  financeBudget = (category: string, amount: number | null) => this.req<LedgerSummary>('/api/finance/budgets', { method: 'PUT', body: JSON.stringify({ category, amount }) });
  plans = () => this.req<PlanView[]>('/api/plans');
  planStep = (id: string, step: number, status: PlanStepStatus) => this.post<PlanView>(`/api/plans/${id}/steps`, { step, status });
  planDelete = (id: string) => this.req<{ deleted: boolean }>(`/api/plans/${id}`, { method: 'DELETE' });
  watch = () => this.req<{ everyMin: number; targets: WatchTarget[]; errors: { ts: string; connector: string; operation: string; detail: string }[] }>('/api/watch');
  watchAdd = (name: string, url: string) => this.post<WatchTarget>('/api/watch', { name, url });
  watchCheck = () => this.post<WatchTarget[]>('/api/watch/check');
  watchEvery = (everyMin: number) => this.req<{ everyMin: number }>('/api/watch/settings', { method: 'PUT', body: JSON.stringify({ everyMin }) });
  watchToggle = (id: string, enabled: boolean) => this.req<{ ok: boolean }>(`/api/watch/${id}`, { method: 'PUT', body: JSON.stringify({ enabled }) });
  watchDelete = (id: string) => this.req<{ deleted: boolean }>(`/api/watch/${id}`, { method: 'DELETE' });
  recovery = () => this.req<{ auto: boolean }>('/api/recovery');
  setRecovery = (auto: boolean) => this.req<{ auto: boolean }>('/api/recovery', { method: 'PUT', body: JSON.stringify({ auto }) });
  routine = (id: RoutineId, send = false) => this.post<{ text: string }>(`/api/routines/${id}`, { send });
  vision = (data: string, mediaType: string, question: string) => this.post<VisionResult>('/api/vision', { data, mediaType, question });
  private post = <T>(path: string, body: unknown = {}) => this.req<T>(path, { method: 'POST', body: JSON.stringify(body) });

  ping = () => this.req<{ pong: boolean; api: string }>('/api/ping');
  health = () => this.req<HealthResponse>('/api/health');
  tools = () => this.req<ToolDescriptor[]>('/api/tools');
  invoke = (tool: string, args: unknown = {}) =>
    this.req<ToolResult>('/api/tools/invoke', { method: 'POST', body: JSON.stringify({ tool, args }) });
  approvals = (status?: ApprovalRequest['status']) =>
    this.req<ApprovalRequest[]>(`/api/approvals${status ? `?status=${status}` : ''}`);
  resolveApproval = (id: string, decision: 'approved' | 'approved_always' | 'denied') =>
    this.withPin((adultPin) => this.req<ToolResult>(`/api/approvals/${id}`, { method: 'POST', body: JSON.stringify({ decision, adultPin }) }));

  /** Decisión del usuario. Lo de nivel 3 (crítico) se confirma dos veces. */
  decide = async (a: { id: string; tool: string; risk: RiskLevel }, decision: 'approved' | 'approved_always' | 'denied'): Promise<ToolResult | null> => {
    if (decision !== 'denied' && a.risk === 'critical' && !window.confirm(`Nivel 3 · acción crítica (${a.tool}).\n\nPuede no tener vuelta atrás. ¿Seguro que quieres hacerla?`)) return null;
    return this.resolveApproval(a.id, decision);
  };

  /** Igual que `decide`, cuando solo se conoce el identificador de la confirmación. */
  decideById = async (id: string, decision: 'approved' | 'approved_always' | 'denied'): Promise<ToolResult | null> =>
    this.decide(await this.req<ApprovalRequest>(`/api/approvals/${id}`), decision);

  /** Ejecuta una herramienta como usuario. Si pide confirmación, `confirm` la resuelve en el momento. */
  run = async <T = unknown>(tool: string, args: unknown = {}, confirm?: string): Promise<T> => {
    let r = await this.invoke(tool, args);
    if (r.status === 'pending_approval') {
      const yes = !confirm || window.confirm(confirm);
      const id = r.approvalId;
      try {
        r = await this.resolveApproval(id, yes ? 'approved' : 'denied');
      } catch (err) {
        await this.resolveApproval(id, 'denied').catch(() => undefined);
        throw err;
      }
      if (!yes) throw new ApiError(0, 'Cancelado: no se ha hecho nada', 'cancelled');
    }
    if (r.status === 'ok') return r.output as T;
    throw new ApiError(0, r.status === 'error' ? r.error : r.status === 'denied' ? r.reason : 'Pendiente de confirmación');
  };
  grants = () => this.req<GrantInfo[]>('/api/permissions');
  revoke = (principal: Principal, scope?: string) =>
    this.req<{ removed: number }>('/api/permissions/revoke', { method: 'POST', body: JSON.stringify({ principal, scope }) });
  revokeAll = () => this.req<{ removed: number }>('/api/permissions/revoke-all', { method: 'POST', body: '{}' });
  /** `all`: incluye también las consultas que hace la propia pantalla al refrescarse. */
  audit = (limit = 50, before?: number, all = false) =>
    this.req<AuditEntry[]>(`/api/audit?limit=${limit}${before ? `&before=${before}` : ''}${all ? '' : '&screen=0'}`);
  verifyAudit = () => this.req<{ ok: true; count: number } | { ok: false; brokenAt: number }>('/api/audit/verify');
  emergency = (lockdown: boolean) =>
    this.req<{ lockdown: boolean; cancelledApprovals: number }>('/api/emergency', {
      method: 'POST',
      body: JSON.stringify({ lockdown }),
    });

  // ── Cerebro IA ──
  aiStatus = () => this.req<AiStatus>('/api/ai/status');
  aiSettings = (patch: Partial<AiSettings>) => this.req<AiSettings>('/api/ai/settings', { method: 'PUT', body: JSON.stringify(patch) });
  setApiKey = (apiKey: string) => this.req<{ configured: boolean }>('/api/ai/key', { method: 'PUT', body: JSON.stringify({ apiKey }) });
  deleteApiKey = () => this.req<{ deleted: boolean }>('/api/ai/key', { method: 'DELETE' });
  setProviderKey = (provider: string, apiKey: string) => this.req<{ configured: boolean }>(`/api/ai/keys/${provider}`, { method: 'PUT', body: JSON.stringify({ apiKey }) });
  deleteProviderKey = (provider: string) => this.req<{ deleted: boolean }>(`/api/ai/keys/${provider}`, { method: 'DELETE' });
  localModels = (url?: string) => this.req<{ models: { name: string; sizeGb: number }[] }>(`/api/ai/local/models${url ? `?url=${encodeURIComponent(url)}` : ''}`);
  testProvider = (provider: string) => this.req<{ ok: boolean; detail: string }>(`/api/ai/test/${provider}`, { method: 'POST', body: '{}' });
  testAi = () => this.req<{ ok: boolean; detail: string }>('/api/ai/test', { method: 'POST', body: '{}' });
  conversations = () => this.req<ConversationSummary[]>('/api/conversations');
  conversation = (id: string) =>
    this.req<{ conversation: ConversationSummary; messages: ChatMessageView[]; active: boolean }>(`/api/conversations/${id}`);
  deleteConversation = (id: string) => this.req<{ deleted: boolean }>(`/api/conversations/${id}`, { method: 'DELETE' });
  // ── Agentes y tareas ──
  agents = () => this.req<AgentInfo[]>('/api/agents');
  setAgentEnabled = (id: string, enabled: boolean) => this.req<{ enabled: boolean }>(`/api/agents/${id}`, { method: 'PUT', body: JSON.stringify({ enabled }) });
  configureAgent = (id: string, patch: { instructions?: string; model?: string; level?: PermissionLevel | null }) => this.req<AgentInfo>(`/api/agents/${id}`, { method: 'PUT', body: JSON.stringify(patch) });
  tasks = () => this.req<TaskView[]>('/api/tasks');
  agentHistory = (id: string) => this.req<AgentHistoryEntry[]>(`/api/agents/${id}/history`);
  createTask = (goal: string, o: { division?: Exclude<TaskDivision, 'general'>; priority?: TaskPriority } = {}) => this.req<TaskView>('/api/tasks', { method: 'POST', body: JSON.stringify({ goal, ...o }) });
  resumeTask = (id: string) => this.req<TaskView>(`/api/tasks/${id}/resume`, { method: 'POST', body: '{}' });
  cancelTask = (id: string) => this.req<{ cancelled: boolean }>(`/api/tasks/${id}/cancel`, { method: 'POST', body: '{}' });
  deleteTask = (id: string) => this.req<{ deleted: boolean }>(`/api/tasks/${id}`, { method: 'DELETE' });

  // ── Casa: estado real, tablero y Jarvis Home ──
  house = () => this.req<HouseState>('/api/house');
  office = () => this.req<OfficeState>('/api/office');
  officeOrder = (agent: string, fields: Record<string, string>) => this.req<{ ok: boolean; status: string | null; found?: OfficeFound[]; note?: string }>('/api/office/order', { method: 'POST', body: JSON.stringify({ agent, fields }) });
  integrations = () => this.req<IntegrationStatus[]>('/api/integrations');
  board = (o: { division?: 'pf' | 'home'; kind?: 'goal' | 'item'; open?: boolean } = {}) =>
    this.req<BoardTask[]>(`/api/board?${new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)])).toString()}`);
  deleteBoardTask = (id: string) => this.req<{ deleted: boolean }>(`/api/board/${id}`, { method: 'DELETE' });
  homeSettings = () => this.req<{ settings: HomeSettings; pinSet: boolean; grants: Record<string, string[]> }>('/api/home/settings');
  homeState = (month?: string) => this.req<HomeSnapshot>(`/api/home/state${month ? `?month=${month}` : ''}`);
  setHomeSettings = (patch: Partial<HomeSettings>) => this.withPin((adultPin) => this.req<HomeSettings>('/api/home/settings', { method: 'PUT', body: JSON.stringify({ ...patch, adultPin }) }));
  setHomePin = (pin: string, current?: string) => this.req<{ ok: boolean }>('/api/home/pin', { method: 'PUT', body: JSON.stringify({ pin, current }) });

  // ── Conectores ──
  connectors = () => this.req<ConnectorInfo[]>('/api/connectors');
  configureConnector = (id: string, values: Record<string, string>) => this.req<ConnectorInfo>(`/api/connectors/${id}`, { method: 'PUT', body: JSON.stringify(values) });
  enableConnector = (id: string) => this.req<{ ok: boolean; detail: string }>(`/api/connectors/${id}/enable`, { method: 'POST', body: '{}' });
  disableConnector = (id: string) => this.req<{ ok: boolean }>(`/api/connectors/${id}/disable`, { method: 'POST', body: '{}' });
  testConnector = (id: string) => this.req<{ ok: boolean; detail: string }>(`/api/connectors/${id}/test`, { method: 'POST', body: '{}' });
  deleteConnectorCredentials = (id: string) => this.req<{ ok: boolean }>(`/api/connectors/${id}/credentials`, { method: 'DELETE' });
  connectorAction = (id: string, action: string, body: Record<string, unknown> = {}) => this.req<Record<string, unknown>>(`/api/connectors/${id}/actions/${action}`, { method: 'POST', body: JSON.stringify(body) });

  // ── Dispositivos, push y acceso remoto ──
  me = () => this.req<{ kind: 'local' | 'device'; device: DeviceInfo | null }>('/api/me');
  pairStart = () => this.req<{ code: string; expiresAt: string; link: string | null; qr: string | null }>('/api/pair/start', { method: 'POST', body: '{}' });
  pairCancel = () => this.req<{ ok: boolean }>('/api/pair/cancel', { method: 'POST', body: '{}' });
  pairComplete = (code: string, name: string, platform: string) => this.req<{ deviceId: string; token: string }>('/api/pair/complete', { method: 'POST', body: JSON.stringify({ code, name, platform }) });
  devices = () => this.req<DeviceInfo[]>('/api/devices');
  revokeDevice = (id: string) => this.req<{ revoked: boolean }>(`/api/devices/${id}`, { method: 'DELETE' });
  pushKey = () => this.req<{ publicKey: string; subscriptions: number }>('/api/push/key');
  pushSubscribe = (sub: PushSubscriptionJSON) => this.req<{ subscribed: boolean }>('/api/push/subscribe', { method: 'POST', body: JSON.stringify(sub) });
  pushUnsubscribe = (endpoint: string) => this.req<{ removed: boolean }>('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint }) });
  pushTest = () => this.req<{ sent: number; removed: number; failed: number }>('/api/push/test', { method: 'POST', body: '{}' });
  remote = () => this.req<RemoteStatus>('/api/remote');
  setRemote = (patch: Partial<Pick<RemoteStatus, 'mode' | 'port' | 'publicUrl'>>) => this.req<RemoteStatus>('/api/remote', { method: 'PUT', body: JSON.stringify(patch) });

  // ── Mantenimiento y seguridad avanzada ──
  backups = () => this.req<BackupStatus>('/api/backups');
  backupSettings = (patch: Partial<BackupSettings>) => this.req<BackupSettings>('/api/backups/settings', { method: 'PUT', body: JSON.stringify(patch) });
  backupPassphrase = (passphrase: string) => this.req<{ ok: boolean }>('/api/backups/passphrase', { method: 'PUT', body: JSON.stringify({ passphrase }) });
  backupSupabaseKey = (key: string | null) => this.req<{ ok: boolean }>('/api/backups/supabase-key', { method: 'PUT', body: JSON.stringify({ key }) });
  backupSupabaseTest = () => this.req<{ ok: boolean; detail: string }>('/api/backups/supabase-test', { method: 'POST', body: '{}' });
  createBackup = () => this.req<BackupView>('/api/backups', { method: 'POST', body: '{}' });
  verifyBackup = (id: string) => this.req<BackupView>(`/api/backups/${id}/verify`, { method: 'POST', body: '{}' });
  restoreBackup = (id: string, passphrase?: string) => this.req<{ detail: string; createdAt: string; jarvisVersion: string }>(`/api/backups/${id}/restore`, { method: 'POST', body: JSON.stringify(passphrase ? { passphrase } : {}) });
  cancelRestore = () => this.req<{ ok: boolean }>('/api/backups/restore/cancel', { method: 'POST', body: '{}' });
  deleteBackup = (id: string) => this.req<{ deleted: boolean }>(`/api/backups/${id}`, { method: 'DELETE' });
  diagnostics = () => this.req<DiagnosticsReport>('/api/diagnostics');
  cleanup = (vacuum: boolean) => this.req<Record<string, number>>('/api/maintenance/cleanup', { method: 'POST', body: JSON.stringify({ vacuum }) });
  updates = () => this.req<{ current: string; latest: string | null; newer: boolean; url: string | null; notes: string | null; detail: string }>('/api/updates');
  alerts = () => this.req<{ alerts: SecurityAlert[]; unacknowledged: number; autoLockdown: boolean }>('/api/security/alerts');
  ackAlerts = (id?: string) => this.req<{ acknowledged: number }>('/api/security/alerts/ack', { method: 'POST', body: JSON.stringify(id ? { id } : {}) });
  setAutoLockdown = (on: boolean) => this.req<{ autoLockdown: boolean }>('/api/security/auto-lockdown', { method: 'PUT', body: JSON.stringify({ on }) });

  // ── Automatizaciones ──
  automations = () => this.req<AutomationView[]>('/api/automations');
  automationRuns = (id: string) => this.req<AutomationRunView[]>(`/api/automations/${id}/runs`);
  automationScopes = (input: unknown) => this.req<{ scopes: string[] }>('/api/automations/scopes', { method: 'POST', body: JSON.stringify(input) });
  createAutomation = (input: unknown, enable = false) => this.req<AutomationView>('/api/automations', { method: 'POST', body: JSON.stringify({ ...(input as object), enable }) });
  updateAutomation = (id: string, input: unknown) => this.req<AutomationView>(`/api/automations/${id}`, { method: 'PUT', body: JSON.stringify(input) });
  setAutomationEnabled = (id: string, enabled: boolean) => this.req<AutomationView>(`/api/automations/${id}/enabled`, { method: 'POST', body: JSON.stringify({ enabled }) });
  runAutomation = (id: string) => this.req<AutomationRunView | { started: true }>(`/api/automations/${id}/run`, { method: 'POST', body: '{}' });
  deleteAutomation = (id: string) => this.req<{ deleted: boolean }>(`/api/automations/${id}`, { method: 'DELETE' });

  parseSchedule = (text: string) => this.req<ParsedSchedule>('/api/automations/parse', { method: 'POST', body: JSON.stringify({ text }) });

  // ── Piloto automático, cola de trabajos y avisos ──
  autopilot = () => this.req<AutopilotView>('/api/autopilot');
  setAutopilot = (patch: Partial<AutopilotSettings>) => this.req<AutopilotSettings>('/api/autopilot/settings', { method: 'PUT', body: JSON.stringify(patch) });
  addGoal = (g: Partial<AutopilotGoalInput>) => this.req<AutopilotGoal>('/api/autopilot/goals', { method: 'POST', body: JSON.stringify(g) });
  updateGoal = (id: string, g: Partial<AutopilotGoalInput>) => this.req<AutopilotGoal>(`/api/autopilot/goals/${id}`, { method: 'PUT', body: JSON.stringify(g) });
  deleteGoal = (id: string) => this.req<{ deleted: boolean }>(`/api/autopilot/goals/${id}`, { method: 'DELETE' });
  resolveProposal = (id: string, accept: boolean) => this.req<AutopilotProposal>(`/api/autopilot/proposals/${id}`, { method: 'POST', body: JSON.stringify({ accept }) });
  runAutopilot = () => this.req<{ started: true }>('/api/autopilot/run', { method: 'POST', body: '{}' });
  report = () => this.req<{ text: string }>('/api/report');
  queue = () => this.req<QueueView>('/api/queue');
  setPaused = (paused: boolean) => this.req<{ paused: boolean }>('/api/proactive', { method: 'POST', body: JSON.stringify({ paused }) });
  notifySettings = () => this.req<NotifySettings>('/api/notify');
  setNotifySettings = (patch: Partial<NotifySettings>) => this.req<NotifySettings>('/api/notify', { method: 'PUT', body: JSON.stringify(patch) });

  // ── Aplicaciones propias ──
  capabilities = () => this.req<Capability[]>('/api/capabilities');
  saveApp = (a: Partial<AppInput>) => this.req<Capability>('/api/apps', { method: 'POST', body: JSON.stringify(a) });
  setAppEnabled = (id: string, enabled: boolean) => this.req<{ enabled: boolean }>(`/api/apps/${id}`, { method: 'PUT', body: JSON.stringify({ enabled }) });
  setAppToken = (id: string, token: string | null) => this.req<{ ok: boolean }>(`/api/apps/${id}/token`, { method: 'PUT', body: JSON.stringify({ token }) });
  newWebhookSecret = (id: string) => this.req<{ url: string; secret: string }>(`/api/apps/${id}/webhook-secret`, { method: 'POST', body: '{}' });
  deleteApp = (id: string) => this.req<{ deleted: boolean }>(`/api/apps/${id}`, { method: 'DELETE' });

  // ── Memoria ──
  memories = (o: { q?: string; category?: string; status?: string } = {}) => {
    const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][]);
    return this.req<{ items: MemoryHit[]; counts: Record<string, number> }>(`/api/memory?${p.toString()}`);
  };
  memory = (id: string) => this.req<{ memory: Memory; links: MemoryLink[] }>(`/api/memory/${id}`);
  createMemory = (m: MemoryInput) => this.req<Memory>('/api/memory', { method: 'POST', body: JSON.stringify(m) });
  updateMemory = (id: string, m: Partial<MemoryInput>) => this.req<Memory>(`/api/memory/${id}`, { method: 'PATCH', body: JSON.stringify(m) });
  confirmMemory = (id: string) => this.req<Memory>(`/api/memory/${id}/confirm`, { method: 'POST', body: '{}' });
  deleteMemory = (id: string) => this.req<{ deleted: boolean }>(`/api/memory/${id}`, { method: 'DELETE' });
  linkMemory = (fromId: string, toId: string, relation: string) => this.req<MemoryLink>('/api/memory/links', { method: 'POST', body: JSON.stringify({ fromId, toId, relation }) });
  unlinkMemory = (fromId: string, toId: string, relation: string) => this.req<{ removed: boolean }>('/api/memory/links', { method: 'DELETE', body: JSON.stringify({ fromId, toId, relation }) });
  memorySettings = () => this.req<{ settings: MemorySettings; semantic: SemanticStatus }>('/api/memory/settings');
  setMemorySettings = (p: Partial<MemorySettings>) => this.req<{ settings: MemorySettings; semantic: SemanticStatus }>('/api/memory/settings', { method: 'PUT', body: JSON.stringify(p) });
  loadSemantic = () => this.req<SemanticStatus>('/api/memory/semantic/load', { method: 'POST', body: '{}' });

  // ── Control del equipo ──
  control = () => this.req<{ folders: { id: string; label: string; path: string; access: 'read' | 'readwrite' }[]; apps: { id: string; name: string; command: string; args: string[]; processName?: string }[]; commands: { id: string; name: string; description: string; command: string; args: string[]; cwdFolderId?: string; timeoutSec: number }[] }>('/api/control/config');
  setControl = (cfg: unknown) => this.req<Awaited<ReturnType<CoreClient['control']>>>('/api/control/config', { method: 'PUT', body: JSON.stringify(cfg) });
  voiceEvent = (event: 'mic_on' | 'mic_off' | 'mic_denied' | 'handsfree_on' | 'handsfree_off' | 'wake_on' | 'wake_off' | 'wake_detected' | 'clap_on' | 'clap_off', processor?: string) =>
    this.req<{ ok: boolean }>('/api/voice/event', { method: 'POST', body: JSON.stringify({ event, processor }) });
  voiceStatus = () => this.req<VoiceStatus>('/api/voice/status');
  setElevenLabsKey = (apiKey: string) => this.req<{ configured: boolean }>('/api/voice/elevenlabs/key', { method: 'PUT', body: JSON.stringify({ apiKey }) });
  deleteElevenLabsKey = () => this.req<{ deleted: boolean }>('/api/voice/elevenlabs/key', { method: 'DELETE' });
  elevenLabsSettings = (patch: Partial<ElevenLabsSettings>) =>
    this.req<ElevenLabsSettings>('/api/voice/elevenlabs/settings', { method: 'PUT', body: JSON.stringify(patch) });
  elevenLabsVoices = () => this.req<ElevenLabsVoice[]>('/api/voice/elevenlabs/voices');
  stopChat = (id: string) => this.req<{ stopped: boolean }>(`/api/chat/${id}/stop`, { method: 'POST', body: '{}' });

  /** Envía un mensaje y entrega cada evento de la respuesta según llega (NDJSON). */
  async chat(body: { conversationId?: string; message: string }, onEvent: (e: ChatEvent) => void, signal?: AbortSignal): Promise<void> {
    const res = await fetch(`${this.base}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(this.token ? { authorization: `Bearer ${this.token}` } : {}), ...(this.session ? { 'x-jarvis-session': this.session } : {}) },
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok || !res.body) {
      let msg = res.statusText;
      try { msg = ((await res.json()) as { error?: string }).error ?? msg; } catch { /* vacío */ }
      throw new ApiError(res.status, msg);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) onEvent(JSON.parse(line) as ChatEvent);
      }
    }
  }
}

export function formatUsd(n: number): string {
  return n < 0.01 && n > 0 ? `${n.toFixed(4)} $` : `${n.toFixed(2)} $`;
}

export const core = new CoreClient();

/** Resultado de system.info (contrato de la herramienta). */
export interface SystemInfo {
  platform: string;
  release: string;
  arch: string;
  hostname: string;
  cpu: { model: string; cores: number; usagePercent?: number; loadAvg: number[] };
  memory: { totalBytes: number; freeBytes: number };
  uptimeSec: number;
}

export function formatEur(cents: number): string {
  return (cents / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
}

export function formatBytes(n: number): string {
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i >= 3 ? 1 : 0)} ${u[i]}`;
}

export function formatDuration(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return [d && `${d} d`, h && `${h} h`, `${m} min`].filter(Boolean).join(' ');
}
