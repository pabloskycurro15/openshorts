import path from 'node:path';
import type { ChatEvent, Principal } from '@jarvis/shared';
import { EventBus } from './kernel/events';
import { ModuleRegistry, type JarvisModule } from './kernel/modules';
import { createLogger, type Logger } from './kernel/logger';
import type { JarvisConfig } from './kernel/config';
import { openDatabase, type Database } from './storage/db';
import { AuditLog } from './security/audit';
import { PermissionEngine } from './security/permissions';
import { ToolRegistry } from './tools/registry';
import { systemModule } from './tools/builtin/system';
import { FileMasterKey, SecretVault, type MasterKeyProvider } from './security/vault';
import { AIService, type ProviderFactory, type ProviderId } from './ai/service';
import { ChatEngine } from './ai/engine';
import { ElevenLabsService } from './voice/elevenlabs';
import { ControlConfigStore } from './control/config';
import { controlModule } from './control/module';
import type { Platform } from './control/platform';
import { MemoryStore } from './memory/store';
import { LocalEmbedder, type Embedder } from './memory/embedder';
import { createMemoryTools } from './memory/tools';
import { TaskManager } from './agents/tasks';
import { CapabilityRegistry } from './capabilities/registry';
import { OrbitaBridge } from './connectors/orbita';
import { bovedaConnector } from './connectors/boveda';
import { pfBusinessConnector } from './connectors/pfbusiness';
import { citypulseConnector } from './connectors/citypulse';
import { cityRoom } from './connectors/citypulse-office';
import { pfConnector } from './connectors/pf/connector';
import { PfLive } from './connectors/pf/live';
import { createAgentTools } from './agents/tools';
import { ConnectorManager, type ConnectorDef } from './connectors/framework';
import { telegramConnector } from './connectors/telegram';
import { githubConnector } from './connectors/github';
import { netlifyConnector } from './connectors/netlify';
import { openshortsConnector } from './connectors/openshorts';
import { whatsappConnector } from './connectors/whatsapp';
import { googleConnector } from './connectors/google';
import { homeAssistantConnector } from './connectors/homeassistant';
import { TaskBoard, createBoardTools } from './agents/board';
import { classifyDivision, crossDivision } from './agents/division';
import { HOME_PROMPT } from './ai/prompt';
import { HomeAccess } from './home/access';
import { HomeReminders } from './home/reminders';
import { HomeStore } from './home/store';
import { createHomeTools } from './home/tools';
import { spotifyConnector } from './connectors/spotify';
import { vintedConnector } from './connectors/vinted';
import { PhoneBridge } from './connectors/phone';
import { createWeatherTool } from './tools/builtin/weather';
import { AdobeBridge } from './connectors/adobe';
import { resolveAuthorized } from './control/paths';
import { getSetting, setSetting } from './storage/db';
import { ConversationBusyError } from './ai/engine';
import { AutomationManager } from './automations/manager';
import { createAutomationTools } from './automations/tools';
import { Autopilot } from './automations/autopilot';
import { Lease } from './kernel/lease';
import { createRemoteHub } from './connectors/remote';
import { LocalTranscriber } from './voice/transcriber';
import { NotifyPrefs, notifyType } from './notify/router';
import { overview } from './home/tools';
import { DeviceRegistry } from './security/devices';
import { PushService, type PushSender } from './notify/push';
import type { RemoteAccess } from './server/remote';
import { BackupManager, applyPendingRestore } from './maintenance/backup';
import { SecurityMonitor } from './security/monitor';
import { VideoStudio, createProgramTools } from './video/studio';
import { nodePlatform } from './control/platform';
import { SystemStateMachine, followActivity } from './state/machine';
import { LockService } from './security/lock';
import { BrainStore } from './brain/store';
import { BrainChat } from './brain/chat';
import { createBrainTools } from './brain/tools';
import { Ledger } from './finance/ledger';
import { PlanStore } from './planning/plans';
import { AppWatch } from './watch/apps';
import { Recovery } from './recovery/service';
import { Routines } from './reports/routines';
import { VisionService } from './vision/service';
import { createBuilderTools } from './builder/workspace';
import { NoticeDigest } from './notify/digest';

export const VERSION = '2.0.2';

export interface Jarvis {
  version: string;
  config: JarvisConfig;
  logger: Logger;
  bus: EventBus;
  db: Database;
  audit: AuditLog;
  permissions: PermissionEngine;
  tools: ToolRegistry;
  modules: ModuleRegistry;
  vault: SecretVault;
  ai: AIService;
  voice: ElevenLabsService;
  control: ControlConfigStore;
  memory: MemoryStore;
  tasks: TaskManager;
  board: TaskBoard;
  /** Qué hace cada agente PF ahora mismo (casa 3D). */
  pfLive: PfLive;
  home: HomeAccess;
  homeStore: HomeStore;
  capabilities: CapabilityRegistry;
  orbita: OrbitaBridge;
  connectors: ConnectorManager;
  automations: AutomationManager;
  autopilot: Autopilot;
  /** Pausa general de lo que hace sin que se lo pidas en el momento. */
  proactive: { paused(): boolean; set(by: Principal, paused: boolean): void };
  notify: NotifyPrefs;
  transcriber: LocalTranscriber;
  devices: DeviceRegistry;
  push: PushService;
  backups: BackupManager;
  monitor: SecurityMonitor;
  video: VideoStudio;
  adobe: AdobeBridge;
  phone: PhoneBridge;
  /** Estado central (en reposo, bloqueado, trabajando…). */
  state: SystemStateMachine;
  /** Bloqueo de pantalla: PIN, huella, sesiones y registro de accesos. */
  lock: LockService;
  /** Mi cerebro: lo que JARVIS sabe del usuario y de su empresa. */
  brain: BrainStore;
  /** Pregunta a Mi cerebro con una frase normal (sin IA). */
  askBrain(message: string, channel: string): Promise<{ text: string } | null>;
  ledger: Ledger;
  plans: PlanStore;
  watch: AppWatch;
  recovery: Recovery;
  routines: Routines;
  vision: VisionService;
  digest: NoticeDigest;
  /** Parada de emergencia completa (o volver a la normalidad). Devuelve las confirmaciones canceladas. */
  emergency(by: Principal, on: boolean): Promise<number>;
  /** true si al arrancar se aplicó una restauración de copia de seguridad. */
  restored: boolean;
  /** Lo crea el servidor al escuchar (no existe en pruebas sin servidor). */
  remote?: RemoteAccess;
  /** Conversar con JARVIS desde un canal externo (Telegram, WhatsApp). */
  converse(text: string, channel: string, onEvent?: (e: ChatEvent) => void): Promise<string>;
  start(): Promise<void>;
  stop(): Promise<void>;
}

/** Composición del núcleo: crea los servicios y registra los módulos incorporados. */
export function createJarvis(config: JarvisConfig, opts: { dbFile?: string; extraModules?: JarvisModule[]; providerFactory?: ProviderFactory; providerFactories?: Partial<Record<ProviderId, ProviderFactory>>; voiceBaseUrl?: string; platform?: Platform; masterKey?: MasterKeyProvider; embedder?: Embedder | null; connectors?: ConnectorDef[]; pfLive?: PfLive; fetch?: typeof fetch; pushSender?: PushSender; pushAnyHost?: boolean } = {}): Jarvis {
  const logger = createLogger(config.logLevel);
  const bus = new EventBus((err, event) => logger.error({ err, event }, 'Error en suscriptor de evento'));
  const dbFile = opts.dbFile ?? path.join(config.dataDir, 'jarvis.db');
  const keys = opts.masterKey ?? new FileMasterKey(path.join(config.dataDir, 'vault.key'));
  // Restauración preparada desde Mantenimiento: se aplica antes de abrir la base de datos.
  const restored = dbFile !== ':memory:' && applyPendingRestore(config.dataDir, dbFile, keys, logger);
  const db = openDatabase(dbFile);
  const audit = new AuditLog(db, bus);
  const permissions = new PermissionEngine(db, audit, bus);
  const tools = new ToolRegistry(db, permissions, audit, bus);
  const modules = new ModuleRegistry(bus, logger);
  const vault = new SecretVault(db, keys);
  const ai = new AIService(db, vault, audit, { ...(opts.providerFactory ? { anthropic: opts.providerFactory } : {}), ...opts.providerFactories });
  const voice = new ElevenLabsService(db, vault, audit, opts.voiceBaseUrl);
  const home = new HomeAccess(db, audit, permissions);
  // Tres barreras del registro: división de cada agente, PIN del adulto y privacidad de los modelos.
  const state = new SystemStateMachine(db, bus);
  const lock = new LockService(db, audit, bus, state);
  tools.guard = crossDivision;
  tools.verifyAdult = (pin) => home.verify(pin);
  tools.homePrivate = () => { const s = home.settings(); return s.active && !s.allowFreeModels; };
  ai.engine = new ChatEngine({ store: ai.store, budget: ai.budget, tools, audit, bus, logger, plan: (m, o) => ai.plan(m, o), markUnavailable: (c) => ai.markUnavailable(c),
    webSearch: () => { const s = ai.budget.getSettings(); return s.webSearch ? { maxUses: s.webSearchMaxUses } : null; },
    home: { isPrivate: (m) => tools.homePrivate() && ['home', 'both'].includes(classifyDivision(m)), prompt: () => (home.active() ? HOME_PROMPT : '') } });
  // Si hay dos JARVIS con los mismos datos, solo uno lleva lo programado y recoge lo que quedó a medias.
  const lease = new Lease(db, 'scheduler');
  const loopDeps = { budget: ai.budget, tools, audit, bus, markUnavailable: (c: { provider: string; model: string }) => ai.markUnavailable(c) };
  const tasks = new TaskManager(db, ai, loopDeps, permissions, bus, logger, lease.acquire());
  tools.cap = tasks.cap;
  tasks.home = { active: () => home.active(), allowFreeModels: () => home.settings().allowFreeModels };
  const homeStore = new HomeStore(db, () => ai.budget.getSettings().timezone, (domain) => bus.emit('home.changed', { domain }));
  const board = new TaskBoard(db, bus, () => homeStore.today());
  board.goalState = (id) => tasks.stateOf(id);
  for (const t of [...createBoardTools(board), ...createHomeTools(homeStore, board, home)]) tools.register(t);
  const reminders = new HomeReminders(home, homeStore, bus, logger);
  // Emergencia: corta cualquier respuesta y tarea de agentes en curso.
  bus.on('emergency.changed', ({ lockdown }) => {
    if (lockdown) {
      ai.engine.stopAll();
      tasks.cancelAll();
    }
  });

  const control = new ControlConfigStore(db, audit);
  modules.register(systemModule);
  modules.register(controlModule(control, config.dataDir, opts.platform));
  const memory = new MemoryStore(db, audit, opts.embedder === undefined ? new LocalEmbedder(config.dataDir) : opts.embedder);
  const brain = new BrainStore(db, memory, bus);
  const ledger = new Ledger(db, bus, () => homeStore.today());
  const plans = new PlanStore(db, bus);
  const brainChat = new BrainChat({ brain, board, ledger, lockdown: () => permissions.isLockdown(), said: (t, from, to) => ai.store.said(t, from, to) });
  ai.engine.useBrain((m, channel, key) => brainChat.reply(m, channel, { kind: 'user', id: channel === 'app' ? 'owner' : channel }, key), (from, to) => brainChat.move(from, to));
  for (const t of [...createBrainTools(brain), ...ledger.tools(), ...plans.tools()]) tools.register(t);
  modules.register({
    manifest: { id: 'memory', name: 'Memoria', version: '0.8.0', description: 'Recuerdos con búsqueda híbrida (palabras, fragmentos y significado local).' },
    start(ctx) {
      for (const t of createMemoryTools(memory, () => home.active())) ctx.tools.register(t);
      for (const t of createAgentTools(tasks)) ctx.tools.register(t);
      memory.purgeExpired();
      const timer = setInterval(() => memory.purgeExpired(), 3600_000);
      timer.unref();
      // Si la búsqueda por significado estaba activada, cargar el modelo en segundo plano.
      if (memory.getSettings().semantic) void memory.enableSemantic().catch((err: unknown) => ctx.logger.warn({ err }, 'No se pudo cargar el modelo de significado'));
    },
  });
  for (const m of opts.extraModules ?? []) modules.register(m);

  // Canales externos: cada canal tiene su propia conversación persistente.
  async function converse(text: string, channel: string, onEvent?: (e: ChatEvent) => void): Promise<string> {
    const key = `channel.${channel}.conversation`;
    let conversationId = getSetting(db, key);
    if (conversationId && !ai.store.exists(conversationId)) conversationId = undefined;
    let out = '';
    let approvals = 0;
    try {
      // Por teléfono no se puede esperar a una confirmación: queda pendiente en la app.
      await ai.engine.run({ conversationId, message: text, channel, approvalWaitMs: channel === 'phone' ? 4000 : undefined }, (e) => {
        onEvent?.(e);
        if (e.type === 'start') setSetting(db, key, e.conversationId);
        else if (e.type === 'text') out += e.delta;
        else if (e.type === 'message_end') out += '\n';
        else if (e.type === 'approval_required') approvals++;
        else if (e.type === 'error') out += `\n⚠️ ${e.message}`;
      });
    } catch (err) {
      return err instanceof ConversationBusyError ? 'Sigo con tu mensaje anterior; espera a que termine.' : `⚠️ ${(err as Error).message}`;
    }
    const reply = out.replace(/\n{3,}/g, '\n\n').trim() || '(sin respuesta)';
    // En Telegram ya ha llegado con sus botones.
    return approvals && channel !== 'telegram' ? `${reply}\n\n(Hubo ${approvals} acción(es) que necesitaban tu confirmación en la app de JARVIS.)` : reply;
  }

  const connectors = new ConnectorManager(db, vault, audit, tools, logger, {
    logger, dataDir: config.dataDir, converse, port: config.port, bus,
    secret: (name) => vault.get(name),
    lockdown: () => permissions.isLockdown(),
    resolvePath: (p, folderId) => resolveAuthorized(control.get().folders, p, folderId).abs,
    resolveWritable: (p, folderId) => {
      const r = resolveAuthorized(control.get().folders, p, folderId);
      if (r.folder.access !== 'readwrite') throw new Error(`La carpeta «${r.folder.label}» es de solo lectura`);
      return r.abs;
    },
    fetch: opts.fetch ?? ((...a) => fetch(...a)),
    hub: createRemoteHub(() => self),
  });
  tasks.connectorEnabled = (id) => connectors.has(id) && connectors.isEnabled(id);
  const capabilities = new CapabilityRegistry(db, tools, connectors, audit, vault, bus);
  if (opts.fetch) capabilities.fetchImpl = opts.fetch;
  for (const t of capabilities.toolsAll()) tools.register(t);
  const watch = new AppWatch(db, bus, () => connectors, opts.fetch ?? ((...a) => fetch(...a)), () => permissions.isLockdown());
  const recovery = new Recovery(db, tasks, bus, logger, () => permissions.isLockdown() || proactive.paused());
  const routines = new Routines(() => self);
  const authorized = (p: string) => resolveAuthorized(control.get().folders, p);
  const vision = new VisionService(ai, audit, (p) => authorized(p).abs);
  const writable = (p: string) => { const r = authorized(p); if (r.folder.access !== 'readwrite') throw new Error(`La carpeta «${r.folder.label}» es de solo lectura`); return r.abs; };
  for (const t of [...watch.tools(), ...recovery.tools(), ...routines.tools(), ...vision.tools(), ...createBuilderTools({ resolveWritable: writable, platform: opts.platform ?? nodePlatform })]) tools.register(t);
  const automations = new AutomationManager(db, tools, permissions, audit, bus, ai, loopDeps, logger, lease);
  automations.connectorOff = (ref) => connectors.offName(ref);
  for (const t of createAutomationTools(automations, bus)) tools.register(t);
  const proactive = {
    paused: () => getSetting(db, 'proactive.paused') === 'true',
    set: (by: Principal, paused: boolean) => {
      if (by.kind !== 'user') throw new Error('Solo el usuario pausa o reanuda');
      if (paused === proactive.paused()) return;
      setSetting(db, 'proactive.paused', String(paused));
      if (paused) { automations.cancelAll(); autopilot.cancel(); } else automations.reschedule('JARVIS estaba en pausa');
      audit.append({ principal: by, action: paused ? 'proactive.pause' : 'proactive.resume', outcome: 'success' });
      bus.emit('proactive.paused', { paused });
    },
  };
  automations.paused = proactive.paused;
  const autopilot = new Autopilot(db, ai, tasks, loopDeps, permissions, audit, bus, logger, lease, {
    paused: proactive.paused, home: () => home.settings(),
    homeContext: () => { const o: Partial<ReturnType<typeof overview>> = overview(homeStore, board, { kind: 'core', id: 'autopilot' }); delete o.finance; return o; },
  });
  bus.on('emergency.changed', ({ lockdown }) => { if (lockdown) { automations.cancelAll(); autopilot.cancel(); } });
  const devices = new DeviceRegistry(db, audit);
  const push = new PushService(db, vault, logger, opts.pushSender, opts.pushAnyHost);
  const notify = new NotifyPrefs(db);
  const digest = new NoticeDigest(db, bus, notify);
  ai.budget.onAlert = (pct, spent, limit) => bus.emit('notification', pct === 100
    ? { title: 'Presupuesto de IA agotado', body: `Llevas ${spent.toFixed(2)} de ${limit.toFixed(2)} $ este mes. Los modelos de pago quedan parados hasta que lo amplíes o cambie el mes.`, source: 'budget' }
    : { title: 'Presupuesto de IA al 80 %', body: `Llevas ${spent.toFixed(2)} de ${limit.toFixed(2)} $ este mes.`, source: 'budget' });
  // Avisos al móvil: los tipos que el usuario quiera (solo título y texto breve).
  bus.on('notification', (n) => { if (!digest.holds(n.source) && notify.wants(notifyType(n.source), 'push')) void push.sendAll({ title: n.title, body: n.body.length > 300 ? `${n.body.slice(0, 297)}…` : n.body, url: n.source === 'autopilot' ? '/#/piloto' : '/#/notificaciones', tag: 'aviso' }).catch(() => undefined); });
  bus.on('approval.requested', (a) => { if (notify.wants('approval', 'push')) void push.sendAll({ title: 'JARVIS necesita tu confirmación', body: `${a.tool} (riesgo ${a.risk})`, url: '/#/seguridad', tag: `aprobacion-${a.id}` }).catch(() => undefined); });
  const backups = new BackupManager(db, vault, keys, audit, bus, logger, config.dataDir, VERSION, opts.fetch);
  const monitor = new SecurityMonitor(db, bus, audit, permissions, tools);
  const video = new VideoStudio(db, () => control.get(), opts.platform ?? nodePlatform);
  for (const t of [...video.tools(), ...createProgramTools(video, opts.platform ?? nodePlatform)]) tools.register(t);
  const transcriber = new LocalTranscriber(config.dataDir, async () => (await video.locate()).ffmpeg, opts.platform ?? nodePlatform);
  const adobe = new AdobeBridge();
  const phone = new PhoneBridge();
  const orbita = new OrbitaBridge(db, () => ai.budget.getSettings().timezone, () => connectors.isEnabled('orbita'));
  tools.register(createWeatherTool(opts.fetch));
  bus.on('security.alert', (a) => connectors.notifyAlert(a));
  /** CityPulse, si el usuario lo ha activado: los agentes PF que lo usan preguntan con la misma clave. */
  const citypulse = () => {
    const c = JSON.parse(getSetting(db, 'connector.citypulse') ?? '{}') as { __enabled?: string; baseUrl?: string };
    const key = vault.get('connector.citypulse.apiKey');
    return c.__enabled === 'true' && c.baseUrl && key ? { url: c.baseUrl.replace(/\/+$/, '').replace(/\/v1$/, ''), key } : null;
  };
  const pfLive = opts.pfLive ?? new PfLive();
  pfLive.outside = () => cityRoom(!!citypulse());
  for (const c of opts.connectors ?? [googleConnector(), spotifyConnector(), phone.def(), whatsappConnector(), telegramConnector(), githubConnector(), netlifyConnector(), openshortsConnector(), vintedConnector(), adobe.def(), orbita.def(), bovedaConnector(), pfBusinessConnector(), citypulseConnector({ live: pfLive }), pfConnector({ dir: config.pfDir, citypulse, ai, live: pfLive }), homeAssistantConnector(() => home.active())]) connectors.register(c);

  const core = { kind: 'core', id: 'kernel' } as const;
  async function emergency(by: Principal, on: boolean): Promise<number> {
    permissions.setLockdown(by, on);
    if (!on) return 0;
    const cancelled = tools.expireAllPending();
    if (lock.enabled()) lock.revokeAll('Parada de emergencia');
    for (const id of lock.settings().emergencyConnectors) if (connectors.has(id) && connectors.isEnabled(id)) await connectors.disable(by, id).catch((err: unknown) => logger.warn({ err, id }, 'No se pudo desactivar el conector'));
    return cancelled;
  }
  let unfollow: (() => void) | null = null;
  const self: Jarvis = {
    version: VERSION, config, logger, bus, db, audit, permissions, tools, modules, vault, ai, voice, control, memory, tasks, board, pfLive, home, homeStore, capabilities, connectors, automations, autopilot, proactive, notify, transcriber, devices, push, backups, monitor, video, adobe, phone, orbita, state, lock, brain, askBrain: (m, channel) => brainChat.reply(m, channel, { kind: 'user', id: channel }, `orden:${channel}`), ledger, plans, watch, recovery, routines, vision, digest, emergency, restored, converse,
    async start() {
      audit.append({ principal: core, action: 'core.start', outcome: 'success', details: { version: VERSION } });
      if (process.env.JARVIS_RESET_LOCK === '1') lock.resetFromHost();
      lock.start();
      unfollow = followActivity(state, bus, () => ({ waiting: tools.listApprovals('pending').length > 0, working: tasks.activeCount() > 0 }));
      await modules.startAll({ config, logger, bus, db, tools, permissions, audit });
      await connectors.startEnabled();
      automations.start();
      autopilot.start();
      reminders.start();
      backups.start();
      monitor.start();
      watch.start();
      recovery.start();
      digest.start();
      if (restored) audit.append({ principal: core, action: 'backup.restored', outcome: 'success' });
      bus.emit('assistant.state', { state: 'idle' });
    },
    async stop() {
      await this.remote?.close();
      unfollow?.();
      lock.stop();
      watch.stop();
      recovery.stop();
      digest.stop();
      autopilot.stop();
      automations.stop();
      reminders.stop();
      backups.stop();
      monitor.stop();
      await connectors.stopAll();
      await modules.stopAll();
      audit.append({ principal: core, action: 'core.stop', outcome: 'success' });
      db.close();
    },
  };
  return self;
}
