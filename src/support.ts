import { App, Modal } from 'obsidian';
import { LOOK_PICS } from './look-pics';

/* ---- the thank-you for supporters ------------------------------------------
   Someone who supports the plugin once gets a code, and the code opens the
   other skies and suns in the full view and the floating orrery's skins.
   Everything that was free before them stays free.

   Only the code's fingerprint (SHA-256) is here; the code itself is not in the
   repository. It is checked on this computer and nothing is sent anywhere. The
   support page opens in the browser, and only when its button is pressed.

   The code is the same one Vault Pet takes, so supporting either opens both.
   It is one code for everybody and may get about. To change it, put a new
   fingerprint here and release: whoever has entered one already stays open. */
const HASHES: readonly string[] = ['4e8687b0d5ac009fb137d0f53adb3b1c020da20c8d6f2e32c43f296dc7be9212'];
export const SUPPORT_PAGE = 'https://buymeacoffee.com/elliottpark';

/** Lower case, spaces and dashes all read as the same code. */
export const cleanCode = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 64);

export async function codeOk(input: string, hashes: readonly string[] = HASHES): Promise<boolean> {
  const code = cleanCode(input);
  if (!code) return false;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return hashes.includes([...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join(''));
}

type Lang = 'ko' | 'en' | 'ja' | 'zh';
type Word = 'title' | 'body' | 'page' | 'have' | 'place' | 'open' | 'note' | 'wrong' | 'thanks' | 'pick' | 'wear';
const TEXT: Record<Lang, Record<Word, string> & { names: readonly string[] }> = {
  ko: {
    title: '내 볼트에 다른 하늘을',
    body: 'Buy Me a Coffee에서 3달러부터 한 번 후원하면 코드를 받습니다. 하늘 9개, 태양 9개, 플로팅 스킨 6개가 열립니다. 다른 기능은 모두 그대로 무료입니다.',
    page: '후원 페이지 열기', have: '받은 코드가 있다면', place: '후원자 코드', open: '열기',
    note: 'Vault Pet 코드도 쓸 수 있습니다. 코드는 이 기기 안에서만 확인합니다.',
    wrong: '맞지 않는 코드입니다. 받은 코드를 다시 확인해 주세요.',
    thanks: '고맙습니다. 모두 열렸습니다', pick: '먼저 이 셋 중 하나로 시작해 보세요.', wear: '이 하늘로 시작하기',
    names: ['나선 은하와 블랙홀', '장미 성운과 푸른 거성', '수묵 은하와 개기일식'],
  },
  en: {
    title: 'Another sky for your vault',
    body: 'Support once on Buy Me a Coffee, from $3, and you get a code. It opens nine skies, nine suns and six skins for the floating orrery. Everything else stays free.',
    page: 'Open the support page', have: 'If you have a code', place: 'Supporter code', open: 'Open',
    note: 'A Vault Pet code works too. It is checked on this device only.',
    wrong: 'That code does not match. Please check the one you received.',
    thanks: 'Thank you. Everything is open', pick: 'Pick one of these to start with.', wear: 'Start with this sky',
    names: ['Spiral and black hole', 'Rose and blue giant', 'Ink and eclipse'],
  },
  ja: {
    title: 'あなたの保管庫に、別の空を',
    body: 'Buy Me a Coffee で一度、3ドルからご支援いただくとコードが届きます。空9種、太陽9種、フローティングのスキン6種が開きます。ほかの機能はすべて無料のままです。',
    page: '支援ページを開く', have: 'コードをお持ちの方', place: '支援者コード', open: '開く',
    note: 'Vault Pet のコードも使えます。確認はこの端末の中だけで行います。',
    wrong: 'コードが一致しません。届いたコードをもう一度ご確認ください。',
    thanks: 'ありがとうございます。すべて開きました', pick: 'まずはこの3つから選んでみてください。', wear: 'この空で始める',
    names: ['渦巻銀河とブラックホール', 'バラ星雲と青色巨星', '水墨の銀河と皆既日食'],
  },
  zh: {
    title: '为你的仓库换一片天空',
    body: '在 Buy Me a Coffee 上支持一次（3 美元起）即可收到代码，开启 9 种天空、9 种太阳和 6 种悬浮外观。其他功能一律保持免费。',
    page: '打开支持页面', have: '已有代码', place: '支持者代码', open: '开启',
    note: 'Vault Pet 的代码同样有效。代码只在本设备上核对。',
    wrong: '代码不匹配，请再核对一下收到的代码。',
    thanks: '谢谢您，已全部开启', pick: '先从这三种里选一种开始吧。', wear: '用这片天空开始',
    names: ['旋涡星系与黑洞', '玫瑰星云与蓝巨星', '水墨银河与日全食'],
  },
};

/** Where a code is entered, and where the thanks are said. `unlock` runs once,
    when the code is right; `wear` puts a sky and a sun on in the full view. */
export class SupportModal extends Modal {
  constructor(app: App, private lang: Lang, private unlocked: boolean,
              private unlock: () => void, private wear: (sky: string, sun: string) => void) { super(app); }

  private photos: HTMLElement | null = null;
  private imgs: HTMLImageElement[] = [];

  onOpen(): void {
    this.modalEl.addClass('vo-support');
    this.modalEl.lang = this.lang;                // where a line may break differs
    const photos = this.photos = createDiv({ cls: 'vo-support-photos' });
    this.modalEl.prepend(photos);
    this.imgs = LOOK_PICS.map((p, i) => {
      const im = photos.createEl('img', { attr: { src: p.src, alt: '' } });
      im.style.animationDelay = `${i * 5 - 1}s`;
      return im;
    });
    if (this.unlocked) this.thank(); else this.ask();
  }

  private ask() {
    const tx = TEXT[this.lang], box = this.contentEl;
    this.titleEl.setText(tx.title);
    box.createEl('p', { text: tx.body });
    box.createEl('button', { cls: 'vo-support-main', text: tx.page })
      .addEventListener('click', () => { window.open(SUPPORT_PAGE); });
    const form = box.createEl('form');
    const label = form.createEl('label', { text: tx.have });
    const row = form.createDiv({ cls: 'vo-support-row' });
    const input = row.createEl('input', { type: 'text', placeholder: tx.place,
      attr: { id: 'vo-support-code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-describedby': 'vo-support-note' } });
    label.htmlFor = input.id;
    row.createEl('button', { text: tx.open, type: 'submit' });
    /* one line, for the small print and for a code that does not match, so
       the window keeps its height when it has something to say */
    const note = form.createDiv({ cls: 'vo-support-note', text: tx.note, attr: { id: 'vo-support-note', 'aria-live': 'polite' } });
    const say = (wrong: boolean) => {
      note.toggleClass('is-wrong', wrong); note.setText(wrong ? tx.wrong : tx.note);
      input.setAttr('aria-invalid', String(wrong));
    };
    input.addEventListener('input', () => { if (note.hasClass('is-wrong')) say(false); });
    form.addEventListener('submit', e => {
      e.preventDefault();
      void codeOk(input.value).then(ok => {
        if (this.unlocked) return;
        if (!ok) { say(true); input.focus(); input.select(); return; }
        this.unlocked = true;
        this.unlock();
        this.thank();
      });
    });
  }

  private thank() {
    const tx = TEXT[this.lang], box = this.contentEl;
    box.empty();
    this.titleEl.setText(tx.thanks);
    this.modalEl.addClass('is-open');
    box.createEl('p', { text: tx.pick });
    const row = box.createDiv({ cls: 'vo-support-picks', attr: { role: 'group' } });
    let at = 0;
    const picks = tx.names.map((name, i) => {
      const b = row.createEl('button');
      b.createEl('img', { attr: { src: LOOK_PICS[i].src, alt: '' } });
      b.createSpan({ text: name });
      b.addEventListener('click', () => { show(i); });
      return b;
    });
    const show = (n: number) => {
      at = n;
      picks.forEach((b, i) => { b.toggleClass('is-on', i === n); b.setAttr('aria-pressed', String(i === n)); });
      this.imgs.forEach((im, i) => { im.toggleClass('is-on', i === n); });
    };
    show(0);
    const go = box.createEl('button', { cls: 'vo-support-main', text: tx.wear });
    go.addEventListener('click', () => { this.close(); this.wear(LOOK_PICS[at].sky, LOOK_PICS[at].sun); });
    go.focus();
  }

  onClose(): void { this.contentEl.empty(); this.photos?.remove(); this.photos = null; }
}
