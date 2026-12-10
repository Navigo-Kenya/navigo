// components/kwame/cards/CardView.tsx
//
// One card of an answer, by its type. `live` says whether its map is a live
// map (the latest answer, or the one the rider tapped) or a still picture.
import React from "react";
import type { KwameCard, KwamePlace } from "@/services/kwame";
import type { KwamePalette } from "../theme";
import { RoutesCard } from "./RoutesCard";
import { PlacesCard } from "./PlacesCard";
import { ChoosePlaceCard, LinesCard, SpotCard, StopsCard, WeatherCard } from "./InfoCards";

export interface CardActions {
  /** Make this card's map live. */
  onActivate: () => void;
  /** Open this card's map full screen. */
  onExpand: () => void;
  /** A finger is on a live map (the chat stops scrolling). */
  onTouching: (t: boolean) => void;
  onOpenPlace: (place: KwamePlace) => void;
  /** Sends a message as if the rider typed it ("Take me to …"). */
  onAsk: (text: string) => void;
}

export const CardView = React.memo(function CardView({ card, C, width, live, actions }: {
  card: KwameCard;
  C: KwamePalette;
  width: number;
  live: boolean;
  actions: CardActions;
}) {
  const map = { C, width, live, onActivate: actions.onActivate, onExpand: actions.onExpand, onTouching: actions.onTouching };
  switch (card.type) {
    case "routes":
      return card.journeys.length ? <RoutesCard card={card} {...map} /> : null;
    case "places":
      return <PlacesCard card={card} {...map} onOpenPlace={actions.onOpenPlace} onAsk={actions.onAsk} />;
    case "stops":
      return <StopsCard card={card} {...map} onAsk={actions.onAsk} />;
    case "map":
      return <SpotCard card={card} {...map} onAsk={actions.onAsk} />;
    case "lines":
      return <LinesCard card={card} C={C} onAsk={actions.onAsk} />;
    case "weather":
      return <WeatherCard card={card} C={C} />;
    case "choose_place":
      return <ChoosePlaceCard card={card} C={C} onAsk={actions.onAsk} />;
    default:
      return null;
  }
});

/** Cards that draw a map (so the screen can keep only a couple live). */
export const hasMap = (card: KwameCard) => card.type === "routes" || card.type === "places" || card.type === "stops" || card.type === "map";
