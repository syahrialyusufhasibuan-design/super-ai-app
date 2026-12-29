'use client';

import { useEffect, useRef } from 'react';
import { TAB_LABEL, type WorkspaceTab } from './router';

const TABS = new Set<string>(Object.keys(TAB_LABEL));

function tabFromLocation(): WorkspaceTab | null {
  const value = new URLSearchParams(window.location.search).get('tab');
  if (!value) return null;
  return TABS.has(value) ? (value as WorkspaceTab) : null;
}

function urlFor(tab: WorkspaceTab): string {
  const url = new URL(window.location.href);
  url.searchParams.set('tab', tab);
  if (tab !== 'catalog') url.searchParams.delete('module');
  return `${url.pathname}${url.search}${url.hash}`;
}

export function useTabHistory(tab: WorkspaceTab, setTab: (tab: WorkspaceTab) => void) {
  const mounted = useRef(false);
  const last = useRef(tab);
  const skipInitialPush = useRef(false);

  useEffect(() => {
    const initial = tabFromLocation() ?? 'home';
    if (initial !== tab) {
      skipInitialPush.current = true;
      setTab(initial);
    }
    history.replaceState({ ...history.state, superaiTab: initial }, '', urlFor(initial));
    mounted.current = true;
    last.current = initial;
    const pop = () => setTab(tabFromLocation() ?? 'home');
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mounted.current) return;
    if (skipInitialPush.current) {
      skipInitialPush.current = false;
      last.current = tab;
      return;
    }
    if (last.current === tab) return;
    last.current = tab;
    const current = tabFromLocation();
    if (current === tab) return;
    history.pushState({ ...history.state, superaiTab: tab }, '', urlFor(tab));
  }, [tab]);
}
