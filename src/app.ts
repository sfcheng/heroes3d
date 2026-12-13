import type { BattleResult, BattleSetup } from './game/combat';
import { Game, type NewGameOpts } from './game/game';
import type { PathStep } from './game/path';
import { dateOf } from './game/rules';
import type { GameState, Hero, Town } from './game/types';
import { AdventureView } from './render/adventureView';
import { CombatScreen } from './render/combatScreen';
import { Engine } from './render/engine';
import { sfx } from './ui/audio';
import { message, modalOpen } from './ui/dom';
import { chestDialog, openHeroScreen } from './ui/heroScreen';
import { levelUpDialog } from './ui/levelUp';
import { describeTile, Hud } from './ui/hud';
import { showGameMenu, showMainMenu } from './ui/menu';
import { openTownScreen } from './ui/townScreen';
import { openSpellbook } from './ui/spellbook';
import { exchangeDialog } from './ui/exchange';

const SAVE_KEY = 'hero3d-save-v1';

/** Glues the game rules to the 3D views and the interface. */
export class App {
  engine: Engine;
  game!: Game;
  adv!: AdventureView;
  hud: Hud;
  /** True while a move, a battle or the enemy turn is being played out. */
  busy = false;
  private inTown = false;
  private sel: number | null = null;
  private planned: PathStep[] | null = null;
  private dests = new Map<number, { x: number; y: number; friendId?: number }>();
  private combatSpeed = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas);
    this.engine.inputEnabled = () => !modalOpen() && !this.inTown;
    this.hud = new Hud(this);
    showMainMenu(this);
  }

  // ---------- game lifecycle ----------

  newGame(o: NewGameOpts) {
    this.start(Game.create(o));
    this.hud.log(this.game.state.map.name ?? 'Your quest begins.');
  }

  hasSave() {
    return !!localStorage.getItem(SAVE_KEY);
  }

  loadGame(): boolean {
    try {
      const state = JSON.parse(localStorage.getItem(SAVE_KEY)!) as GameState;
      if (!state || state.version !== 1) return false;
      this.start(new Game(state));
      this.hud.log('Game loaded.');
      return true;
    } catch {
      return false;
    }
  }

  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.game.state));
    } catch {
      this.hud.log('Could not save the game.');
    }
  }

  quitToTitle() {
    this.busy = true; // ignore game input until a new game starts
    this.hud.show(false);
    this.engine.setView(null);
    this.engine.renderer.clear();
    showMainMenu(this);
  }

  private start(game: Game) {
    this.game = game;
    this.hud.resetCampaign();
    this.adv = new AdventureView(this.engine, game);
    this.adv.onTileClick = (x, y) => this.tileClick(x, y);
    this.adv.onTileHover = (x, y, e) =>
      this.hud.tooltip(x < 0 || this.busy || this.inTown ? null : describeTile(this, x, y), e.clientX, e.clientY);
    this.adv.onKeyDown = (e) => this.key(e);
    this.sel = null;
    this.planned = null;
    this.dests.clear();
    this.busy = false;
    this.inTown = false;

    game.hooks = {
      heroStep: (h, fx, fy, tx, ty) => {
        if (h.owner === 0) sfx('step');
        return this.adv.animateStep(h, fx, fy, tx, ty);
      },
      battle: (setup) => this.runBattle(setup),
      chest: (hero, gold, xp) => chestDialog(hero, gold, xp),
      levelUp: (hero, lu) => levelUpDialog(hero, lu),
      message: (title, text) => message(title, text),
      toast: (text, x, y) => {
        sfx('pickup');
        this.hud.log(text);
        if (x !== undefined && y !== undefined) this.adv.toast(text, x, y);
      },
      townVisit: (_hero, town) => this.openTown(town),
      meetHero: (hero, friend) => exchangeDialog(hero, friend),
      enemyTurn: (player) => this.hud.banner(`${player.name} is moving…`),
      changed: () => this.refresh(),
    };

    this.engine.setView(this.adv);
    this.hud.show(true);
    const hero = game.heroesOf(0)[0] ?? null;
    const town = game.townsOf(0)[0];
    if (hero) this.select(hero, true);
    else if (town) this.adv.focus(town.x, town.y, true);
    this.refresh();
  }

  // ---------- selection ----------

  get hero(): Hero | null {
    return this.game?.state.heroes.find((h) => h.id === this.sel && h.owner === 0) ?? null;
  }

  hasPlan() {
    return !!this.planned && this.planned.length > 0;
  }

  select(hero: Hero | null, instant = false) {
    this.sel = hero ? hero.id : null;
    this.adv.selectedHero = this.sel;
    if (hero) this.adv.focus(hero.x, hero.y, instant);
    this.replan();
    this.refresh();
  }

  nextHero() {
    const list = this.game.heroesOf(0);
    if (!list.length) return;
    const i = list.findIndex((h) => h.id === this.sel);
    this.select(list[(i + 1) % list.length]);
  }

  /** Recomputes the route of the selected hero to its remembered destination. */
  private replan() {
    const hero = this.hero;
    this.planned = null;
    if (hero) {
      const d = this.dests.get(hero.id);
      const target = d?.friendId === undefined ? d : this.game.heroesOf(hero.owner).find((h) => h.id === d.friendId);
      if (target && !(target.x === hero.x && target.y === hero.y)) this.planned = this.game.path(hero, target.x, target.y);
      if (!this.planned) this.dests.delete(hero.id);
    }
    this.adv.showPath(this.planned, hero ? hero.move : 0);
  }

  refresh() {
    if (!this.game) return;
    if (this.sel !== null && !this.hero) this.sel = null;
    this.adv.selectedHero = this.sel;
    this.adv.sync();
    this.hud.update();
  }

  // ---------- input ----------

  private tileClick(x: number, y: number) {
    if (this.busy || this.inTown) return;
    const g = this.game;
    const hero = this.hero;
    const there = g.heroAt(x, y);
    if (there && there.owner === 0 && (!hero || there === hero)) {
      if (there === hero) this.openHero(there);
      else this.select(there);
      return;
    }
    const friend = there?.owner === 0 ? there : undefined;
    const town = friend ? undefined : g.townCovering(x, y);
    const onGate = !!town && town.x === x && town.y === y;
    if (town && town.owner === 0 && (!onGate || !hero)) {
      this.openTown(town);
      return;
    }
    if (!hero) return;
    const tx = town ? town.x : x, ty = town ? town.y : y;
    const last = this.planned?.[this.planned.length - 1];
    if (last && last.x === tx && last.y === ty) {
      this.moveSelected();
      return;
    }
    const path = g.path(hero, tx, ty);
    if (path) this.dests.set(hero.id, { x: tx, y: ty, friendId: friend?.id });
    else {
      this.dests.delete(hero.id);
      if (friend) this.hud.log(`No route to ${friend.name}.`);
    }
    this.planned = path;
    if (friend && path?.length === 1) {
      this.moveSelected();
      return;
    }
    this.adv.showPath(path, hero.move);
    sfx('click');
    this.hud.update();
  }

  private key(e: KeyboardEvent) {
    if (this.busy || this.inTown || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    switch (e.code) {
      case 'KeyM':
      case 'Space': e.preventDefault(); this.moveSelected(); break;
      case 'KeyE':
      case 'Enter': this.endTurn(); break;
      case 'KeyN': case 'Tab': e.preventDefault(); this.nextHero(); break;
      case 'KeyH': if (this.hero) this.openHero(this.hero); break;
      case 'KeyS': if (this.hero) openSpellbook(this.hero); break;
      case 'KeyT': {
        const t = this.game.townsOf(0)[0];
        if (t) this.openTown(t);
        break;
      }
      case 'KeyC': if (this.hero) this.adv.focus(this.hero.x, this.hero.y); break;
      case 'Escape': this.openMenu(); break;
    }
  }

  // ---------- actions ----------

  async moveSelected() {
    const hero = this.hero;
    if (this.busy || !hero || !this.planned?.length) return;
    this.busy = true;
    const path = this.planned;
    // A destination that can be reached today is forgotten once the hero sets off;
    // longer journeys are remembered and continued on the following days.
    if (path[path.length - 1].total <= hero.move + 0.5) this.dests.delete(hero.id);
    this.planned = null;
    this.adv.showPath(null, 0);
    this.hud.tooltip(null, 0, 0);
    this.hud.update();
    try {
      await this.game.moveHero(hero, path);
    } finally {
      this.busy = false;
    }
    await this.afterAction();
  }

  private async afterAction() {
    if (await this.checkOver()) return;
    if (!this.hero) this.select(this.game.heroesOf(0)[0] ?? null);
    this.replan();
    this.refresh();
  }

  async endTurn() {
    if (this.busy || this.inTown) return;
    this.busy = true;
    this.planned = null;
    this.adv.showPath(null, 0);
    this.hud.update();
    sfx('turn');
    try {
      await this.game.endTurn();
    } finally {
      this.busy = false;
      this.hud.banner(null);
    }
    if (await this.checkOver()) return;
    this.save();
    const d = dateOf(this.game.state.day);
    this.hud.log(`Month ${d.month}, week ${d.week}, day ${d.day} dawns.`);
    if (d.day === 1) {
      await message('A new week begins', 'Creature dwellings have been replenished, and wandering creatures have grown in number.');
    }
    this.select(this.hero ?? this.game.heroesOf(0)[0] ?? null);
  }

  private async checkOver(): Promise<boolean> {
    const w = this.game.state.winner;
    if (w === null) return false;
    this.refresh();
    sfx(w === 0 ? 'win' : 'lose');
    await message(
      w === 0 ? 'Victory!' : 'Defeat',
      w === 0
        ? `The enemy has been driven from the land after ${this.game.state.day} days. The realm is yours.`
        : 'Your last stronghold has fallen. The realm belongs to the enemy.',
    );
    localStorage.removeItem(SAVE_KEY);
    this.quitToTitle();
    return true;
  }

  private async runBattle(setup: BattleSetup): Promise<BattleResult> {
    const humanSide = this.game.isHuman(setup.att.owner) ? 0 : 1;
    this.hud.banner(null);
    if (humanSide === 1) await message('Under attack!', `${setup.att.name} attacks ${setup.def.name}!`);
    this.hud.show(false);
    this.engine.speed = this.combatSpeed;
    const screen = new CombatScreen(this.engine, setup, this.game.state.rng, humanSide);
    const res = await screen.run();
    this.combatSpeed = this.engine.speed;
    this.engine.speed = 1;
    this.engine.setView(this.adv);
    this.hud.show(true);
    return res;
  }

  async openTown(town: Town) {
    if (this.inTown) return;
    this.inTown = true;
    this.hud.setMode('town');
    this.adv.showPath(null, 0);
    this.adv.beginOrbit(town);
    await openTownScreen(this, town);
    this.adv.endOrbit();
    this.inTown = false;
    this.hud.setMode('map');
    this.replan();
    this.refresh();
  }

  async openHero(hero: Hero) {
    await openHeroScreen(this, hero);
    this.replan();
  }

  openMenu() {
    if (!modalOpen()) showGameMenu(this);
  }
}
