import { SFX, type SfxId } from '../data/sfx.data';
import { EV_AWAKEN, EV_CASINO, EV_DOOR, EV_FIRE, EV_GRAZE, EV_HIT, EV_PLAYER_HIT, EV_WALL, type SimEventBuffer } from '../sim/core/events';
import { BgmPlayer, type BgmMode } from './bgm';
import { VoiceBank } from './voices';

const MIN_REPLAY_MS: Readonly<Record<SfxId, number>> = {
  fire: 80,
  wall: 110,
  graze: 100,
  hit: 90,
  player_hit: 0,
  door: 0,
  awaken: 0,
  casino: 0,
};

export class SfxPlayer {
  readonly voices = new VoiceBank();
  private readonly bgm = new BgmPlayer(this.voices);
  private readonly lastPlayedMs: Record<SfxId, number> = { fire: -1000, wall: -1000, graze: -1000, hit: -1000, player_hit: -1000, door: -1000, awaken: -1000, casino: -1000 };

  unlock(): void {
    this.voices.unlock();
    this.bgm.unlock();
  }

  syncMusic(mode: BgmMode, phase2: boolean): void {
    this.bgm.sync(mode, phase2);
  }

  setMuted(muted: boolean): void {
    this.voices.setMuted(muted);
  }

  isMuted(): boolean {
    return this.voices.isMuted();
  }

  play(id: SfxId): void {
    const now = performance.now();
    if (now - this.lastPlayedMs[id] < MIN_REPLAY_MS[id]) return;
    this.lastPlayedMs[id] = now;
    const pitch = id === 'fire' || id === 'hit' ? 0.92 + Math.random() * 0.16 : 1;
    this.voices.play(SFX[id], pitch);
  }

  consumeEvents(events: SimEventBuffer): void {
    for (let i = 0; i < events.count; i += 1) {
      const type = events.items[i].type;
      if (type === EV_FIRE) this.play('fire');
      else if (type === EV_WALL) this.play('wall');
      else if (type === EV_GRAZE) this.play('graze');
      else if (type === EV_HIT) this.play('hit');
      else if (type === EV_PLAYER_HIT) this.play('player_hit');
      else if (type === EV_DOOR) this.play('door');
      else if (type === EV_AWAKEN) this.play('awaken');
      else if (type === EV_CASINO) this.play('casino');
    }
  }
}
