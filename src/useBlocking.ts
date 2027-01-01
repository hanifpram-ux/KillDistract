import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import catalog from "../shared/catalog.json";

/** These mirror src-tauri/src/blocking.rs and lib.rs. */
export interface TimeWindow {
  /** Monday first. */
  days: boolean[];
  /** Minutes since midnight; an end at or before the start runs past midnight. */
  start: number;
  end: number;
}

export interface Rule {
  id: string;
  name: string | null;
  everything: boolean;
  features: string[];
  when: "always" | "focus" | "schedule";
  windows: TimeWindow[];
  notifications: "allow" | "whileBlocked" | "never";
  closeApp: boolean;
}

/** Mirrors src-tauri/src/settings.rs. */
export interface Settings {
  /** A language code, or "system". */
  language: string;
  strict: boolean;
  /** Unix milliseconds while strict mode is counting down to off. */
  strictEndsAt: number | null;
  focus: {
    focus: number;
    shortBreak: number;
    longBreak: number;
    sessions: number;
    autoStart: boolean;
  };
  sound: boolean;
  quietFocus: boolean;
  message: string;
  widget: "off" | "whileFocus" | "always";
  adblock: {
    /** Names of files in extension/adblock. */
    lists: string[];
    /** Hosts where nothing is removed. */
    allowed: string[];
  };
}

/** Mirrors `BROWSERS` in src-tauri/src/store.rs. */
export const BROWSER_NAMES = { chrome: "Chrome", edge: "Edge", brave: "Brave", firefox: "Firefox" };
export type Browser = keyof typeof BROWSER_NAMES;

interface Status {
  activeIds: string[];
  /** Browsers whose extension is running. */
  browsers: Browser[];
  focusLocked: boolean;
}

interface Blocking {
  language: string;
  rules: Rule[];
  settings: Settings;
  status: Status;
}

export interface DesktopApp {
  id: string;
  name: string;
}

export interface Service {
  id: string;
  name: string;
  features: { id: string; label: string; hint?: string }[];
  presets?: { label: string; features: string[] }[];
  macApps?: string[];
}

const SERVICES = new Map((catalog as Service[]).map((service) => [service.id, service]));

export const isPopular = (rule: Rule) => SERVICES.has(rule.id);
export const isDesktopApp = (rule: Rule) => rule.id.startsWith("app:");

export const hasDesktopApp = (rule: Rule) => isDesktopApp(rule) || !!SERVICES.get(rule.id)?.macApps;

export const serviceOf = (rule: Rule): Service =>
  SERVICES.get(rule.id) ?? { id: rule.id, name: rule.name ?? rule.id, features: [] };

/** How much of a service is blocked, from 0 to 1. */
export function coverage(rule: Rule): number {
  if (rule.everything) return 1;
  return rule.features.length / Math.max(serviceOf(rule).features.length, 1);
}

export function useBlocking() {
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [language, setLanguage] = useState("en");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [status, setStatus] = useState<Status>({
    activeIds: [],
    browsers: [],
    focusLocked: false,
  });
  const [error, setError] = useState<string | null>(null);
  const lastRequest = useRef(0);

  /** Only the newest reply counts, so quick clicks are never undone by an older one. */
  const request = useCallback(
    async <T,>(command: string, args: Record<string, unknown>, read: (reply: T) => Blocking) => {
      const mine = ++lastRequest.current;
      try {
        const reply = await invoke<T>(command, args);
        if (mine === lastRequest.current) {
          const next = read(reply);
          setRules(next.rules);
          setSettings(next.settings);
          setLanguage(next.language);
          setStatus(next.status);
          setError(null);
        }
        return reply;
      } catch (reason) {
        setError(String(reason));
        // Show what is really saved rather than the change that failed.
        const saved = await invoke<Blocking>("get_blocking");
        if (mine === lastRequest.current) {
          setRules(saved.rules);
          setSettings(saved.settings);
        }
        return null;
      }
    },
    [],
  );

  useEffect(() => {
    const unlisten = listen<Status>("blocking-status", (event) => setStatus(event.payload));
    const reload = () => void request<Blocking>("get_blocking", {}, (reply) => reply);
    // Another window or the tray menu changed a setting.
    const unlistenSettings = listen("settings-changed", reload);
    reload();
    return () => {
      void unlisten.then((stop) => stop());
      void unlistenSettings.then((stop) => stop());
    };
  }, [request]);

  const add = async (command: string, args: Record<string, unknown>) =>
    (await request<{ id: string; blocking: Blocking }>(command, args, (r) => r.blocking))?.id ?? null;

  // The countdown out of strict mode ends without anyone asking for news.
  const strictEndsAt = settings?.strictEndsAt;
  useEffect(() => {
    if (!strictEndsAt) return;
    const wait = Math.max(strictEndsAt - Date.now(), 0) + 500;
    const timeout = setTimeout(() => request<Blocking>("get_blocking", {}, (reply) => reply), wait);
    return () => clearTimeout(timeout);
  }, [strictEndsAt, request]);

  return {
    language,
    settings,
    saveSettings: (next: Settings) => {
      setSettings(next);
      return request<Blocking>("save_settings", { settings: next }, (reply) => reply);
    },
    rules,
    status,
    error,
    clearError: () => setError(null),
    save: (rule: Rule) => {
      setRules((current) => current?.map((r) => (r.id === rule.id ? rule : r)) ?? null);
      return request<Blocking>("save_rule", { rule }, (reply) => reply);
    },
    remove: (id: string) => request<Blocking>("remove_rule", { id }, (reply) => reply),
    addSite: (address: string) => add("add_site", { address }),
    addApp: (app: DesktopApp) => add("add_app", { ...app }),
  };
}
