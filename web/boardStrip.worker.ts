// The board strip in its own thread: takes the calls of `boardStripLink.ts` as messages.
import { createBoardStrip } from './boardStrip';
import type { Card, NameSpan, StripMotion, StripPlace } from './boardStrip';

export type StripCall =
  | { canvas: OffscreenCanvas }
  | { cards: Card[] }
  | { place: StripPlace }
  | { motion: StripMotion }
  /** `turn` counts the openings. */
  | { show: number; turn: number }
  | { hide: true }
  | { at: number }
  | { follow: number; names: NameSpan[] }
  | { leave: true };
export type StripNews = { under: number } | { gone: number } | { position: number };

const tell = (news: StripNews) => self.postMessage(news);
let strip: ReturnType<typeof createBoardStrip> | undefined;
let turn = 0;

self.onmessage = ({ data }: MessageEvent<StripCall>) => {
  if ('canvas' in data) {
    strip = createBoardStrip(data.canvas, {
      onUnder: () => tell({ under: turn }),
      onGone: () => tell({ gone: turn }),
      onMove: (position) => tell({ position }),
    });
  }
  if (!strip) return;
  if ('cards' in data) strip.setCards(data.cards);
  else if ('place' in data) strip.setPlace(data.place);
  else if ('motion' in data) strip.setMotion(data.motion);
  else if ('show' in data) {
    turn = data.turn;
    strip.show(data.show);
  } else if ('hide' in data) strip.hide();
  else if ('at' in data) strip.place(data.at);
  else if ('follow' in data) strip.follow(data.follow, data.names);
  else if ('leave' in data) strip.leave();
};
