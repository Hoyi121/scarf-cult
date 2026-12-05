import { SFX, type SfxId } from '../data/sfx.data';
import { EV_DOOR, EV_FIRE, EV_GRAZE, EV_HIT, EV_WALL, type SimEventBuffer } from '../sim/core/events';
import { VoiceBank } from './voices';

export class SfxPlayer {
  readonly voices = new VoiceBank();

  unlock(): void {
    this.voices.unlock();
  }

  setMuted(muted: boolean): void {
    this.voices.setMuted(muted);
  }

  isMuted(): boolean {
    return this.voices.isMuted();
  }

  play(id: SfxId): void {
    this.voices.play(SFX[id]);
  }

  consumeEvents(events: SimEventBuffer): void {
    for (let i = 0; i < events.count; i += 1) {
      const type = events.items[i].type;
      if (type === EV_FIRE) this.play('fire');
      else if (type === EV_WALL) this.play('wall');
      else if (type === EV_GRAZE) this.play('graze');
      else if (type === EV_HIT) this.play('hit');
      else if (type === EV_DOOR) this.play('door');
    }
  }
}
