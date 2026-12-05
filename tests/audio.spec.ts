import { describe, expect, it, vi } from 'vitest';
import { SfxPlayer } from '../src/audio/sfx';
import { createEventBuffer, EV_HIT, EV_PLAYER_HIT, pushEvent } from '../src/sim/core/events';

describe('SfxPlayer combat cue separation', () => {
  it('does not suppress a player damage cue behind enemy hit cooldowns', () => {
    const sfx = new SfxPlayer();
    const played: string[] = [];
    vi.spyOn(sfx.voices, 'play').mockImplementation((spec) => {
      played.push(spec.id);
    });
    const events = createEventBuffer(8);
    pushEvent(events, EV_HIT, 100, 100, 1, 10);
    pushEvent(events, EV_PLAYER_HIT, 80, 100, 5, 1);
    sfx.consumeEvents(events);
    expect(played).toEqual(['hit', 'player_hit']);
  });
});
