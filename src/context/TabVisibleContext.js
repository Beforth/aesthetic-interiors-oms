import { createContext, useContext } from 'react';

/**
 * Whether the page this is inside is the tab on screen. In the tabbed layout every open tab stays mounted (so it
 * keeps its place), but only one is shown; pop-ups drawn outside the page (drawers, photo viewers) check this so a
 * background tab never shows one. Outside the tabbed layout it is always true.
 */
export const TabVisibleContext = createContext(true);

export function useTabVisible() {
  return useContext(TabVisibleContext);
}

/**
 * In the tabbed layout: `{ open(path), paths }`. `open` opens a page in a tab (the one already on it, else a new
 * one); `paths` are the pages open now. Null elsewhere, so a screen can fall back to plain navigation.
 */
export const WorkTabsContext = createContext(null);

export function useWorkTabsOpen() {
  return useContext(WorkTabsContext);
}
