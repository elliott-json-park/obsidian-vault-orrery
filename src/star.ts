/*
 * A request to star the repository or buy the developer a coffee, shown to
 * people who updated the plugin (never to a fresh install), the first time they
 * open the plugin's own view after each update. A person who already pressed the
 * star button only sees the coffee button. It is disclosed in the README, opens a page only when a button
 * is pressed, and nothing in the plugin depends on it.
 *
 * The state and timing match the other plugins' star.ts; only the window is
 * Vault Orrery's own (an "orbit log" in the view's HUD style).
 */
import { App, Modal, Plugin, WorkspaceLeaf } from 'obsidian';

/** What the plugin keeps in its data about the request. */
export interface StarState {
  /** The version that last ran, so an update can be told apart from a fresh install. */
  seen?: string;
  /** Armed by an update; cleared once the request has been shown. */
  pending?: boolean;
  /** Shown at least once. */
  asked?: boolean;
  /** The last round shown, written by older versions when the window came once. Not read any more. */
  round?: number;
  /** The star button was pressed: only the coffee button is shown from then on. */
  starred?: boolean;
  /** The version updated from, shown in the window's header. */
  from?: string;
}

/** Where the coffee button goes. */
const COFFEE_URL = 'https://buymeacoffee.com/elliottpark';

type Lang = 'en' | 'ko' | 'zh' | 'ja';

interface StarText { title: string; body: string; thanks: string; star: string; coffee: string }

const TEXT: Record<Lang, StarText> = {
  en: {
    title: 'Enjoying {name}?',
    body: 'I make this plugin on my own. A GitHub star or a coffee goes a long way in keeping it going.',
    thanks: 'Thank you for the star! If you would like to do more, a coffee goes a long way in keeping this plugin going.',
    star: 'Star on GitHub',
    coffee: 'Buy me a coffee',
  },
  ko: {
    title: '{name}, 잘 쓰고 계신가요?',
    body: '혼자 만드는 플러그인이에요. GitHub 별과 후원은 개발을 지속하는 데 큰 힘이 됩니다.',
    thanks: '별을 눌러 주셔서 고마워요! 후원은 개발을 지속하는 데 큰 힘이 됩니다.',
    star: '별 누르러 가기',
    coffee: '커피 한 잔 후원하기',
  },
  zh: {
    title: '喜欢 {name} 吗？',
    body: '这个插件由我一个人开发。GitHub 星标和赞助，都是我持续开发的巨大动力。',
    thanks: '谢谢你的星标！如果愿意，赞助会是我持续开发的巨大动力。',
    star: '去点星标',
    coffee: '请我喝杯咖啡',
  },
  ja: {
    title: '{name} を使っていただけていますか？',
    body: 'このプラグインは一人で作っています。GitHub のスターやご支援が、開発を続ける大きな力になります。',
    thanks: 'スターをありがとうございます！ご支援も、開発を続ける大きな力になります。',
    star: 'スターを押しに行く',
    coffee: 'コーヒーをおごる',
  },
};

/** Whether a click or key press just happened (the browser's transient user activation). */
function byPerson(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  return ua ? ua.isActive : true;
}

function langOf(code: string): Lang {
  const c = (code || '').toLowerCase();
  return c.startsWith('ko') ? 'ko' : c.startsWith('zh') ? 'zh' : c.startsWith('ja') ? 'ja' : 'en';
}

/**
 * Work out the state to keep after loading. `hadData` is whether the plugin
 * found saved data on disk: without it this is a fresh install, which is never asked.
 */
export function starOnLoad(prev: StarState | undefined, hadData: boolean, version: string): StarState {
  const s: StarState = { ...(prev || {}) };
  if (hadData && s.seen !== version) {
    s.pending = true;
    if (s.seen) s.from = s.seen;
  }
  s.seen = version;
  return s;
}

/** Whether `starOnLoad` changed anything that needs saving. */
export function starChanged(a: StarState | undefined, b: StarState): boolean {
  return !a || a.seen !== b.seen || !!a.pending !== !!b.pending || !!a.asked !== !!b.asked
    || !!a.starred !== !!b.starred;
}

/** The orbit log's readout rows. HUD labels stay in English, as in the view's own panels. */
const LOG: { k: string; v: string; cls?: string }[] = [
  { k: 'ORBIT', v: 'STABLE' },
  { k: 'BUILT BY', v: '1 HUMAN' },
];

class StarModal extends Modal {
  constructor(app: App, private name: string, private url: string, private lang: Lang,
    private from: string | undefined, private to: string | undefined,
    private show: { star: boolean; coffee: boolean }, private onStar: () => void) {
    super(app);
  }

  onOpen(): void {
    const tx = TEXT[this.lang];
    this.modalEl.addClass('vo-star-modal');
    const box = this.contentEl.createDiv({ cls: 'vo-star' });

    // A small system: the sun, two dashed orbits and two planets going round.
    const vis = box.createDiv({ cls: 'vo-star-vis' });
    const svg = vis.createSvg('svg', { attr: { viewBox: '0 0 120 120', width: '120', height: '120' } });
    svg.createSvg('circle', { attr: { cx: '60', cy: '60', r: '18', class: 'vo-star-halo' } });
    svg.createSvg('circle', { attr: { cx: '60', cy: '60', r: '10', class: 'vo-star-sun' } });
    svg.createSvg('circle', { attr: { cx: '60', cy: '60', r: '32', class: 'vo-star-ring is-dashed' } });
    svg.createSvg('circle', { attr: { cx: '60', cy: '60', r: '50', class: 'vo-star-ring' } });
    svg.createSvg('g', { cls: 'vo-star-orbit' }).createSvg('circle', { attr: { cx: '92', cy: '60', r: '4', class: 'vo-star-planet' } });
    // An SVG element takes its classes one by one (a space in one name throws).
    svg.createSvg('g', { cls: ['vo-star-orbit', 'is-slow'] }).createSvg('circle', { attr: { cx: '10', cy: '60', r: '3', class: 'vo-star-moon' } });

    const main = box.createDiv({ cls: 'vo-star-main' });
    const versions = this.from && this.to ? `${this.from} → ${this.to}` : (this.to ?? '');
    main.createDiv({ cls: 'vo-star-hd', text: versions ? `ORBIT LOG · ${versions}` : 'ORBIT LOG' });
    main.createDiv({ cls: 'vo-star-title', text: tx.title.replace('{name}', this.name) });
    const dl = main.createEl('dl', { cls: 'vo-star-log' });
    const yours = this.show.star ? { k: 'YOUR STAR', v: 'PENDING', cls: 'is-pending' } : { k: 'YOUR STAR', v: 'RECEIVED' };
    for (const row of [...LOG, yours]) {
      const line = dl.createDiv();
      line.createEl('dt', { text: row.k });
      line.createEl('dd', { text: row.v, cls: row.cls });
    }
    main.createEl('p', { cls: 'vo-star-body', text: this.show.star ? tx.body : tx.thanks });
    const buttons = main.createDiv({ cls: 'vo-star-row' });
    const go = (text: string, main: boolean, press: () => void) => {
      const b = buttons.createEl('button', { cls: main ? 'vo-star-btn is-cta' : 'vo-star-btn', text });
      b.addEventListener('click', () => { press(); this.close(); });
      if (main) b.focus();
    };
    if (this.show.star) go(`★ ${tx.star}`, true, () => { this.onStar(); window.open(this.url); });
    if (this.show.coffee) go(tx.coffee, !this.show.star, () => { window.open(COFFEE_URL); });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

/**
 * Show the request if an update armed it. Call it when the plugin's own view
 * opens. `save` stores the new state; the request is marked shown before it opens.
 */
export function maybeAskForStar(app: App, opts: {
  state: StarState | undefined;
  save: (next: StarState) => void | Promise<void>;
  name: string;
  url: string;
  language: string;
  /** A supporter's code was entered. */
  supporter: boolean;
}): void {
  const s = opts.state;
  if (!s || !s.pending) return;
  // A supporter already did their part: nobody asks them for a coffee, and the star is asked once.
  if (opts.supporter && (s.starred || s.asked)) return;
  // Views restored with the workspace (or loaded late in a sidebar) open without
  // anyone asking for them: that would make this a start-up pop-up. Only a view
  // the person just opened or picked, with a click or a key, gets the request.
  if (!app.workspace.layoutReady || !byPerson()) return;
  const shown: StarState = { ...s, pending: false, asked: true };
  void opts.save(shown);
  const onStar = () => { void opts.save({ ...shown, starred: true }); };
  // Let the view draw first, so the request does not cover an empty pane.
  window.setTimeout(() => new StarModal(app, opts.name, opts.url, langOf(opts.language), s.from, s.seen,
    { star: !s.starred, coffee: !opts.supporter }, onStar).open(), 900);
}

/**
 * Also ask when the person switches to one of the plugin's views that was
 * already open (restored at start-up, or sitting in a sidebar).
 */
export function askWhenPicked(plugin: Plugin, isOurs: (leaf: WorkspaceLeaf) => boolean, ask: () => void): void {
  plugin.registerEvent(plugin.app.workspace.on('active-leaf-change', leaf => {
    if (leaf && plugin.app.workspace.layoutReady && isOurs(leaf)) ask();
  }));
}
