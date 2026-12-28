/* Hand-written types for the generated engine.

   This sits beside engine.generated.js so TypeScript uses it instead of
   inferring from 7,000 lines of untyped JavaScript. The generated file is
   disposable; this is the contract it is held to, and a drift between the two
   surfaces as a compile error, which is the point of writing it out.

   The engine's source of truth is vault-orrery-v2.html. If a method changes
   there, change it here too. */

export declare const ENGINE_HTML: string;

/** Where the engine keeps its own preferences. The standalone page uses
    localStorage; inside a plugin the host supplies this instead, backed by
    Obsidian's plugin data. Both halves are synchronous because the engine
    reads its state while it is starting up — the host hydrates the store
    before handing it over, and writes back on its own schedule. */
export interface OrreryStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** A file for the engine to read. Duck-typed to match the browser's File, so
    the same engine takes a drag-and-drop in the standalone page and a TFile
    from the vault here. */
export interface OrreryFile {
  path: string;
  file: { text(): Promise<string> };
  /** What the host already knows about this file. Obsidian has resolved every
      link in the vault — through aliases, headings, block ids and embeds — and
      indexed the tags written in the body as well as in the front matter. The
      engine's own parser is a regular expression over the text and gets a
      worse answer, so where this is supplied it wins. Optional: the standalone
      page has no host and parses for itself. */
  meta?: OrreryFileMeta;
}

export interface OrreryFileMeta {
  /** Resolved outgoing links, as vault paths mapped to how many times this
      file refers to each. The shape of Obsidian's resolvedLinks[path]. */
  links?: Record<string, number>;
  /** How many of this file's links resolve to nothing. */
  broken?: number;
  /** What those links were reaching for, as written. A count says a note has
      three dead links and leaves the reader to go and find them; the names
      are the half of the fact that can be acted on. Capped by the host, since
      a note can in principle carry hundreds and nothing downstream lists more
      than a handful. */
  brokenNames?: string[];
  /** Tags, with or without the leading '#', body and front matter alike. */
  tags?: string[];
  /** The note's front matter as the host parsed it. Obsidian reads real YAML;
      the engine's own fallback reads one line at a time and gets a nested
      value or a quoted colon wrong, so where there is a host this wins. The
      engine drops the keys it already consumes — tags, date, sources — and
      whatever Obsidian adds for itself. */
  props?: Record<string, unknown>;
  /** When the file was last written, in epoch milliseconds. Distinct from the
      date the engine reads out of the note: that one says when the thing
      described happened, this one says when someone last touched the file.
      Absent in the standalone page, which has no file stats to read. */
  mtime?: number;
  /** When the file was created, in epoch milliseconds. Used only where a note
      carries no date of its own. */
  ctime?: number;
}

/** Which mode a host command switches on. The engine owns what each one does;
    this is only the list, so a host can offer them in its own palette. */
export type OrreryCommand =
  | 'search' | 'mindmap' | 'genesis'
  | 'ripple' | 'poster' | 'card' | 'layer' | 'grid' | 'sound' | 'reset' | 'hud'
  | 'open' | 'help';

/** What the host can do that a web page cannot. Every hook is optional, and an
    affordance whose hook is missing is not drawn at all rather than drawn and
    then inert. */
export interface OrreryHostHooks {
  /** Open this note in the editor. `path` is the vault path the host gave. */
  open?(path: string, opts: { newLeaf: boolean; newWindow: boolean }): void;
  /** Offer the host's own hover preview over an element the engine owns. */
  hover?(path: string, event: MouseEvent, el: HTMLElement): void;
  /** Draw one of the host's icons into an element the engine owns — the
      rail's buttons. `names` is the engine's first choice first, then older
      names for the same icon. True if one was drawn; false leaves the engine
      with its own text glyph. */
  icon?(el: HTMLElement, names: string[]): boolean;
  /** The sidebar mini and the floating orrery, switched from the deck's
      WIDGETS tab. Without it the tab is not drawn. */
  widgets?: OrreryWidgets;
  /** Where a supporter's code is entered. Without it the deck's LOOK tab is
      not drawn. */
  support?(): void;
  /** Photographs of the looks, as data addresses, for that button. */
  pics?: string[];
}

/** What the floating orrery can wear. */
export type OrrerySkin = 'base' | 'holo' | 'ink' | 'pixel' | 'jelly' | 'petal' | 'crystal';

export type OrreryFrame = 'close' | 'medium' | 'whole';
export interface OrreryWidgets {
  get(): { mini: boolean; float: boolean; frame: OrreryFrame };
  set(name: 'mini' | 'float', value: boolean): void;
  set(name: 'frame', value: OrreryFrame): void;
}

/** One knob as the floating orrery's panel draws it, in the knob's units. */
export interface OrreryKnob {
  k: string; label: string; min: number; max: number; step: number;
  def: number; value: number;
}

export interface OrreryApi {
  /** State of the run gate, for the diagnostics command. */
  debug(): { running: boolean; host: boolean; raf: number; hidden: boolean;
             frames: number; nodes: number };
  /** Declare that the vault is the host's, not the user's to pick. Drops the
      intro screen, the folder picker, the drop target and the clear button —
      all of which describe a choice that does not exist inside a plugin. Call
      before load(). */
  setHosted(on: boolean): void;
  /** On-screen or not. False suspends rendering, physics and audio. */
  setVisible(on: boolean): void;
  /** Obsidian's userIgnoreFilters, verbatim: path prefixes, or /regex/. */
  setIgnoreFilters(list: string[]): void;
  setLang(lang: 'ko' | 'en' | 'ja' | 'zh'): void;
  /** 0 means no ceiling. */
  setMaxNodes(n: number): void;
  /** Unlinked notes orbit their own folder's star instead of joining the
      year archives. A change rebuilds the vault already loaded. */
  setLooseInFolder(on: boolean): void;
  /** The engine applies its own exclusion and cap gates, so hand it
      everything and let one set of rules decide.

      `quiet` is a rebuild the user did not ask for — a note saved while the
      view is open. It keeps the camera where it is, restores the selection by
      path, and shows neither the loading curtain nor the summary. */
  load(files: OrreryFile[], vaultName?: string,
       opts?: { quiet?: boolean }): Promise<void>;
  /** Hand the engine the things only a host can do. */
  setHostHooks(hooks: OrreryHostHooks): void;
  /** Put the camera on the note at this path. False if that note is not in
      the cosmos on screen — excluded, or past the node ceiling. `fly`
      arrives over a couple of seconds instead of cutting. */
  revealPath(path: string, opts?: { select?: boolean; fly?: boolean }): boolean;
  /** The note being edited, marked in the sky while the camera goes
      elsewhere. Empty string clears it. */
  setActivePath(path: string): void;
  /** True while a vault is being read. */
  busy(): boolean;
  commands(): OrreryCommand[];
  /** Run one. False if the engine does not have a command by that name. */
  command(name: OrreryCommand): boolean;
  /** The full view's saved knobs (the JSON it keeps under `orrery2.set`),
      applied live. For the floating orrery, which follows the deck without
      being rebuilt; the sky and the grain stay off there whatever it says. */
  applySettings(json: string): void;
  /** Floating only: how much of the fitted vault the frame holds. Smaller
      is closer. Reframes from home. */
  setFrame(fit: number): void;
  /** Floating only: the hub's disc on screen, in normalised device
      coordinates (-1..1, y up). Null when there is no sun to point at. */
  sunAt(): { x: number; y: number; r: number } | null;
  /** Ranges, defaults and current values of these knobs. Unknown keys are
      left out. */
  knobs(keys: string[]): OrreryKnob[];
  /** A knob value as the deck would print it. */
  knobText(k: string, v: number): string;
  /** The link layer: every link, or none. */
  setLinks(on: boolean): void;
  /** Whether the supporters' skies and suns are open. Closed, they can still
      be tried from the LOOK tab for a few seconds. */
  setUnlocked(on: boolean): void;
  /** Wear this sky and this sun in the full view, once they are open. */
  setLook(sky: string, sun: string): void;
  /** Floating only: what it wears. */
  setSkin(skin: OrrerySkin): void;
  /** Floating only: whether the page underneath is a light one. */
  setLight(on: boolean): void;
  /** Re-read the widgets' state into the WIDGETS tab. */
  syncWidgets(): void;
  /** Re-measure against the container. Call when the leaf changes size. */
  resize(): void;
  destroy(): void;
  readonly root: HTMLElement;
}

/** Decided at creation, because the engine reads it before anything else. */
export interface OrreryBoot {
  /** The sidebar's mini orrery: no panels, no keys, no events, no sound,
      the light effects off and the frame rate paced to twenty. */
  mini?: boolean;
  /** The floating orrery: a mini with a transparent canvas, no sky, and the
      reader's own light settings. Implies `mini`. */
  float?: boolean;
  /** Floating only: the starting frame, as for setFrame(). */
  fit?: number;
  /** As setUnlocked(), so the first sky painted is the one chosen. */
  unlocked?: boolean;
  /** Floating only: as setSkin() and setLight(). */
  skin?: OrrerySkin;
  light?: boolean;
}

export declare function createOrrery(root: HTMLElement, store?: OrreryStore,
                                     boot?: OrreryBoot): OrreryApi;
