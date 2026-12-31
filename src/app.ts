import { Combat, type BattleResult, type BattleSetup } from './game/combat';
import { Game, type NewGameOpts } from './game/game';
import type { PathStep } from './game/path';
import { BOAT_COST, canAfford, dateOf } from './game/rules';
import type { Hero, Town } from './game/types';
import { levelAt, pairedY, T_STAIRS, T_WATER, T_PORT } from './game/types';
import { decodeSave, encodeSave, latestSave, writeAutosave, type Destination } from './game/saves';
import { AdventureView } from './render/adventureView';
import { CombatScreen } from './render/combatScreen';
import { Engine } from './render/engine';
import { finishStride, prepareSounds, setAmbience, stopTravel, travelSound, sfx } from './ui/audio';
import { surroundings } from './game/soundscape';
import { visitSite } from './ui/adventureSites';
import { costHtml, dialog, hex, message, modalOpen } from './ui/dom';
import { chestDialog, spoilsDialog, openHeroScreen } from './ui/heroScreen';
import { showArtifact } from './ui/artifacts';
import { worn } from './game/relics';
import { inspectOnHold } from './ui/dialog';
import { mapAction, mapCursors } from './ui/adventureCursors';
import boatIcon from './art/boat.webp';
import { levelUpDialog } from './ui/levelUp';
import { Hud } from './ui/hud';
import { openJournal } from './ui/journal';
import { atlas } from './ui/atlas';
import { showMainMenu } from './ui/title';
import { showGameMenu } from './ui/menu';
import { showControls } from './ui/guide';
import { openTownScreen } from './ui/townScreen';
import { openSpellbook } from './ui/spellbook';
import { castTravel, travelTargets } from './game/travelMagic';
import { chooseLanding } from './ui/travelMagic';
import type { SpellDef } from './data/spells';
import { exchangeDialog } from './ui/exchange';
import { battleBriefing } from './ui/battleBriefing';
import { kingdom, weekReport } from './ui/kingdom';
import { epilogue } from './ui/epilogue';
import { battleSpeed, rivalMovement } from './core/preferences';

/** Glues the game rules to the 3D views and the interface. */
export class App {
  engine: Engine;
  game!: Game;
  private mapView?: AdventureView;
  get adv() { return this.mapView!; }
  hud: Hud;
  /** True while a move, a battle or the enemy turn is being played out. */
  busy = false;
  private inTown = false;
  private replayControl?: AbortController;
  private travelSignal?: AbortSignal;
  private sailingRoute?: { path: PathStep[]; today: number; next: number };
  private sel: number | null = null;
  private planned: PathStep[] | null = null;
  private dests = new Map<number, Destination>();

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas);
    this.engine.inputEnabled = () => !modalOpen() && !this.inTown;
    this.engine.covered = modalOpen;
    this.hud = new Hud(this);
  }

  // ---------- game lifecycle ----------

  newGame(o: NewGameOpts) {
    this.start(Game.create(o));
    this.hud.log(this.game.state.map.name ?? 'Your quest begins.');
    if (this.game.state.map.levels) this.hud.log('⚓ Build at a harbor · Land on clear shores');
    if (this.game.state.map.levels === 2) this.hud.log('Violet arches connect both layers. U switches the view.');
  }

  loadGame(raw?: string): boolean {
    try {
      const saved = raw === undefined ? latestSave(localStorage) : decodeSave(raw);
      if (!saved) return false;
      const game = new Game(saved.state);
      // Heroes already at a guild in an older campaign need not leave and re-enter.
      for (const town of saved.state.towns) {
        for (const hero of [game.visitingHero(town), game.townHero(town)]) {
          if (hero) game.learnSpells(hero, town);
        }
      }
      this.start(game, saved.selected, saved.destinations);
      this.hud.log('recovered' in saved && saved.recovered ? 'Recovered an earlier autosave.' : 'Game loaded.');
      return true;
    } catch {
      return false;
    }
  }

  snapshot() {
    return encodeSave(this.game.state, this.sel, this.dests);
  }

  save(): boolean {
    try {
      writeAutosave(localStorage, this.snapshot());
      return true;
    } catch {
      this.hud.log('Autosave failed. Download a file from Save game.');
      return false;
    }
  }

  quitToTitle() {
    setAmbience();
    stopTravel();
    this.busy = true; // ignore game input until a new game starts
    this.engine.canvas.style.cursor = 'default';
    this.hud.show(false);
    this.engine.setView(null);
    this.mapView?.dispose();
    this.mapView = undefined;
    this.engine.renderer.renderLists.dispose();
    this.engine.renderer.clear();
    showMainMenu(async()=>this);
  }

  private start(game: Game, selected: number | null = null, destinations = new Map<number, Destination>()) {
    prepareSounds(game.state.map.levels ? 'voyage' : 'land');
    const view = new AdventureView(this.engine, game);
    this.mapView?.dispose();
    this.game = game;
    this.hud.resetCampaign();
    this.mapView = view;
    this.adv.onTileClick = (x, y, e) => {
      if (this.busy || this.inTown) return;
      if (e.button === 2) inspectOnHold(e, () => this.hud.inspect(x, y));
      else this.tileClick(x, y);
    };
    this.adv.onTileHover = (x, y) => {
      const active = x >= 0 && !this.busy && !this.inTown;
      const action = active ? mapAction(game, x, y) : 'none';
      this.engine.canvas.style.cursor = mapCursors[action].css;
    };
    this.adv.onKeyDown = (e) => this.key(e);
    this.sel = null;
    this.planned = null;
    this.dests = destinations;
    this.busy = false;
    this.inTown = false;

    game.hooks = {
      visitSite: (hero,site) => visitSite(this,hero,site),
      heroStep: async (h, fx, fy, tx, ty, door) => {
        if (door) {
          if (h.owner===0) {
            stopTravel();
            sfx('dimension', { pitch: 0.78, pan: -0.36, endPan: 0.36, travel: .55 });
            this.hud.log('Dimension Door');
          }
          await this.adv.crossDoor(h,tx,ty);
          this.listen();
          return;
        }
        if (h.owner !== 0) {
          const pace = rivalMovement.get();
          return this.adv.animateStep(h, fx, fy, tx, ty, pace === 'Instant' ? 0 : pace === 'Fast' ? 0.4 : 1);
        }
        const map = game.state.map;
        const terrain=map.terrain[ty*map.w+tx];
        const route = this.sailingRoute;
        if (route && terrain === T_WATER) {
          const index = route.path.findIndex((step, i) => i >= route.next && step.x === tx && step.y === ty);
          if (index >= 0) {
            route.next = index + 1;
            // Keep the marker for the tile being entered off the ship's deck.
            this.adv.showPath(route.path.slice(route.next), Math.max(0, route.today - route.next));
          }
        } else if (route && map.terrain[fy*map.w+fx] === T_WATER) {
          this.adv.showPath(null, 0);
        }
        this.listen();
        if (levelAt(map,fy)!==levelAt(map,ty)) {
          sfx('haste');
          this.hud.log(ty>=map.w ? 'Underground' : 'Surface');
        } else if (terrain===T_WATER) {
          travelSound(terrain);
          if(map.terrain[fy*map.w+fx]!==T_WATER) this.hud.log('⚓ Under sail · Land on a clear shore');
        } else if (map.terrain[fy*map.w+fx]===T_WATER) {
          stopTravel();
          sfx('moor');
          this.hud.log('⚓ Boat moored');
        } else if (terrain===T_PORT) {
          stopTravel();
          this.hud.log(game.boatAtDock(tx,ty) ? '⚓ Boat ready' : '⚓ Harbor');
        } else travelSound(terrain);
        try {
          await this.adv.animateStep(h, fx, fy, tx, ty);
        } finally {
          finishStride();
        }
      },
      battle: (setup) => this.runBattle(setup),
      confirmBoat: async hero => {
        const res = game.state.players[hero.owner].res;
        const ready = canAfford(res, BOAT_COST);
        const build = await dialog<boolean>({
          title: 'Build a boat',
          body: `<div class="boat-order"><img src="${boatIcon}" alt="">
            <div>${costHtml(BOAT_COST, res)}</div>
            ${ready ? '' : '<small class="err">Not enough resources</small>'}</div>`,
          buttons: ready ? [{label:'Cancel',value:false}, {label:'Build',value:true,primary:true}]
            : [{label:'Close',value:false,primary:true}],
          escape: false,
        });
        if (build) sfx('build');
        return build;
      },
      chest: (hero, gold, xp) => chestDialog(hero, gold, xp),
      spoils: spoilsDialog,
      artifactFound: (hero, id) => {
        sfx('artifact');
        const gear=worn(hero);
        return showArtifact(id,hero.name,gear,gear.includes(id) && hero.artifacts.indexOf(id)===hero.artifacts.length-1);
      },
      levelUp: (hero, lu) => levelUpDialog(hero, lu),
      message: (title, text) => message(title, text),
      toast: (text, x, y, cue = 'pickup') => {
        if (cue === 'levelUp') {
          sfx('experience', { gain: 0.76 });
          sfx('levelUp', { delay: 0.32 });
        } else sfx(cue);
        this.hud.log(text);
        if (x !== undefined && y !== undefined) this.adv.toast(text, x, y);
      },
      townVisit: async (_hero, town) => {
        if (!this.travelSignal?.aborted) await this.openTown(town);
      },
      meetHero: (hero, friend) => exchangeDialog(hero, friend),
      enemyTurn: async (player) => {
        setAmbience();
        this.hud.banner(`${player.name} is moving…`);
        // Let the browser paint and process input between rival planners,
        // even when every route on a large map is outside the player's view.
        if (!document.hidden) await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
      },
      changed: () => this.refresh(),
    };

    this.showMap();
    this.hud.show(true);
    const heroes = game.activeHeroesOf(0);
    const hero = heroes.find(h => h.id === selected) ?? heroes[0] ?? null;
    const town = game.townsOf(0)[0];
    if (hero) this.select(hero, true);
    else if (town) this.adv.focus(town.x, town.y - 1.5, true);
    this.refresh();
  }

  // ---------- selection ----------

  get hero(): Hero | null {
    return this.game?.state.heroes.find((h) => h.id === this.sel && h.owner === 0 && h.stationedAt === undefined) ?? null;
  }

  get route() {
    const path = this.planned, hero = this.hero;
    if (!hero || !path?.length) return null;
    const map=this.game.state.map;
    const target = path[path.length-1], goal = this.dests.get(hero.id);
    return { ...this.game.journey(hero, path), target,
      intermediate: !!goal && goal.friendId===undefined && !target.door && (goal.x!==target.x || goal.y!==target.y),
      portal:path.some(t=>t.door),
      sailing: path.some(t=>map.terrain[t.y*map.w+t.x]===T_WATER),
      crossing: path.some(t=>levelAt(map,t.y)!==levelAt(map,hero.y)) };
  }

  cancelRoute() {
    if (this.busy || !this.hero) return;
    this.dests.delete(this.hero.id);
    this.replan();
    this.hud.update();
  }

  select(hero: Hero | null, instant = false) {
    this.sel = hero ? hero.id : null;
    this.adv.selectedHero = this.sel;
    if (hero) this.adv.focus(hero.x, hero.y, instant);
    this.replan();
    this.refresh();
  }

  nextHero() {
    const list = this.game.activeHeroesOf(0);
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
      const target = d?.friendId === undefined ? d : this.game.activeHeroesOf(hero.owner).find((h) => h.id === d.friendId);
      if (target) {
        const site=this.game.objAt(target.x,target.y);
        if(site?.type==='door' && site.doorMode!=='exit' && d?.friendId===undefined)
          this.planned=this.game.doorPath(hero,site);
        else if(target.x!==hero.x || target.y!==hero.y) this.planned=this.game.adventurePath(hero,target.x,target.y);
      }
      if (!this.planned) this.dests.delete(hero.id);
    }
    this.adv.showPath(this.planned, this.route?.today ?? 0);
  }

  refresh() {
    if (!this.game) return;
    if (this.sel !== null && !this.hero) this.sel = null;
    this.adv.selectedHero = this.sel;
    this.adv.sync();
    this.listen();
    this.hud.update();
  }

  private listen() {
    if(this.inTown)return;
    const hero=this.hero, state=this.game.state;
    setAmbience(hero && !state.current && state.winner===null && this.engine.view===this.adv &&
      levelAt(state.map,hero.y)===this.adv.level ? surroundings(state,hero) : undefined);
  }

  // ---------- input ----------

  private showMap() {
    this.engine.setView(this.adv);
    this.engine.canvas.style.cursor = mapCursors.move.css;
  }

  toggleLevel() {
    const m=this.game.state.map;
    if (this.busy || this.inTown || m.levels!==2) return;
    const cam=this.adv.cam;
    this.adv.focus(cam.target.x-.5,pairedY(m,cam.target.z)-.5,true);
    this.listen();
    this.engine.canvas.style.cursor = mapCursors.move.css;
    this.adv.showPath(this.planned,this.route?.today ?? 0);
    this.hud.update();
  }

  locate(x:number,y:number) {
    this.adv.focus(x,y);
    this.listen();
    this.hud.update();
  }

  previewSite({x,y}: {x:number;y:number}) {
    if (this.busy || this.inTown) return;
    this.adv.focus(x,y);
    const hero = this.hero;
    if (hero) {
      const map = this.game.state.map, door = this.game.objAt(x,y);
      if (map.terrain[y*map.w+x]===T_STAIRS && levelAt(map,hero.y)===levelAt(map,y)) y=pairedY(map,y);
      const path = door?.type==='door' && door.doorMode!=='exit' ? this.game.doorPath(hero,door)
        : this.game.adventurePath(hero,x,y);
      if (path?.length) {
        this.dests.set(hero.id,{x,y});
        this.planned = path;
        this.adv.showPath(path,this.route?.today ?? 0);
      } else this.hud.log('No clear route. Previous destination kept.');
    }
    this.listen();
    this.hud.update();
  }

  private tileClick(x: number, y: number) {
    if (this.busy || this.inTown) return;
    const g = this.game;
    const hero = this.hero;
    const there = g.heroAt(x, y);
    const map=g.state.map;
    const site=g.objAt(x,y);
    if(hero && (!there||there===hero) && site?.type==='door' && site.doorMode!=='exit'){
      const saved=this.dests.get(hero.id);
      const path=g.doorPath(hero,site);
      if(!path){this.cancelRoute();this.hud.log('Passage blocked.');return;}
      this.planned=path;
      this.dests.set(hero.id,{x,y});
      if(saved?.x===x && saved.y===y){void this.moveSelected();return;}
      this.adv.showPath(path,this.route?.today??0);
      sfx('click');
      this.hud.update();
      return;
    }
    if (hero && hero === there && map.terrain[y*map.w+x] === T_PORT && !g.boatAtDock(x,y)) {
      if (g.berthBlocked(x,y)) this.hud.log('The berth is occupied.');
      else void g.requestBoat(hero);
      return;
    }
    if (hero && (!there || there===hero) && map.terrain[y*map.w+x]===T_STAIRS &&
        levelAt(map,hero.y)===levelAt(map,y)) {
      const exit=pairedY(map,y);
      if (g.heroAt(x,exit)?.owner===hero.owner) {
        this.hud.log('A friendly hero blocks the exit.');
        return;
      }
      const path=g.path(hero,x,exit);
      if (!path) { this.hud.log('No clear route to the passage.'); return; }
      this.dests.set(hero.id,{x,y:exit});
      this.planned=path;
      this.moveSelected();
      return;
    }
    const gate = g.townAt(x,y);
    if (gate?.owner === 0 && (!hero || hero === there)) {
      this.openTown(gate);
      return;
    }
    if (there && there.owner === 0 && (!hero || there === hero)) {
      if (there === hero) this.openHero(there);
      else this.select(there);
      return;
    }
    const friend = there?.owner === 0 ? there : undefined;
    // The walkable tiles beside the gate overlap the castle's visual footprint.
    // A hero on either flank is the target, regardless of allegiance.
    const town = there || g.objAt(x,y) ? undefined : g.townCovering(x, y);
    const onGate = !!town && town.x === x && town.y === y;
    if (town && town.owner === 0 && (!onGate || !hero)) {
      this.openTown(town);
      return;
    }
    if (!hero) return;
    const tx = town ? town.x : x, ty = town ? town.y : y;
    const last = this.planned?.[this.planned.length - 1];
    const goal = this.dests.get(hero.id);
    if (last && ((last.x === tx && last.y === ty) || (this.route?.intermediate && goal?.x===tx && goal.y===ty))) {
      this.moveSelected();
      return;
    }
    const path = g.adventurePath(hero, tx, ty);
    if (path) this.dests.set(hero.id, { x: tx, y: ty, friendId: friend?.id });
    else {
      this.dests.delete(hero.id);
      this.hud.log(friend ? `No route to ${friend.name}.` : 'No clear route.');
    }
    this.planned = path;
    if (((gate?.owner === 0 && !friend) || (friend && path?.length === 1)) && this.route?.today) {
      this.moveSelected();
      return;
    }
    this.adv.showPath(path, this.route?.today ?? 0);
    sfx('click');
    this.hud.update();
  }

  private key(e: KeyboardEvent) {
    if (e.defaultPrevented || e.isComposing || e.altKey) return;
    if (this.replayControl && e.code === 'Escape') {
      this.replayControl.abort();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS' && !e.shiftKey) {
      e.preventDefault();
      if (!e.repeat && !this.busy && !this.inTown && this.save()) this.hud.log('Game saved.');
      return;
    }
    if (e.repeat || ((e.code === 'Enter' || e.code === 'Space') && e.target instanceof HTMLElement &&
        e.target.closest('button, input, select, textarea, [role="button"]'))) return;
    if (this.busy || this.inTown || e.ctrlKey || e.metaKey) return;
    if (e.key === '?' || e.key === 'F1') {
      e.preventDefault();
      void showControls();
      return;
    }
    switch (e.code) {
      case 'KeyM':
      case 'Space': e.preventDefault(); this.moveSelected(); break;
      case 'KeyE':
      case 'Enter': e.preventDefault(); this.endTurn(); break;
      case 'KeyN': e.preventDefault(); this.nextHero(); break;
      case 'KeyH': if (this.hero) this.openHero(this.hero); break;
      case 'KeyB': this.mapBook(); break;
      case 'KeyK': kingdom(this); break;
      case 'KeyJ': void openJournal(this); break;
      case 'KeyG': void atlas(this); break;
      case 'Backspace': e.preventDefault(); this.cancelRoute(); break;
      case 'KeyT': {
        const t = this.game.townsOf(0)[0];
        if (t) this.openTown(t);
        break;
      }
      case 'KeyU': this.toggleLevel(); break;
      case 'KeyV': void this.replayEnemyMoves(); break;
      case 'KeyC': if (this.hero) this.select(this.hero); break;
      case 'Escape': this.openMenu(); break;
    }
  }

  // ---------- actions ----------

  mapBook() {
    const hero = this.hero;
    if (this.busy || this.inTown || !hero || modalOpen()) return;
    openSpellbook(hero, undefined, spell => void this.travelSpell(hero, spell));
  }

  private async travelSpell(hero: Hero, spell: SpellDef) {
    const targets = travelTargets(this.game, hero, spell.id);
    if (!targets.length) {
      const reason = spell.id === 'summonBoat' ? 'Stand on shore with free water nearby and an empty, discovered boat in range.'
        : spell.id === 'townPortal' ? 'You need a free friendly town gate and enough movement.'
        : spell.id === 'waterWalk' ? 'Stand on shore facing a clear, explored bank within walking range.'
        : 'No clear explored landing within range and remaining movement.';
      await message(spell.name, reason);
      return;
    }
    this.busy = true;
    this.adv.showPath(null, 0);
    this.hud.update();
    try {
      const target = await chooseLanding(this, hero, spell, targets);
      if (!target) return;
      const { x, y } = target;
      const start = { x: hero.x, y: hero.y };
      if (!castTravel(this.game, hero, spell.id, x, y)) return;
      this.dests.delete(hero.id);
      stopTravel();
      if (spell.id === 'summonBoat') {
        sfx('moor');
        this.adv.sync();
      } else if (spell.id === 'fly' || spell.id === 'waterWalk') {
        sfx(spell.id === 'fly' ? 'haste' : 'moor');
        await this.adv.magicCrossing(hero, start, spell.id === 'fly');
      } else {
        sfx('dimension');
        await this.adv.crossDoor(hero, x, y);
      }
      this.adv.toast(spell.name, x, y, hex(spell.color));
    } finally {
      this.busy = false;
      this.replan();
      this.refresh();
    }
  }

  async moveSelected() {
    const hero = this.hero;
    if (this.busy || !hero) return;
    if (!this.planned?.length) {
      const boat = this.game.nearbyBoat(hero);
      if (!boat) return;
      this.planned = this.game.path(hero,boat.x,boat.y);
      if (!this.planned?.length) return;
    }
    this.busy = true;
    const path = this.planned;
    // A destination that can be reached today is forgotten once the hero sets off;
    // longer journeys are remembered and continued on the following days.
    const route = this.game.journey(hero, path);
    if (!route.today) {
      this.busy = false;
      this.adv.showPath(path, 0);
      this.hud.update();
      this.hud.log('Continue tomorrow.');
      return;
    }
    if (!route.days && !this.route?.intermediate) this.dests.delete(hero.id);
    this.engine.canvas.style.cursor = mapCursors.move.css;
    this.planned = null;
    this.adv.showPath(null, 0);
    this.hud.update();
    const travel = new AbortController();
    this.travelSignal = travel.signal;
    const { terrain, w } = this.game.state.map;
    if (path.some(step => terrain[step.y * w + step.x] === T_WATER)) {
      this.sailingRoute = { path, today: route.today, next: 0 };
    }
    const view = this.adv;
    view.onTravelClick = tile => {
      if (modalOpen() || this.inTown) return;
      travel.abort();
      stopTravel();
      this.dests.delete(hero.id);
      if (!tile) return;
      const { x, y } = tile, g = this.game, map = g.state.map;
      const there = g.heroAt(x, y);
      if (there === hero) return;
      const town = !there && !g.objAt(x, y) ? g.townCovering(x, y) : undefined;
      const stairs = !there && map.terrain[y * map.w + x] === T_STAIRS && levelAt(map, y) === levelAt(map, hero.y);
      // Store only the target. Normal click shortcuts could start a second move or open a dialog.
      this.dests.set(hero.id, {
        x: town?.x ?? x, y: stairs ? pairedY(map, y) : town?.y ?? y,
        friendId: there?.owner === hero.owner ? there.id : undefined,
      });
    };
    try {
      const result = await this.game.moveHero(hero, path, false, travel.signal);
      const last = path[path.length-1], map = this.game.state.map;
      if (travel.signal.aborted) {
        sfx('click');
      } else if (result === 'needsBoat') {
        this.dests.set(hero.id, {x:last.x, y:last.y});
      } else if (hero.x === last.x && hero.y === last.y && this.game.alive(hero) &&
          map.terrain[hero.y*map.w+hero.x] === T_PORT && !this.game.boatAtDock(hero.x,hero.y)) {
        if (this.game.berthBlocked(hero.x,hero.y)) this.hud.log('The berth is occupied.');
        else await this.game.requestBoat(hero);
      }
    } finally {
      view.onTravelClick = undefined;
      this.travelSignal = undefined;
      if (this.sailingRoute) {
        this.sailingRoute = undefined;
        view.showPath(null, 0);
      }
      this.busy = false;
    }
    await this.afterAction();
  }

  private async afterAction() {
    if (await this.checkOver()) return;
    if (!this.hero) this.select(this.game.activeHeroesOf(0)[0] ?? null);
    this.replan();
    this.refresh();
  }

  async replayEnemyMoves() {
    if (this.busy || this.inTown || modalOpen()) return;
    const trails = this.game.state.lastEnemyMoves;
    if (!trails?.length) {
      this.hud.log('No enemy movement seen last turn.');
      return;
    }
    this.busy = true;
    const control = this.replayControl = new AbortController();
    this.adv.showPath(null, 0);
    this.hud.update();
    const bar = this.hud.replayBar(() => control.abort());
    try {
      await this.adv.replay(trails, control.signal, (i) => bar.show(trails[i], i + 1, trails.length));
    } finally {
      bar.close();
      this.replayControl = undefined;
      this.busy = false;
      this.adv.showPath(this.planned, this.route?.today ?? 0);
      this.hud.update();
    }
  }

  async endTurn() {
    if (this.busy || this.inTown) return;
    // Keep the last playable human position, even if the AI ends the campaign.
    this.save();
    this.engine.canvas.style.cursor = mapCursors.move.css;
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
    const d = dateOf(this.game.state.day);
    this.hud.log(`Month ${d.month}, week ${d.week}, day ${d.day} dawns.`);
    if (d.day === 1) await weekReport(this, d.month, d.week);
    this.select(this.hero ?? this.game.activeHeroesOf(0)[0] ?? null);
  }

  private async checkOver(): Promise<boolean> {
    const w = this.game.state.winner;
    if (w === null) return false;
    this.refresh();
    sfx(w === 0 ? 'win' : 'lose');
    this.busy = true;
    const replay = await epilogue(this.game);
    if (replay) this.newGame(replay);
    else this.quitToTitle();
    return true;
  }

  private async runBattle(setup: BattleSetup): Promise<BattleResult> {
    setAmbience();
    stopTravel();
    prepareSounds('battle');
    const humanSide = this.game.isHuman(setup.att.owner) ? 0 : 1;
    this.hud.banner(null);
    const quick = await battleBriefing(setup, humanSide, this.game.state.rng);
    if (quick) return quick;
    this.hud.show(false);
    this.engine.speed = Number(battleSpeed.get());
    const screen = new CombatScreen(this.engine, new Combat(setup, this.game.state.rng), humanSide);
    const res = await screen.run();
    this.engine.speed = 1;
    this.showMap();
    this.hud.show(true);
    return res;
  }

  focusOrOpenTown(town: Town) {
    if (this.busy || this.inTown || modalOpen()) return;
    // The castle model sits 1.5 tiles behind the gate. Compare the live
    // camera position so panning away makes the next click recenter again.
    const { target } = this.adv.cam;
    const y = town.y - 1.5;
    const sameLayer = this.adv.level === levelAt(this.game.state.map, town.y);
    if (sameLayer && Math.hypot(target.x - (town.x + .5), target.z - (y + .5)) < .25) {
      void this.openTown(town);
      return;
    }
    this.adv.focus(town.x, y);
    if (!sameLayer) {
      this.adv.showPath(this.planned, this.route?.today ?? 0);
      this.listen();
      this.hud.update();
    }
  }

  async openTown(town: Town) {
    if (this.inTown) return;
    this.inTown = true;
    stopTravel();
    setAmbience(new Map([[`theme-${town.faction}` as const,{gain:1,pan:0}]]));
    this.hud.setMode('town');
    this.adv.showPath(null, 0);
    this.engine.canvas.style.cursor = 'default';
    await openTownScreen(this, town);
    this.showMap();
    this.inTown = false;
    this.hud.setMode('map');
    if (!this.hero) this.select(this.game.activeHeroesOf(0)[0] ?? null);
    this.replan();
    this.refresh();
  }

  async openHero(hero: Hero) {
    await openHeroScreen(this, hero);
    this.replan();
    this.hud.update();
  }

  openMenu() {
    if (!this.busy && !this.inTown && !modalOpen()) showGameMenu(this);
  }
}
