import { Plugin, WorkspaceLeaf, Notice, TFile, Menu, addIcon, debounce, moment } from 'obsidian';
import type { Editor } from 'obsidian';
import type { OrreryApi, OrreryCommand, OrreryStore, OrreryWidgets } from './engine.generated.js';
import { OrreryView, MiniOrreryView, VIEW_TYPE_ORRERY, VIEW_TYPE_MINI, HOVER_SOURCE } from './view';
import { OrrerySettingTab, DEFAULT_SETTINGS, type OrrerySettings, type Lang } from './settings';
import { registerOrreryBasesView } from './bases';
import { skyReport, renderReport } from './report';
import { askWhenPicked, maybeAskForStar, starChanged, starOnLoad } from './star';
import { FloatingOrrery, FLOAT_FIT, isSkin, type FloatFrame } from './float';
import { SupportModal, codeOk } from './support';

/* Opened only when the star request's button is pressed. */
const REPO_PAGE = 'https://github.com/elliott-json-park/obsidian-vault-orrery';

/** The report's pure functions, for the smoke test, which has no editor
    to insert into. Not part of the plugin's surface. */
export const __test = { skyReport, renderReport, codeOk };

const ORBIT_ICON = `<circle cx="50" cy="50" r="12" fill="currentColor"/>` +
  `<ellipse cx="50" cy="50" rx="44" ry="18" fill="none" stroke="currentColor" stroke-width="6"/>` +
  `<circle cx="94" cy="50" r="8" fill="currentColor"/>`;

/* Every mode the view has, offered as a command so that it can be reached from
   the palette and bound to a key. The engine already owns what each one does
   and answers to these names; this table is only what to call them in a list
   that is sorted alphabetically among a hundred other plugins' commands.

   No key is bound by default. The engine's own single-letter shortcuts work
   inside the view, and claiming a global hotkey for "Genesis" would be taking
   something the user has other uses for. */
const MODE_COMMANDS: ReadonlyArray<[OrreryCommand, string]> = [
  ['open',    'Open the selected note'],
  ['search',  'Search the cosmos'],
  ['mindmap', 'Mind map of the selected note'],
  ['genesis', 'Genesis — play the vault\'s formation'],
  ['ripple',  'Ripple from the selected note'],
  ['poster',  'Save a poster'],
  ['card',    'Make a photo card (9:16 image or 15-second clip)'],
  ['layer',   'Cycle the link layer'],
  ['grid',    'Show or hide the reference plane'],
  ['sound',   'Ambient sound'],
  ['reset',   'Reset the view'],
  ['hud',     'Show or hide the HUD'],
  ['help',    'Show the first-flight guide'],
];

export default class VaultOrreryPlugin extends Plugin {
  settings: OrrerySettings = DEFAULT_SETTINGS;
  /** Whether this Obsidian took the Bases view (1.10.0 and later). */
  basesRegistered = false;
  /** The floating orrery, while it is shown. */
  private floating: FloatingOrrery | null = null;

  /* The engine writes its own preferences — language, panel sizes, radar size,
     its exclusion list — as it is used. They are held here and flushed to the
     plugin's data file rather than written through on every keystroke: a
     panel being dragged emits a value per frame, and each of those would
     otherwise be a write to disk. */
  private flushStore = debounce(() => { void this.saveSettings(); }, 800, false);

  async onload() {
    await this.loadSettings();
    addIcon('orbit', ORBIT_ICON);

    /* The engine's stylesheet is not injected at runtime: it is generated from
       vault-orrery-v2.html into styles.css at build time (npm run engine), and
       Obsidian loads that file itself. */

    this.registerView(VIEW_TYPE_ORRERY, leaf => new OrreryView(leaf, this));
    askWhenPicked(this, leaf => leaf.view.getViewType() === VIEW_TYPE_ORRERY, () => this.askForStar());
    this.registerView(VIEW_TYPE_MINI, leaf => new MiniOrreryView(leaf, this));

    this.addRibbonIcon('orbit', 'Open Vault Orrery', () => this.activateView());
    this.addCommand({ id: 'open', name: 'Open', callback: () => this.activateView() });
    this.addCommand({
      id: 'open-mini',
      name: 'Open the mini orrery in the sidebar',
      callback: () => this.openMini(true),
    });

    /* 2.0.0 put the cosmos in the sidebar, and a feature that lives in a
       sidebar nobody opens is a feature nobody finds — a collapsed right
       sidebar is the default. So it is put there and shown once, without
       taking the keyboard from the note being edited, and from then on the
       workspace remembers it or forgets it like any other pane. */
    this.addCommand({
      id: 'toggle-float',
      name: 'Show or hide the floating orrery',
      callback: () => { void this.setFloat(!this.settings.floatOn); },
    });
    /* It was left showing: put it back where it was. After layout, so the
       window has its size and the vault has its files. */
    this.app.workspace.onLayoutReady(() => {
      if (this.settings.floatOn) this.showFloat();
    });

    this.app.workspace.onLayoutReady(() => {
      if (this.settings.miniOffered) return;
      this.settings.miniOffered = true;
      void this.saveSettings();
      void this.openMini(true);
    });
    this.addCommand({
      id: 'reload-vault',
      name: 'Reload vault',
      checkCallback: (checking: boolean) => {
        const views = this.views();
        if (!views.length) return false;
        if (!checking) views.forEach(v => void v.loadVault());
        return true;
      },
    });

    /* "It does not draw" is the one report that carries no information: the
       view mounts, the vault loads, the panels lay out, and the canvas is
       blank. Everything that would distinguish the causes — whether the frame
       loop is running, what size the drawing buffer is, whether some pane is
       simply covering it — is readable from the DOM, so read it here and put
       it where someone can copy it without opening a developer console. */
    this.addCommand({
      id: 'diagnostics',
      name: 'Show render diagnostics',
      checkCallback: (checking: boolean) => {
        const views = this.views();
        if (!views.length) return false;
        if (!checking) new Notice(views[0].diagnostics(), 60000);
        return true;
      },
    });

    /* Reachable from anywhere: the note you are reading, found in the sky.
       This is the other half of clicking a planet to open a note, and the one
       that makes the view worth leaving open beside the editor. */
    this.addCommand({
      id: 'reveal-active',
      name: 'Reveal the active note in the orrery',
      checkCallback: (checking: boolean) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== 'md') return false;
        if (!checking) void this.revealFile(file);
        return true;
      },
    });

    /* Each mode, so it can be bound to a key or found by name. Only offered
       while a view is open — a command that silently does nothing is worse
       than one that is not in the list. */
    for (const [id, name] of MODE_COMMANDS) {
      this.addCommand({
        id: 'mode-' + id,
        name,
        checkCallback: (checking: boolean) => {
          const views = this.views();
          if (!views.length) return false;
          if (!checking) views[0].getApi()?.command(id);
          return true;
        },
      });
    }

    /* The month's numbers, into the note being written — or onto the
       clipboard when no note is. See report.ts for what it says. The
       insert is an editor command, so it is only offered where there is an
       editor to insert into; the copy is offered everywhere. */
    this.addCommand({
      id: 'report-insert',
      name: 'Insert the sky report for this month',
      editorCallback: (editor: Editor) => {
        editor.replaceSelection(this.skyReportText());
      },
    });
    this.addCommand({
      id: 'report-copy',
      name: 'Copy the sky report for this month',
      callback: () => {
        const text = this.skyReportText();
        void navigator.clipboard.writeText(text).then(
          () => new Notice('Vault Orrery: the sky report is on the clipboard.'),
          () => new Notice(text, 15000));
      },
    });

    /* A view for Bases, where Obsidian has them: the notes a Base selects,
       drawn as their own cosmos. Registered only where the API exists, so
       an older Obsidian loads the rest of the plugin as before. */
    this.basesRegistered = registerOrreryBasesView(this);

    /* "Show in Vault Orrery", where a note is already being right-clicked. */
    this.registerEvent(this.app.workspace.on('file-menu', (menu: Menu, file) => {
      if (!(file instanceof TFile) || file.extension !== 'md') return;
      menu.addItem(item => item
        .setTitle('Show in Vault Orrery')
        .setIcon('orbit')
        .onClick(() => { void this.revealFile(file); }));
    }));

    /* Hovering a note's name in the inspector offers Obsidian's own page
       preview. Registering it here is what puts Vault Orrery in Settings →
       Page preview, so the user can turn it off where they turn off every
       other one. */
    this.registerHoverLinkSource(HOVER_SOURCE, { display: 'Vault Orrery', defaultMod: true });

    this.addSettingTab(new OrrerySettingTab(this.app, this));

    /* Excluded-files patterns can change while a view is open. */
    this.registerEvent(this.app.workspace.on('layout-change', () => {
      this.pushSettingsToViews();
      /* the mini's tab closed by hand is a widget switched off */
      this.syncWidgets();
    }));
  }

  onunload() {
    /* Anything the engine changed in the last moments before the plugin was
       disabled is still sitting in the debounce. */
    this.flushStore.cancel();
    void this.saveSettings();
    /* Not a view, so Obsidian does not close it: it is ours to take down. */
    this.floating?.destroy();
    this.floating = null;
    /* Views are torn down by Obsidian, which calls onClose(); that is where the
       engine's own listeners and audio context are released. */
  }

  /** The full views. The mini is left out on purpose: every command that
      asks for "the view" means the one you fly, not the one in the sidebar. */
  private views(): OrreryView[] {
    return this.app.workspace.getLeavesOfType(VIEW_TYPE_ORRERY)
      .map(l => l.view)
      .filter((v): v is OrreryView => v instanceof OrreryView);
  }
  private allViews(): OrreryView[] {
    const ws = this.app.workspace;
    return [...ws.getLeavesOfType(VIEW_TYPE_ORRERY), ...ws.getLeavesOfType(VIEW_TYPE_MINI)]
      .map(l => l.view)
      .filter((v): v is OrreryView => v instanceof OrreryView);
  }

  miniOpen(): boolean {
    return this.app.workspace.getLeavesOfType(VIEW_TYPE_MINI).length > 0;
  }

  /** Put the mini orrery in the right sidebar, and with `reveal`, show it:
      expand the sidebar and bring its tab forward. Focus stays where it was
      either way, so a note being typed into keeps the caret. */
  async openMini(reveal: boolean) {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(VIEW_TYPE_MINI)[0];
    if (!leaf) {
      const right = ws.getRightLeaf(false);
      if (!right) return;
      leaf = right;
      await leaf.setViewState({ type: VIEW_TYPE_MINI, active: false });
    }
    if (reveal) await ws.revealLeaf(leaf);
  }

  closeMini() {
    this.app.workspace.getLeavesOfType(VIEW_TYPE_MINI).forEach(l => l.detach());
  }

  /* ---- the floating orrery (float.ts) ----------------------------------- */

  /** Show or hide it, and remember which for the next start. */
  async setFloat(on: boolean) {
    this.settings.floatOn = on;
    await this.saveSettings();
    if (on) this.showFloat();
    else this.hideFloat();
    this.syncWidgets();
  }

  /** The full view deck's WIDGETS tab: the sidebar mini and the floating
      orrery, switched from inside the cosmos. */
  widgetHooks(): OrreryWidgets {
    const set = (name: string, value: unknown) => {
      if (name === 'mini') {
        if (value) void this.openMini(true).then(() => this.syncWidgets());
        else { this.closeMini(); this.syncWidgets(); }
      } else if (name === 'float') {
        void this.setFloat(Boolean(value));
      } else if (name === 'frame' && typeof value === 'string' && value in FLOAT_FIT) {
        this.settings.floatFrame = value as FloatFrame;
        this.settings.floatZoom = 1;
        void this.saveSettings();
        this.floatFrameChanged();
        this.syncWidgets();
      }
    };
    return {
      get: () => ({ mini: this.miniOpen(), float: this.settings.floatOn, frame: this.settings.floatFrame }),
      set,
    };
  }
  /** Something other than the deck changed a widget: tell every deck. */
  syncWidgets() {
    this.views().forEach(v => v.getApi()?.syncWidgets());
    this.floating?.syncPanel();
  }
  private showFloat() {
    if (!this.floating) this.floating = new FloatingOrrery(this);
  }
  private hideFloat() {
    this.floating?.destroy();
    this.floating = null;
    if (!this.allViews().length) this.texts.clear();
  }
  /* ---- supporters (support.ts) ------------------------------------------ */
  isSupporter(): boolean { return this.settings.supporterAt > 0; }
  openSupport() {
    new SupportModal(this.app, this.resolveLang(), this.isSupporter(), () => {
      this.settings.supporterAt = Date.now();
      void this.saveSettings();
      this.pushSettingsToViews();
      this.floating?.supporterChanged();
    }, (sky, sun) => { void this.wearLook(sky, sun); }).open();
  }

  /** Put a sky and a sun on and show them. The store is written first, for a
      full view that is not open yet and reads it as it starts. */
  private async wearLook(sky: string, sun: string) {
    let set: Record<string, unknown> = {};
    try { set = JSON.parse(this.settings.engineStore['orrery2.set'] || '{}') as Record<string, unknown>; }
    catch { set = {}; }
    this.engineStore().set('orrery2.set', JSON.stringify({ ...set, sky, sun }));
    this.allViews().forEach(v => v.getApi()?.setLook(sky, sun));
    await this.activateView();
  }

  floatFrameChanged() {
    this.floating?.reframe();
  }

  /* ---- note text, shared by every view ----------------------------------
     Each note's text as last read, against the file time it was read at. A
     rebuild after a save used to read every note in the vault again to learn
     that one of them had changed; the file time says which one without
     opening any. Held here rather than per view since the sidebar arrived,
     so the mini and the full view read the vault once between them. */
  private texts = new Map<string, { mtime: number; size: number; text: string }>();

  async readText(f: TFile): Promise<string> {
    const hit = this.texts.get(f.path);
    if (hit && hit.mtime === f.stat.mtime && hit.size === f.stat.size) return hit.text;
    const text = await this.app.vault.cachedRead(f);
    this.texts.set(f.path, { mtime: f.stat.mtime, size: f.stat.size, text });
    return text;
  }
  /** Entries for notes that are gone are dropped, so the cache is never
      larger than the vault it describes. */
  pruneTexts(files: TFile[]) {
    const live = new Set(files.map(f => f.path));
    for (const p of this.texts.keys()) if (!live.has(p)) this.texts.delete(p);
  }
  /** Called as a view closes. The last one out empties the cache. */
  releaseTexts() {
    /* the closing view's leaf still holds it at this point, so "one left"
       is the view that is going; the floating orrery reads from it too */
    if (this.allViews().length <= 1 && !this.floating) this.texts.clear();
  }

  /** Open the orrery if it is not open, then fly the camera to this note.
      A flight rather than a cut, because this is a reveal from outside the
      view — the context menu, the palette — and the flight across the vault
      is what tells the reader where the note is in it. */
  async revealFile(file: TFile) {
    await this.activateView();
    const view = this.views()[0];
    if (!view) return;
    /* A view that has just been created is still reading the vault, and there
       is nothing yet to reveal. Ask again until it has something, silently —
       only the last attempt is allowed to report that the note is not there,
       or a slow vault produces one notice per retry. */
    const attempt = (tries: number) => {
      if (view.reveal(file, tries > 0, true)) return;
      if (tries > 0) window.setTimeout(() => attempt(tries - 1), 400);
    };
    attempt(view.getApi()?.busy() ? 25 : 0);
  }

  /** The month's report, in the language the plugin is shown in. */
  skyReportText(): string {
    return renderReport(skyReport(this.app, this.ignoreFilters()), this.resolveLang());
  }

  async activateView() {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_ORRERY);
    if (existing.length) { await this.app.workspace.revealLeaf(existing[0]); return; }
    const leaf: WorkspaceLeaf = this.app.workspace.getLeaf('tab');
    await leaf.setViewState({ type: VIEW_TYPE_ORRERY, active: true });
    await this.app.workspace.revealLeaf(leaf);
  }

  /* ---- settings plumbing ------------------------------------------------ */

  async loadSettings() {
    /* loadData() is whatever JSON was on disk, so it is typed as unknown here
       rather than trusted: a hand-edited data.json must not be able to put a
       string where a number belongs and have TypeScript agree with it. */
    const saved = (await this.loadData()) as Partial<OrrerySettings> | null;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, saved ?? {});
    /* Object.assign copies the reference, so a saved file with no engine state
       would otherwise have every view writing into DEFAULT_SETTINGS itself. */
    this.settings.engineStore = Object.assign({}, this.settings.engineStore);
    /* Hand-editable like the rest: a frame that is not one of the three, or a
       rect with a hole in it, falls back rather than reaching the box. */
    if (!(this.settings.floatFrame in FLOAT_FIT)) this.settings.floatFrame = DEFAULT_SETTINGS.floatFrame;
    const r = this.settings.floatRect;
    if (r && !(['x', 'y', 'w', 'h'] as const).every(k => typeof r[k] === 'number' && Number.isFinite(r[k])))
      this.settings.floatRect = null;
    this.settings.floatOn = !!this.settings.floatOn;
    const num = (v: unknown, lo: number, hi: number, d: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
    this.settings.floatZoom = num(this.settings.floatZoom, 0.25, 4, 1);
    this.settings.floatOpacity = num(this.settings.floatOpacity, 0.2, 1, 1);
    const tune = this.settings.floatTune;
    this.settings.floatTune = {};
    if (tune && typeof tune === 'object')
      for (const [k, v] of Object.entries(tune))
        if (typeof v === 'number' && Number.isFinite(v)) this.settings.floatTune[k] = v;
    this.settings.floatLinks = this.settings.floatLinks !== false;
    this.settings.floatPaused = !!this.settings.floatPaused;
    if (!isSkin(this.settings.floatSkin)) this.settings.floatSkin = 'base';
    this.settings.supporterAt = num(this.settings.supporterAt, 0, Number.MAX_SAFE_INTEGER, 0);
    this.settings.floatLocked = !!this.settings.floatLocked;
    const star = starOnLoad(saved?.starAsk, !!saved, this.manifest.version);
    const starMoved = starChanged(saved?.starAsk, star);
    this.settings.starAsk = star;
    if (starMoved) await this.saveSettings();
  }
  async saveSettings() { await this.saveData(this.settings); }

  /** Show the one-time star request if an update armed it (star.ts). Called when the full view opens. */
  askForStar() {
    maybeAskForStar(this.app, {
      state: this.settings.starAsk,
      name: this.manifest.name,
      url: REPO_PAGE,
      language: this.resolveLang(),
      supporter: this.isSupporter(),
      save: next => { this.settings.starAsk = next; return this.saveSettings(); },
    });
  }

  /** The same store with the writes dropped, for the mini orrery. */
  engineStoreReadOnly(): OrreryStore {
    return { get: (k: string) => this.settings.engineStore[k] ?? null, set: () => {} };
  }

  /** The engine's own preferences, in the shape it reads them: a synchronous
      store, hydrated from the plugin's data file before the engine starts. */
  engineStore(): OrreryStore {
    return {
      get: (k: string) => this.settings.engineStore[k] ?? null,
      set: (k: string, v: string) => {
        this.settings.engineStore[k] = String(v);
        this.flushStore();
        /* the deck moved: the floating orrery follows it */
        if (k === 'orrery2.set') this.floating?.settingsChanged();
      },
    };
  }

  pushSettingsToViews() {
    this.allViews().forEach(v => { const api = v.getApi(); if (api) this.applySettingsTo(api); });
  }

  /* What has already been pushed into each live engine.

     These three settings are pushed on every workspace layout-change, because
     Obsidian's excluded-files list can change while a view is open and there
     is no event for it. Pushing them unconditionally meant the engine's own
     copies of two of them were reverted the moment they were touched: the
     view has a language chip and a MAX NODES knob of its own, and a click on
     either was undone by the next layout event — which is every sidebar
     toggle. Only a change to the *plugin's* value is an instruction. */
  private pushed = new WeakMap<OrreryApi, { lang: string; maxNodes: number; filters: string; loose: boolean; open: boolean }>();

  applySettingsTo(api: OrreryApi) {
    const prev = this.pushed.get(api);
    const lang = this.resolveLang();
    const filters = this.ignoreFilters();
    const key = JSON.stringify(filters);

    /* "Match Obsidian" is a fallback, not an override: a view that already
       carries a language someone chose inside it keeps it. An explicit choice
       in this tab does override, because that is what choosing it means. */
    if (!prev || prev.lang !== lang) {
      if (this.settings.language !== 'auto' || !this.engineHasLang()) api.setLang(lang);
    }
    if (!prev || prev.maxNodes !== this.settings.maxNodes) api.setMaxNodes(this.settings.maxNodes);
    if (!prev || prev.filters !== key) api.setIgnoreFilters(filters);
    /* the engine rebuilds the vault it already holds when this changes */
    const loose = this.settings.looseInFolder;
    if (!prev || prev.loose !== loose) api.setLooseInFolder(loose);
    const open = this.isSupporter();
    if (!prev || prev.open !== open) api.setUnlocked(open);
    this.pushed.set(api, { lang, maxNodes: this.settings.maxNodes, filters: key, loose, open });
  }

  /** Whether the engine has a language of its own in the plugin's data file.
      The key is the engine's; it is read here and never written. */
  private engineHasLang(): boolean {
    const l = this.settings.engineStore['orrery2.lang'];
    return l === 'ko' || l === 'en' || l === 'ja' || l === 'zh';
  }

  resolveLang(): 'ko' | 'en' | 'ja' | 'zh' {
    const pick = (l: Lang) => (l === 'auto' ? null : l);
    const explicit = pick(this.settings.language);
    if (explicit) return explicit;
    /* "Match Obsidian" means Obsidian's own display language, not the OS. */
    const loc = (moment.locale() || 'en').toLowerCase();
    if (loc.startsWith('ko')) return 'ko';
    if (loc.startsWith('ja')) return 'ja';
    if (loc.startsWith('zh')) return 'zh';
    return 'en';
  }

  /** Obsidian's own excluded-file patterns, plus the plugin's own. */
  ignoreFilters(): string[] {
    const mine = this.settings.extraIgnoreFilters.slice();
    if (!this.settings.followExcludedFiles) return mine;
    /* getConfig is not in the public typings. It is how the core graph reads
       the same setting, but it is undocumented, so a version that drops it must
       degrade to "no filters from Obsidian" rather than throwing and taking the
       whole view down with it. */
    let theirs: unknown = null;
    try {
      const vault = this.app.vault as unknown as { getConfig?(k: string): unknown };
      theirs = vault.getConfig?.('userIgnoreFilters');
    } catch (e) {
      console.warn('Vault Orrery: could not read userIgnoreFilters', e);
    }
    if (!Array.isArray(theirs)) {
      if (theirs != null) console.warn('Vault Orrery: unexpected userIgnoreFilters shape', theirs);
      return mine;
    }
    return [...theirs.filter((x): x is string => typeof x === 'string'), ...mine];
  }

}
