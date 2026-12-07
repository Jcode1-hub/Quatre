"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { normalizeResponseStatus, type Conversation, type Turn } from "@/lib/conversation-types";
import { Activity, ArrowDown, ArrowUp, BookOpen, Check, Command, Copy, Layers2, Menu, MessageSquare, MoreHorizontal, Plus, RotateCcw, Search, Settings2, Sparkles, SquarePen, UserRound, Users, X } from "lucide-react";
import { modesDescription, type Mode } from "@/lib/models";
import { mergeConversations, normalizeConversationHistory } from "@/lib/conversations";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { deleteCloudConversation, persistConversations, syncConversations } from "@/lib/supabase/conversations";
import { CommunityHub } from "@/features/community/CommunityHub";
import { Onboarding } from "@/features/onboarding/Onboarding";
import { Walkthrough } from "@/features/onboarding/Walkthrough";
import { Introduction } from "@/features/introduction/Introduction";
import { ProfileEditor } from "@/features/profile/ProfileEditor";
import { NotificationCenter } from "@/features/notifications/NotificationCenter";
import { Composer } from "@/features/composer/Composer";
import { emptyProfile, profileFromRow, profileToRow, type QuatreProfile } from "@/lib/profile";
import { scopedLocalStorageKey } from "@/lib/local-storage";
import type { QuatreNotification } from "@/lib/notifications";

type ModelOption = { id: string; provider: string; providerName: string; name: string; description: string; capabilities: string[]; available: boolean; supportsReasoning?: boolean; modalities?: string[] };
type UserIdentity = { id: string; email?: string; name?: string; avatar?: string };
type Appearance = "system" | "light" | "dark" | "minimal" | "midnight" | "studio" | "quantum";
type MotionIntensity = "system" | "gentle" | "reduced";
const modes: Mode[] = ["solo", "compare", "panel", "auto"];
const STORAGE_KEY = "quatre-conversations";
const PROFILE_KEY = "quatre-profile";
const ONBOARDING_KEY = "quatre-onboarding-complete";
const INTRODUCTION_KEY = "quatre-introduction-seen-v1";
const WALKTHROUGH_KEY = "quatre-walkthrough-complete-v1";
const UNINITIALIZED_OWNER = "__uninitialized__";
function ownerScope(userId: string | null) { return userId ? `user:${userId}` : "guest"; }
function userIdForScope(scope: string) { return scope === "guest" ? null : scope.startsWith("user:") ? scope.slice(5) : null; }

function QuatreMark({ small = false }: { small?: boolean }) {
  return <span className={`brand-mark ${small ? "mini" : ""}`} aria-hidden="true"><Image src="/icon.svg" alt="" width={small ? 21 : 25} height={small ? 21 : 25} priority/></span>;
}

function applyAppearance(appearance: Appearance) {
  const dark = appearance === "dark" || appearance === "midnight" || (appearance === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = appearance === "system" ? (dark ? "dark" : "light") : appearance;
}

function readLocalConversations(key: string): Conversation[] {
  try { const saved = localStorage.getItem(key); return saved ? normalizeConversationHistory(JSON.parse(saved) as unknown) : []; }
  catch { return []; }
}

export default function Home() {
  const [splashVisible, setSplashVisible] = useState(true);
  const [introductionReady, setIntroductionReady] = useState(false);
  const [introductionOpen, setIntroductionOpen] = useState(false);
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [profile, setProfile] = useState<QuatreProfile>(emptyProfile);
  const [profileReady, setProfileReady] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [pageView, setPageView] = useState<"workspace" | "community">("workspace");
  const [communityStartTab, setCommunityStartTab] = useState<"discover" | "connections" | "messages">("discover");
  const [communityFocus, setCommunityFocus] = useState<{ threadId?: string; messageId?: string }>({});
  const [mode, setMode] = useState<Mode>("auto");
  const [selectedModel, setSelectedModel] = useState("");
  const [modelOptions, setModelOptions] = useState<ModelOption[]>([]);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [think, setThink] = useState(false);
  const [shareContext, setShareContext] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState("");
  const [historyReady, setHistoryReady] = useState(false);
  const [historyOwner, setHistoryOwner] = useState(UNINITIALIZED_OWNER);
  const [profileOwner, setProfileOwner] = useState(UNINITIALIZED_OWNER);
  const [profileSaveError, setProfileSaveError] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [appearance, setAppearance] = useState<Appearance>("system");
  const [appearanceReady, setAppearanceReady] = useState(false);
  const [motionIntensity, setMotionIntensity] = useState<MotionIntensity>("system");
  const [user, setUser] = useState<UserIdentity | null>(null);
  const [cloudStatus, setCloudStatus] = useState<"guest" | "syncing" | "ready" | "error">("guest");
  const [email, setEmail] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const walkthroughAttemptedRef = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const requestAbortRef = useRef<AbortController | null>(null);
  const conversationRef = useRef<Conversation[]>([]);
  const historyOwnerRef = useRef(UNINITIALIZED_OWNER);
  const activeOwnerRef = useRef(UNINITIALIZED_OWNER);
  const profileOwnerRef = useRef(UNINITIALIZED_OWNER);
  const activeProfileOwnerRef = useRef(UNINITIALIZED_OWNER);
  const syncedUserRef = useRef<string | null>(null);
  const profileLoadedForRef = useRef<string | null>(null);
  const workspaceIdRef = useRef<string | null>(null);
  const workspaceMatchesUser = historyReady && historyOwner === ownerScope(user?.id ?? null);
  const profileMatchesUser = profileReady && profileOwner === ownerScope(user?.id ?? null);
  const activeConversation = workspaceMatchesUser ? conversations.find((conversation) => conversation.id === active) : undefined;
  const configuredModels = modelOptions.filter((item) => item.available);

  useEffect(() => {
    const initialize = window.setTimeout(() => {
      let seen = false;
      try { seen = localStorage.getItem(INTRODUCTION_KEY) === "true"; } catch { /* Show the introduction when storage is unavailable. */ }
      setIntroductionOpen(!seen);
      setIntroductionReady(true);
    }, 0);
    const splashTimer = window.setTimeout(() => setSplashVisible(false), 500);
    return () => { window.clearTimeout(initialize); window.clearTimeout(splashTimer); };
  }, []);

  useEffect(() => {
    if (!introductionReady || introductionOpen || !profileReady || onboardingOpen || walkthroughAttemptedRef.current) return;
    try { if (localStorage.getItem(WALKTHROUGH_KEY) === "true") return; } catch { /* Offer the walkthrough when storage is unavailable. */ }
    walkthroughAttemptedRef.current = true;
    const timer = window.setTimeout(() => { setMenuOpen(true); setWalkthroughOpen(true); }, 0);
    return () => window.clearTimeout(timer);
  }, [introductionReady, introductionOpen, profileReady, onboardingOpen]);

  useEffect(() => {
    if (!authReady) return;
    const scope = ownerScope(user?.id ?? null);
    if (historyOwner === scope) return;
    if (historyOwnerRef.current !== UNINITIALIZED_OWNER) {
      const previousUserId = userIdForScope(historyOwnerRef.current);
      try { localStorage.setItem(scopedLocalStorageKey(STORAGE_KEY, previousUserId), JSON.stringify(conversationRef.current)); } catch { /* Keep the in-memory workspace if browser storage is unavailable. */ }
    }
    activeOwnerRef.current = scope;
    syncedUserRef.current = null;
    workspaceIdRef.current = null;
    const items = readLocalConversations(scopedLocalStorageKey(STORAGE_KEY, user?.id ?? null));
    const timer = window.setTimeout(() => {
      historyOwnerRef.current = scope;
      conversationRef.current = items;
      setCloudStatus(user ? "syncing" : "guest");
      setConversations(items);
      setActive(items[0]?.id ?? null);
      setHistoryOwner(scope);
      setHistoryReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [authReady, user, historyOwner]);

  useEffect(() => {
    if (!authReady) return;
    const scope = ownerScope(user?.id ?? null);
    if (profileOwner === scope) return;
    if (profileOwnerRef.current !== UNINITIALIZED_OWNER) {
      const previousUserId = userIdForScope(profileOwnerRef.current);
      try {
        localStorage.setItem(scopedLocalStorageKey(PROFILE_KEY, previousUserId), JSON.stringify(profile));
        localStorage.setItem(scopedLocalStorageKey(ONBOARDING_KEY, previousUserId), onboardingOpen ? "false" : "true");
      } catch { /* Keep the in-memory profile if browser storage is unavailable. */ }
    }
    activeProfileOwnerRef.current = scope;
    let nextProfile = emptyProfile;
    let onboardingComplete = false;
    try {
      const savedProfile = localStorage.getItem(scopedLocalStorageKey(PROFILE_KEY, user?.id ?? null));
      if (savedProfile) nextProfile = { ...emptyProfile, ...(JSON.parse(savedProfile) as Partial<QuatreProfile>) };
      onboardingComplete = localStorage.getItem(scopedLocalStorageKey(ONBOARDING_KEY, user?.id ?? null)) === "true";
    } catch { /* Start with a private empty profile when stored data cannot be read. */ }
    const timer = window.setTimeout(() => {
      profileOwnerRef.current = scope;
      setProfile(nextProfile);
      setOnboardingOpen(!onboardingComplete);
      setProfileOwner(scope);
      setProfileReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [authReady, user, profileOwner, profile, onboardingOpen]);

  useEffect(() => {
    if (!user) { profileLoadedForRef.current = null; return; }
    if (!authReady || profileOwner !== ownerScope(user.id)) return;
    if (!profileReady || profileLoadedForRef.current === user.id) return;
    const client = getSupabaseBrowserClient();
    if (!client) return;
    profileLoadedForRef.current = user.id;
    let cancelled = false;
    void client.from("profiles").select("*").eq("id", user.id).maybeSingle().then(async (result: { data: Record<string, unknown> | null; error: { message: string } | null }) => {
      const data = result.data as Record<string, unknown> | null;
      const profileError = result.error;
      if (cancelled) return;
      if (profileError || !data) {
        profileLoadedForRef.current = null;
        setAuthNotice("Your account profile could not be loaded from Supabase. Check the profile table and access policies.");
        return;
      }
      const storedProfile = profileFromRow(data);
      const completed = Boolean(data["onboarding_completed_at"]);
      if (completed) {
        const photo = storedProfile.avatarStoragePath ? await client.storage.from("quatre-avatars").createSignedUrl(storedProfile.avatarStoragePath, 1800) : null;
        if (cancelled) return;
        const cloudProfile = { ...storedProfile, avatarUrl: photo?.data?.signedUrl ?? storedProfile.avatarUrl };
        setProfile(cloudProfile);
        try { localStorage.setItem(scopedLocalStorageKey(PROFILE_KEY, user.id), JSON.stringify(cloudProfile)); localStorage.setItem(scopedLocalStorageKey(ONBOARDING_KEY, user.id), "true"); } catch { /* Cloud profile remains available. */ }
        setOnboardingOpen(false);
        setUser((current) => current?.id === user.id ? { ...current, name: cloudProfile.displayName || current.name, avatar: cloudProfile.avatarUrl ?? current.avatar } : current);
      } else {
        let locallyComplete = false;
        try { locallyComplete = localStorage.getItem(scopedLocalStorageKey(ONBOARDING_KEY, user.id)) === "true"; } catch { /* Keep this profile private until onboarding is completed. */ }
        if (locallyComplete) {
          const synced = await client.from("profiles").update(profileToRow(profile)).eq("id", user.id).select("id").single();
          if (!cancelled && !synced.error) setOnboardingOpen(false);
          else if (!cancelled) setAuthNotice("Your account profile could not be saved to Supabase. It remains on this device.");
        }
      }
    });
    return () => { cancelled = true; };
  }, [user, profileReady, profile, authReady, profileOwner]);

  useEffect(() => {
    if (!profileReady || profileOwner !== ownerScope(user?.id ?? null)) return;
    try { localStorage.setItem(scopedLocalStorageKey(PROFILE_KEY, user?.id ?? null), JSON.stringify(profile)); } catch { /* Keep profile data in memory for this session. */ }
  }, [profile, profileReady, profileOwner, user]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { const savedAppearance = localStorage.getItem("quatre-appearance") as Appearance | null; if (savedAppearance) setAppearance(savedAppearance); }
      catch { /* Use the system appearance when storage is unavailable. */ }
      try { const savedMotion = localStorage.getItem("quatre-motion") as MotionIntensity | null; if (savedMotion) setMotionIntensity(savedMotion); }
      catch { /* Use the system motion preference when storage is unavailable. */ }
      setAppearanceReady(true);
    }, 0);
    void fetch("/api/models").then((response) => response.json()).then((data) => {
      const available = (data.models ?? []).filter((item: ModelOption) => item.available);
      setModelOptions(available);
      const first = available[0];
      if (first) setSelectedModel(first.id);
    }).catch(() => setModelOptions([]));
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      void supabase.auth.getSession().then(({ data }: { data: { session: Session | null } }) => {
        const current = data.session?.user;
        if (current) setUser({ id: current.id, email: current.email, name: current.user_metadata?.full_name ?? current.user_metadata?.name, avatar: current.user_metadata?.avatar_url });
        setAuthReady(true);
      }).catch(() => setAuthReady(true));
      const { data: listener } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
        const current = session?.user;
        setUser(current ? { id: current.id, email: current.email, name: current.user_metadata?.full_name ?? current.user_metadata?.name, avatar: current.user_metadata?.avatar_url } : null);
        if (!current) setCloudStatus("guest");
        setAuthReady(true);
      });
      return () => { window.clearTimeout(timer); listener.subscription.unsubscribe(); };
    }
    const authTimer = window.setTimeout(() => setAuthReady(true), 0);
    return () => { window.clearTimeout(timer); window.clearTimeout(authTimer); };
  }, []);

  useEffect(() => {
    if (!historyReady || historyOwner !== ownerScope(user?.id ?? null)) return;
    try { localStorage.setItem(scopedLocalStorageKey(STORAGE_KEY, user?.id ?? null), JSON.stringify(conversations)); } catch { /* Keep active history available in memory if storage is unavailable. */ }
  }, [conversations, historyReady, historyOwner, user]);
  useEffect(() => { conversationRef.current = conversations; }, [conversations]);
  useEffect(() => {
    if (!historyReady || historyOwner !== ownerScope(user?.id ?? null)) return;
    if (!user) { syncedUserRef.current = null; workspaceIdRef.current = null; return; }
    if (syncedUserRef.current === user.id) return;
    const client = getSupabaseBrowserClient();
    if (!client) return;
    syncedUserRef.current = user.id;
    void Promise.resolve().then(() => syncConversations(client, user.id, conversationRef.current)).then((result) => {
      if (activeOwnerRef.current !== ownerScope(user.id) || historyOwnerRef.current !== ownerScope(user.id) || syncedUserRef.current !== user.id) return;
      workspaceIdRef.current = result.workspaceId;
      setConversations((local) => mergeConversations(local, result.conversations));
      setCloudStatus("ready");
    }).catch(() => {
      if (activeOwnerRef.current !== ownerScope(user.id) || historyOwnerRef.current !== ownerScope(user.id) || syncedUserRef.current !== user.id) return;
      syncedUserRef.current = null;
      setCloudStatus("error");
    });
  }, [user, historyReady, historyOwner]);
  useEffect(() => {
    if (!historyReady || historyOwner !== ownerScope(user?.id ?? null) || !user || cloudStatus !== "ready" || busy || !workspaceIdRef.current) return;
    const client = getSupabaseBrowserClient();
    if (!client) return;
    const scope = ownerScope(user.id);
    const workspaceId = workspaceIdRef.current;
    const timer = window.setTimeout(() => {
      if (activeOwnerRef.current !== scope || workspaceIdRef.current !== workspaceId) return;
      void persistConversations(client, workspaceId, conversations).catch(() => {
        if (activeOwnerRef.current === scope) setCloudStatus("error");
      });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [conversations, user, historyReady, historyOwner, cloudStatus, busy]);
  useEffect(() => { if (appearanceReady) { applyAppearance(appearance); localStorage.setItem("quatre-appearance", appearance); document.documentElement.dataset.motion = motionIntensity; localStorage.setItem("quatre-motion", motionIntensity); } }, [appearance, appearanceReady, motionIntensity]);
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setPaletteOpen((open) => !open); }
      if (event.key === "Escape") { setPaletteOpen(false); setSettingsOpen(false); setAccountOpen(false); setMenuOpen(false); }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);

  const newConversation = useCallback(() => { setPageView("workspace"); setActive(null); setPrompt(""); setError(""); setMenuOpen(false); setPaletteOpen(false); window.setTimeout(() => inputRef.current?.focus(), 80); }, []);

  function closeIntroduction() {
    try { localStorage.setItem(INTRODUCTION_KEY, "true"); } catch { /* The introduction can be replayed when storage is unavailable. */ }
    setIntroductionOpen(false);
  }
  function openIntroduction() { setMenuOpen(false); setIntroductionOpen(true); }
  function closeWalkthrough() {
    try { localStorage.setItem(WALKTHROUGH_KEY, "true"); } catch { /* Keep this dismissal for the current session. */ }
    setWalkthroughOpen(false);
    setMenuOpen(false);
  }

  const submit = useCallback(async (override?: string) => {
    const text = (override ?? prompt).trim();
    if (!text || busy) return;
    if (!workspaceMatchesUser) { setError("Your workspace is still loading. Please try again in a moment."); return; }
    setBusy(true); setError(""); setPrompt("");
    const conversationId = active ?? crypto.randomUUID();
    const turnId = crypto.randomUUID();
    const initialTurn: Turn = { id: turnId, prompt: text, requestedMode: mode, mode, responses: [], synthesis: null, contextIncluded: false, streaming: true };
    setActive(conversationId);
    setConversations((items) => {
      const exists = items.some((item) => item.id === conversationId);
      if (exists) return items.map((item) => item.id === conversationId ? { ...item, turns: [...item.turns, initialTurn] } : item);
      return [{ id: conversationId, title: text.slice(0, 56), turns: [initialTurn] }, ...items];
    });
    const updateTurn = (update: (turn: Turn) => Turn) => setConversations((items) => items.map((conversation) => conversation.id !== conversationId ? conversation : { ...conversation, turns: conversation.turns.map((turn) => turn.id === turnId ? update(turn) : turn) }));
    const abortController = new AbortController();
    requestAbortRef.current = abortController;
    try {
      const history = shareContext ? (activeConversation?.turns ?? []).slice(-8).flatMap((turn) => {
        const answer = turn.synthesis || turn.responses.find((item) => item.status === "complete")?.content;
        return [{ role: "user" as const, content: turn.prompt.slice(0, 3000) }, ...(answer ? [{ role: "assistant" as const, content: answer.slice(0, 3000) }] : [])];
      }).slice(-16) : [];
      const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, signal: abortController.signal, body: JSON.stringify({ prompt: text, mode, model: selectedModel || "openai-default", think, shareContext, history }) });
      if (!response.ok || !response.body) { const data = await response.json().catch(() => null); throw new Error(typeof data?.error === "string" ? data.error : "Quatre couldn’t complete this response. Please try again."); }
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const frames = buffer.split(/\r?\n\r?\n/); buffer = frames.pop() ?? "";
        for (const frame of frames) {
          const line = frame.split(/\r?\n/).find((part) => part.startsWith("data:"));
          if (!line) continue;
          const event = JSON.parse(line.slice(5).trim());
          if (event.type === "plan") updateTurn((turn) => ({ ...turn, mode: event.mode, explanation: event.explanation, contextIncluded: event.contextIncluded, sharedContextProviders: event.sharedContextProviders, responses: event.participants.map((item: { id: string; model: string; provider: string; perspective?: string }) => ({ id: item.id, model: item.model, provider: item.provider, content: "", status: "waiting", demo: false, perspective: item.perspective, phase: "perspective" })) }));
          if (event.type === "model") updateTurn((turn) => ({ ...turn, responses: turn.responses.map((item) => item.id === event.id ? { ...item, model: event.model, provider: event.provider, status: normalizeResponseStatus(event.status, item.content), latencyMs: event.latencyMs, error: event.error, demo: event.demo, perspective: event.perspective, phase: event.phase ?? item.phase } : item) }));
          if (event.type === "delta") updateTurn((turn) => ({ ...turn, responses: turn.responses.map((item) => item.id === event.id ? { ...item, status: "thinking", phase: event.phase ?? item.phase, content: item.content + event.content } : item) }));
          if (event.type === "synthesis-delta") updateTurn((turn) => ({ ...turn, synthesis: (turn.synthesis ?? "") + event.content }));
          if (event.type === "synthesis") updateTurn((turn) => ({ ...turn, synthesis: event.content, synthesisDemo: event.demo === true }));
          if (event.type === "synthesis-error") updateTurn((turn) => ({ ...turn, synthesisError: event.error }));
          if (event.type === "error") throw new Error(event.error);
        }
        if (done) break;
      }
      updateTurn((turn) => ({ ...turn, streaming: false }));
    } catch (cause) {
      updateTurn((turn) => ({ ...turn, streaming: false }));
      if (!abortController.signal.aborted) { setError(cause instanceof Error ? cause.message : "Could not reach Quatre. Please try again."); setPrompt(text); }
    } finally { if (requestAbortRef.current === abortController) requestAbortRef.current = null; setBusy(false); }
  }, [active, activeConversation, busy, mode, prompt, selectedModel, shareContext, think, workspaceMatchesUser]);

  async function sendMagicLink() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setAuthNotice("Sign-in is unavailable right now. You can keep using your local workspace."); return; }
    if (!email.trim()) { setAuthNotice("Enter your email address and we’ll send you a sign-in link."); return; }
    setAuthLoading(true); setAuthNotice("");
    const { error: authError } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: window.location.origin } });
    setAuthNotice(authError ? "We could not send a sign-in link. Check the email address and try again." : "Check your inbox for a secure sign-in link. Your local conversations are still saved in this browser.");
    setAuthLoading(false);
  }

  async function signInWithGoogle() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setAuthNotice("Sign-in is unavailable right now. You can keep using your local workspace."); return; }
    setAuthLoading(true);
    const { error: authError } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } });
    if (authError) { setAuthNotice("Google sign-in is unavailable right now. Please try email sign-in or continue as a guest."); setAuthLoading(false); }
  }

  async function signOut() { const supabase = getSupabaseBrowserClient(); if (supabase) await supabase.auth.signOut(); setAccountOpen(false); }
  async function retryCloudSync() {
    const client = getSupabaseBrowserClient();
    if (!client || !user) return;
    const syncUserId = user.id;
    syncedUserRef.current = syncUserId;
    setCloudStatus("syncing");
    try {
      const result = await syncConversations(client, syncUserId, conversationRef.current);
      if (activeOwnerRef.current !== ownerScope(syncUserId) || historyOwnerRef.current !== ownerScope(syncUserId) || syncedUserRef.current !== syncUserId) return;
      workspaceIdRef.current = result.workspaceId;
      setConversations((local) => mergeConversations(local, result.conversations));
      setCloudStatus("ready");
    } catch {
      if (activeOwnerRef.current !== ownerScope(syncUserId) || historyOwnerRef.current !== ownerScope(syncUserId) || syncedUserRef.current !== syncUserId) return;
      syncedUserRef.current = null;
      setCloudStatus("error");
    }
  }
  async function saveProfile(next: QuatreProfile) {
    const savedForUserId = user?.id ?? null;
    const savedForScope = ownerScope(savedForUserId);
    const previousAvatar = profile.avatarStoragePath;
    if (user) {
      const client = getSupabaseBrowserClient();
      if (!client) throw new Error("Profile sync is unavailable.");
      const { error: saveError } = await client.from("profiles").update(profileToRow(next)).eq("id", user.id).select("id").single();
      if (saveError) throw saveError;
      if (previousAvatar && previousAvatar !== next.avatarStoragePath) void client.storage.from("quatre-avatars").remove([previousAvatar]);
      const signed = next.avatarStoragePath ? await client.storage.from("quatre-avatars").createSignedUrl(next.avatarStoragePath, 1800) : null;
      setUser((current) => current?.id === user.id ? { ...current, name: next.displayName || current.name, avatar: signed?.data?.signedUrl ?? next.avatarUrl ?? undefined } : current);
    }
    try {
      localStorage.setItem(scopedLocalStorageKey(PROFILE_KEY, savedForUserId), JSON.stringify(next));
      localStorage.setItem(scopedLocalStorageKey(ONBOARDING_KEY, savedForUserId), "true");
    } catch { /* Keep profile data in memory for this session. */ }
    if (activeProfileOwnerRef.current === savedForScope && profileOwnerRef.current === savedForScope) setProfile(next);
  }
  function completeOnboarding(next: QuatreProfile) {
    const savedForScope = ownerScope(user?.id ?? null);
    setProfileSaveError("");
    void saveProfile(next).then(() => { if (activeProfileOwnerRef.current === savedForScope && profileOwnerRef.current === savedForScope) setOnboardingOpen(false); }).catch(() => { if (activeProfileOwnerRef.current === savedForScope) setProfileSaveError("Your profile could not be saved. Please try again, or skip for now."); });
  }
  function skipOnboarding() {
    const savedForScope = ownerScope(user?.id ?? null);
    setProfileSaveError("");
    if (user) {
      void saveProfile(profile).then(() => { if (activeProfileOwnerRef.current === savedForScope && profileOwnerRef.current === savedForScope) setOnboardingOpen(false); }).catch(() => { if (activeProfileOwnerRef.current === savedForScope) setProfileSaveError("Your profile could not be saved. Please try again."); });
      return;
    }
    try { localStorage.setItem(scopedLocalStorageKey(ONBOARDING_KEY, null), "true"); } catch { /* Skipping applies for this session. */ }
    setOnboardingOpen(false);
  }
  function chooseAppearance(value: Appearance) { setAppearance(value); setSettingsOpen(false); }
  function chooseMotion(value: MotionIntensity) { setMotionIntensity(value); }
  function openNotification(notification: QuatreNotification) {
    setCommunityStartTab(notification.type === "message_request" || notification.type === "new_message" ? "messages" : "connections");
    setCommunityFocus({
      threadId: notification.type === "message_request" ? notification.source_id ?? undefined : undefined,
      messageId: notification.type === "new_message" ? notification.source_id ?? undefined : undefined,
    });
    setPageView("community");
  }
  async function saveNotificationPreference(key: "notifyCommunity" | "notifyMessages" | "notifyProduct", value: boolean) {
    const scope = ownerScope(user?.id ?? null);
    try { await saveProfile({ ...profile, [key]: value }); }
    catch {
      if (activeProfileOwnerRef.current !== scope || profileOwnerRef.current !== scope) return;
      setProfile(profile);
      try { localStorage.setItem(scopedLocalStorageKey(PROFILE_KEY, user?.id ?? null), JSON.stringify(profile)); } catch { /* The account remains the source of truth when online again. */ }
      setAuthNotice("That notification preference could not be saved. Please try again.");
    }
  }
  function renameConversation(id: string) { if (renameValue.trim()) setConversations((items) => items.map((item) => item.id === id ? { ...item, title: renameValue.trim() } : item)); setRenaming(null); }
  async function copyContent(value: string, id: string) { await navigator.clipboard.writeText(value); setCopied(id); window.setTimeout(() => setCopied(null), 1400); }
  function runCommand(command: string) {
    setPaletteOpen(false);
    if (command === "new") newConversation();
    else if (command === "settings") setSettingsOpen(true);
    else if (command === "account") setAccountOpen(true);
    else if (modes.includes(command as Mode)) setMode(command as Mode);
    else if (command === "model") setSettingsOpen(true);
  }

  const visibleConversations = workspaceMatchesUser ? conversations.filter((conversation) => conversation.title.toLowerCase().includes(search.toLowerCase())) : [];
  return <main className="app-shell">
    {splashVisible && <div className="splash-screen" aria-label="Quatre is opening" role="status"><QuatreMark/><span>quatre</span></div>}
    <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
    <div className="brand-row"><a className="brand" href="#workspace" aria-label="Quatre home"><QuatreMark/><span>quatre</span></a><button className="icon-button mobile-only" aria-label="Close navigation" onClick={() => setMenuOpen(false)}><X size={18}/></button></div>
      <button className="new-chat" data-tour="new-conversation" onClick={newConversation}><SquarePen size={16}/><span>New conversation</span><kbd>⌘ K</kbd></button>
      <div className="nav-section"><p className="section-label">WORKSPACE</p><button data-tour="workspace" className={`nav-item ${pageView === "workspace" ? "nav-active" : ""}`} onClick={() => { setPageView("workspace"); setMenuOpen(false); }}><Layers2 size={16}/><span>Personal workspace</span>{pageView === "workspace" && <span className="status-dot"/>}</button><button data-tour="community" className={`nav-item ${pageView === "community" ? "nav-active" : ""}`} onClick={() => { setCommunityStartTab("discover"); setPageView("community"); setMenuOpen(false); }}><Users size={16}/><span>Community</span>{pageView === "community" && <span className="status-dot"/>}</button></div>
      <div className="history-section" data-tour="conversation-history"><div className="history-heading"><p className="section-label">RECENT</p><button className="icon-button" aria-label="New conversation" onClick={newConversation}><Plus size={15}/></button></div>
        <label className="history-search"><Search size={13}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a conversation" aria-label="Search conversations"/></label>
        {visibleConversations.length ? visibleConversations.map((conversation) => <div key={conversation.id} className={`history-line ${active === conversation.id ? "history-current" : ""}`}>{renaming === conversation.id ? <input className="rename-input" autoFocus value={renameValue} onChange={(event) => setRenameValue(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") renameConversation(conversation.id); if (event.key === "Escape") setRenaming(null); }} onBlur={() => renameConversation(conversation.id)} aria-label="Rename conversation"/> : <button className="history-item" onClick={() => { setPageView("workspace"); setActive(conversation.id); setMenuOpen(false); }}><MessageSquare size={15}/><span>{conversation.title}</span></button>}<button className="history-more" aria-label={`More actions for ${conversation.title}`} onClick={() => { setRenameValue(conversation.title); setRenaming(conversation.id); }}><MoreHorizontal size={15}/></button><button className="history-delete" aria-label={`Delete ${conversation.title}`} onClick={() => { setConversations((items) => items.filter((item) => item.id !== conversation.id)); if (active === conversation.id) setActive(null); const client = getSupabaseBrowserClient(); if (user && client) void deleteCloudConversation(client, conversation.id).catch(() => setCloudStatus("error")); }}><X size={13}/></button></div>) : <p className="history-empty">{search ? "No conversations match." : "Your conversations will appear here."}</p>}
      </div>
      <div className="sidebar-bottom"><div className="sidebar-discovery"><button className="sidebar-help" onClick={openIntroduction}><RotateCcw size={14}/>Replay introduction</button><button className="sidebar-help" onClick={() => { setWalkthroughOpen(true); setMenuOpen(true); }}><BookOpen size={14}/>Replay walkthrough</button></div><button className="profile-button" onClick={() => setAccountOpen(true)}>{user?.avatar ? <Image className="avatar" src={user.avatar} alt="" width={29} height={29} unoptimized/> : <span className="avatar">{user?.name?.[0]?.toUpperCase() ?? user?.email?.[0]?.toUpperCase() ?? "Q"}</span>}<span className="profile-copy"><b>{user?.name ?? user?.email?.split("@")[0] ?? "Guest"}</b><small>{user ? "Personal workspace" : "Local workspace"}</small></span><Settings2 size={16}/></button></div>
    </aside>
    {menuOpen && <button className="scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)}/>}
    <section className="main-panel" id="workspace">
      <header className="topbar"><button className="icon-button mobile-only" aria-label="Open navigation" onClick={() => setMenuOpen(true)}><Menu size={19}/></button><div className="breadcrumb"><span>Personal workspace</span><span className="slash">/</span><b>{pageView === "community" ? "Community" : activeConversation?.title ?? "New conversation"}</b></div><div className="topbar-actions"><span className="secure-label"><span/>{user ? cloudStatus === "ready" ? "Synced" : cloudStatus === "syncing" ? "Syncing" : "Sync paused" : "Saved on this device"}</span><NotificationCenter userId={user?.id} onOpenNotification={openNotification}/><button className="account-control" onClick={() => setAccountOpen(true)} aria-label="Open account menu">{user?.avatar ? <Image src={user.avatar} alt="" width={26} height={26} unoptimized/> : <span>{user?.name?.[0]?.toUpperCase() ?? user?.email?.[0]?.toUpperCase() ?? "Q"}</span>}</button><button className="icon-button" title="Settings" aria-label="Settings" onClick={() => setSettingsOpen(true)}><Settings2 size={17}/></button></div></header>
      <div className="work-area">
        {pageView === "community" ? <CommunityHub userId={user?.id} ownProfile={profile} initialTab={communityStartTab} focusThreadId={communityFocus.threadId} focusMessageId={communityFocus.messageId} onEditProfile={() => setProfileEditorOpen(true)}/> : activeConversation?.turns.length ? <div className="conversation-scroll"><div className="conversation-content">{activeConversation.turns.map((turn) => <article className="turn" key={turn.id}><div className="user-message"><div className="user-avatar">{user?.name?.[0]?.toUpperCase() ?? "Y"}</div><div><div className="message-meta">{user?.name ?? "You"}<span>·</span> {modesDescription[turn.requestedMode]}{turn.requestedMode === "auto" && <span className="auto-choice">· Quatre chose {modesDescription[turn.mode as Mode]?.toLowerCase()}</span>}</div><p>{turn.prompt}</p><small className="shared-context-note">{turn.contextIncluded ? "Recent turns shared with " + (turn.sharedContextProviders?.join(", ") || "the selected providers") + "." : "No earlier turns shared with providers."}</small></div></div>
          {turn.explanation && <p className="coordination-note"><Sparkles size={13}/>{turn.explanation}</p>}
          <div className="response-grid" data-count={turn.responses.length}>{turn.responses.map((answer, index) => { const label = answer.demo ? answer.perspective ? ["Useful facts", "Practical view", "Alternative angle", "Assumptions check"][index % 4] : turn.responses.length === 1 ? "Quatre" : `Perspective ${index + 1}` : answer.model; const state = answer.status === "thinking" ? answer.phase === "reply" ? "Replying" : "Thinking" : answer.status === "waiting" ? "Waiting" : answer.status === "error" ? "Unavailable" : "Ready"; return <section className={`response-card ${answer.status === "thinking" ? "response-thinking" : ""}`} key={answer.id}><div className="response-head"><span className={`model-icon ${answer.status === "thinking" ? "model-icon-active" : ""}`}><Sparkles size={14}/></span><div><b>{label}</b><small>{answer.demo ? "Quatre preview" : answer.provider}{answer.latencyMs ? ` · ${(answer.latencyMs / 1000).toFixed(1)}s` : ""}{answer.perspective && !answer.demo ? ` · ${answer.perspective}` : ""}</small></div><span className={`answer-state state-${answer.status}`}><i/>{state}</span>{answer.demo && <span className="demo-tag">PREVIEW</span>}</div><div className="response-body">{answer.status === "waiting" ? <span className="status-copy">Waiting for its turn…</span> : answer.content ? answer.content.split("\n\n").map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph.split(/(\*\*.*?\*\*|\*.*?\*)/g).map((part, i) => part.startsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part.startsWith("*") ? <em key={i}>{part.slice(1, -1)}</em> : part)}</p>) : answer.status === "error" ? <p className="provider-error">{"This response could not be completed. Please try again."}</p> : <span className="stream-cursor"/>}</div>{answer.error && answer.content && <p className="provider-error">{"This response could not be completed. Please try again."}</p>}{answer.content && <button className="copy-button" aria-label="Copy response" onClick={() => void copyContent(answer.content, answer.id)}>{copied === answer.id ? <Check size={13}/> : <Copy size={13}/>}</button>}</section>; })}</div>
          {turn.synthesis && <section className={`synthesis-card ${turn.streaming ? "synthesis-streaming" : ""}`}><div className="synthesis-title"><QuatreMark small/><b>Quatre’s answer</b><span className={turn.synthesisDemo ? "demo-tag" : "coordinated-tag"}>{turn.synthesisDemo ? "PREVIEW" : "SYNTHESIS"}</span><button className="copy-button" aria-label="Copy Quatre’s answer" onClick={() => void copyContent(turn.synthesis ?? "", `${turn.id}-synthesis`)}>{copied === `${turn.id}-synthesis` ? <Check size={13}/> : <Copy size={13}/>}</button></div><div className="synthesis-body">{turn.synthesis.split("\n\n").map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div></section>}
          {turn.synthesisError && <p className="synthesis-error" role="status">The synthesis could not finish. The model responses are still available above.</p>}{turn.streaming && <div className="thinking"><span className="thinking-icon"><Activity size={16}/></span><div><b>Quatre is coordinating</b><small>{turn.explanation ?? "Choosing a helpful way to approach this…"}</small></div><span className="loader-dots"><i/><i/><i/></span></div>}
          {!turn.streaming && <div className="turn-actions"><button onClick={() => void copyContent(turn.prompt, `${turn.id}-prompt`)}><Copy size={12}/>{copied === `${turn.id}-prompt` ? "Copied" : "Copy question"}</button><button onClick={() => void submit(turn.prompt)}><ArrowUp size={12}/>Ask again</button></div>}
        </article>)}<div className="end-marker"><span>END OF CONVERSATION</span></div></div></div> : <div className="welcome"><div className="welcome-mark"><QuatreMark/><span className="orbit orbit-one"/><span className="orbit orbit-two"/></div><p className="eyebrow"><span/>YOUR AI, IN CONCERT</p><h1>Ask Quatre<br/><span>anything.</span></h1><p className="welcome-copy">Ask naturally. Quatre can bring different perspectives together, then make the useful parts clear.</p><div className="value-row"><div><span className="value-icon"><Layers2 size={16}/></span><b>One simple place</b><small>Your AI models, working together</small></div><span className="value-rule"/><div><span className="value-icon"><Sparkles size={16}/></span><b>Quatre works it out</b><small>Choose a style or let Quatre decide</small></div></div><div className="example-prompts"><span>TRY ASKING</span><button onClick={() => setPrompt("Explain photosynthesis in a simple way I can remember.")}>“Explain photosynthesis in a simple way I can remember.” <ArrowDown size={13}/></button><button onClick={() => setPrompt("Compare a few ways to build a focused morning routine.")}>“Compare a few ways to build a focused morning routine.” <ArrowDown size={13}/></button></div></div>}
      </div>
      {pageView === "workspace" && <Composer prompt={prompt} setPrompt={setPrompt} busy={busy} mode={mode} setMode={setMode} modes={modes} modeLabels={modesDescription} models={modelOptions} selectedModel={selectedModel} setSelectedModel={setSelectedModel} shareContext={shareContext} setShareContext={setShareContext} think={think} setThink={setThink} onSubmit={() => void submit()} onStop={() => requestAbortRef.current?.abort()} error={error} retry={() => void submit()} inputRef={inputRef}/>}
    </section>
    {paletteOpen && <div className="overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPaletteOpen(false); }}><section className="command-palette" role="dialog" aria-modal="true" aria-label="Quatre commands"><label className="palette-search"><Command size={15}/><input autoFocus aria-label="Find a command" placeholder="Find a command…" value={search} onChange={(event) => setSearch(event.target.value)}/><kbd>ESC</kbd></label><button onClick={() => runCommand("new")}><SquarePen size={15}/>New conversation<kbd>⌘ Enter</kbd></button><button onClick={() => runCommand("settings")}><Settings2 size={15}/>Settings</button><button onClick={() => runCommand("account")}><UserRound size={15}/>Account</button>{modes.map((item) => <button key={item} onClick={() => runCommand(item)}><Layers2 size={15}/>{modesDescription[item]}</button>)}<p className="palette-foot">Use keyboard shortcuts to move quickly. Press Escape to close.</p></section></div>}
      {settingsOpen && <div className="overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}><section className="settings-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title"><header><div><p className="eyebrow">MAKE IT YOURS</p><h2 id="settings-title">Settings</h2></div><button className="icon-button" onClick={() => setSettingsOpen(false)} aria-label="Close settings"><X size={18}/></button></header><h3>Appearance</h3><p>Choose a comfortable look for your workspace.</p><div className="appearance-grid">{(["system", "light", "dark", "minimal", "midnight", "studio", "quantum"] as Appearance[]).map((item) => <button key={item} className={`appearance-option ${appearance === item ? "appearance-active" : ""}`} onClick={() => chooseAppearance(item)}><span className={`appearance-swatch swatch-${item}`}/><span>{item[0].toUpperCase() + item.slice(1)}</span>{appearance === item && <Check size={13}/>}</button>)}</div>{configuredModels.length > 0 && <><h3>Available models</h3><p>Choose a model for a direct response. Compare and Panel bring available models into the same conversation.</p><div className="provider-list">{configuredModels.map((item) => <div key={item.id}><span className="provider-dot provider-available"/><span><b>{item.providerName}</b><small>{item.name}</small></span></div>)}</div></>}<h3>Motion</h3><p>Keep movement comfortable. Quatre also respects your device’s accessibility setting.</p><div className="motion-options">{(["system", "gentle", "reduced"] as MotionIntensity[]).map((item) => <button key={item} aria-pressed={motionIntensity === item} className={motionIntensity === item ? "motion-selected" : ""} onClick={() => chooseMotion(item)}>{item === "system" ? "System" : item === "gentle" ? "Gentle" : "Reduced"}</button>)}</div></section></div>}
    {accountOpen && <div className="overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAccountOpen(false); }}><section className="settings-panel account-panel" role="dialog" aria-modal="true" aria-labelledby="account-title"><header><div><p className="eyebrow">YOUR QUATRE</p><h2 id="account-title">{user ? "Your account" : "Welcome to Quatre"}</h2></div><button className="icon-button" onClick={() => setAccountOpen(false)} aria-label="Close account"><X size={18}/></button></header><button className="secondary-action" onClick={() => { setAccountOpen(false); setProfileEditorOpen(true); }}>Edit profile</button>{user ? <><div className="account-identity">{user.avatar ? <Image src={user.avatar} alt="" width={39} height={39} unoptimized/> : <span>{user.name?.[0]?.toUpperCase() ?? user.email?.[0]?.toUpperCase()}</span>}<div><b>{user.name ?? "Personal workspace"}</b><small>{user.email}</small></div></div><div className="account-plan-card"><span>{profile.plan.toUpperCase()} PLAN</span><b>Plan &amp; usage</b><small>Usage limits are currently being finalized.</small><div className="plan-coming"><section><b>QUATRE PLUS</b><small>Coming soon</small><p>More credits, higher limits, more capable models, expanded Compare, Panel, advanced personalization, longer context, faster response priority, and expanded history.</p></section><section><b>QUATRE MAX</b><small>Coming soon</small><p>Substantially more credits, premium models, advanced reasoning, Deep Research, advanced personalization, larger context, advanced tools and agents, priority compute, and early access.</p></section></div></div><div className="account-preferences"><h3>Preferences</h3><p>Choose which Quatre activity can notify you.</p>{([["notifyCommunity", "Community notifications"], ["notifyMessages", "Message notifications"], ["notifyProduct", "Product notifications"]] as const).map(([key, label]) => <button key={key} role="switch" aria-checked={profile[key]} className="preference-toggle" onClick={() => void saveNotificationPreference(key, !profile[key])}><span>{label}</span><i aria-hidden="true"/></button>)}{authNotice && <p className="preference-error" role="status">{authNotice}</p>}</div><div className="account-local-note">{cloudStatus === "ready" ? "Your conversations are synced to your account. This browser keeps a local copy too." : cloudStatus === "syncing" ? "Moving your local conversations into your personal workspace… Your browser copy remains saved." : cloudStatus === "error" ? "Cloud sync could not reach your workspace. Your local conversations are safe on this device." : "Your conversations are still saved on this device."}</div>{cloudStatus === "error" && <button className="secondary-action" onClick={() => void retryCloudSync()}>Try cloud sync again</button>}<button className="secondary-action" onClick={() => void signOut()}>Sign out</button></> : <><p>Sign in to set up your Quatre account. You can keep using your local workspace without an account.</p><button className="secondary-action google-action" disabled={authLoading} onClick={() => void signInWithGoogle()}>Continue with Google</button><div className="email-divider"><span>OR USE EMAIL</span></div><label className="email-label">Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com"/></label><button className="primary-action" disabled={authLoading} onClick={() => void sendMagicLink()}>{authLoading ? "Sending link…" : "Email me a sign-in link"}</button><p className="guest-note">Or close this window to keep using Quatre as a guest. Local conversations stay in this browser.</p>{authNotice && <p className="auth-notice" role="status">{authNotice}</p>}</>}</section></div>}
    {profileEditorOpen && profileMatchesUser && <ProfileEditor profile={profile} userId={user?.id} onClose={() => setProfileEditorOpen(false)} onSave={saveProfile}/>}
    {onboardingOpen && profileMatchesUser && <Onboarding initialProfile={profile} error={profileSaveError} onComplete={completeOnboarding} onSkip={skipOnboarding}/>}
    {introductionReady && introductionOpen && <Introduction onComplete={closeIntroduction}/>}
    {walkthroughOpen && <Walkthrough open hasModels={configuredModels.length > 0} onClose={closeWalkthrough}/>}
  </main>;
}





