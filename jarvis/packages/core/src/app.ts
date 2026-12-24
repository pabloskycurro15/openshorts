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

export const VERSION = '1.9.0';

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
      await ai.engine.run({ conversationId, message: text, approvalWaitMs: channel === 'phone' ? 4000 : undefined }, (e) => {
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
  // Avisos al móvil: los tipos que el usuario quiera (solo título y texto breve).
  bus.on('notification', (n) => { if (notify.wants(notifyType(n.source), 'push')) void push.sendAll({ title: n.title, body: n.body.length > 300 ? `${n.body.slice(0, 297)}…` : n.body, url: n.source === 'autopilot' ? '/#/piloto' : '/#/notificaciones', tag: 'aviso' }).catch(() => undefined); });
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
  for (const c of opts.connectors ?? [googleConnector(), spotifyConnector(), phone.def(), whatsappConnector(), telegramConnector(), githubConnector(), netlifyConnector(), openshortsConnector(), vintedConnector(), adobe.def(), orbita.def(), bovedaConnector(), citypulseConnector({ live: pfLive }), pfConnector({ dir: config.pfDir, citypulse, ai, live: pfLive }), homeAssistantConnector(() => home.active())]) connectors.register(c);

  const core = { kind: 'core', id: 'kernel' } as const;
  const self: Jarvis = {
    version: VERSION, config, logger, bus, db, audit, permissions, tools, modules, vault, ai, voice, control, memory, tasks, board, pfLive, home, homeStore, capabilities, connectors, automations, autopilot, proactive, notify, transcriber, devices, push, backups, monitor, video, adobe, phone, orbita, restored, converse,
    async start() {
      audit.append({ principal: core, action: 'core.start', outcome: 'success', details: { version: VERSION } });
      await modules.startAll({ config, logger, bus, db, tools, permissions, audit });
      await connectors.startEnabled();
      automations.start();
      autopilot.start();
      reminders.start();
      backups.start();
      monitor.start();
      if (restored) audit.append({ principal: core, action: 'backup.restored', outcome: 'success' });
      bus.emit('assistant.state', { state: 'idle' });
    },
    async stop() {
      await this.remote?.close();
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
