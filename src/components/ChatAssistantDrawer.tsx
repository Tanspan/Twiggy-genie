import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudSun,
  History,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  Navigation,
  Send,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import type {
  Dish,
  Intent,
  OrderPayload,
  Restaurant,
  UserProfile,
} from '../types/dataset';
import { formatRupees, sanitizeDescription } from '../services/twiggyAdapter';
import {
  apiClient,
  type AgentSseEvent,
  type BackendCart,
  type BackendOrderPreview,
} from '../services/apiClient';
import { getDishImage, getRestaurantImage } from '../utils/media';
import { FoodImage } from './FoodImage';

interface ToolTraceEntry {
  name: string;
  args?: Record<string, unknown>;
  ok?: boolean;
}

interface StreamRestaurantCard {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
  eta?: number;
  description?: string;
  dishes?: Array<{
    id: string;
    name: string;
    price: number;
    diet: string;
    spice?: number;
    prep_min?: number;
    rating?: number;
  }>;
}

interface StreamMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  tools?: ToolTraceEntry[];
  restaurants?: StreamRestaurantCard[];
  dishes?: Array<{
    id: string;
    name: string;
    price: number;
    restaurant_id?: string;
    restaurant?: string;
    cuisine?: string;
  }>;
  confirmPreview?: {
    preview: BackendOrderPreview;
    step: 1 | 2;
  };
  orderId?: number;
  isError?: boolean;
}

interface ChatAssistantDrawerProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  profile: UserProfile;
  cityRestaurants: Restaurant[];
  intents: Intent[];
  activeOrder: OrderPayload | null;
  liveOrderEvent: { order_id: number; status: string } | null;
  onCartSynced: (cart: BackendCart) => void;
  onAddToCart: (dish: Dish, restaurant: Restaurant) => void;
  onInspectRestaurant: (restaurant: Restaurant) => void;
  onOpenTrackingMap: () => void;
  onOpenLocationPicker: () => void;
  onBackendOrderPlaced: (placed: {
    order_id: number;
    status: string;
    total: number;
    delivery_fee: number;
    items: Array<{ dish_id: string; name: string; price: number; qty: number }>;
  }) => void;
  restaurantMap: Map<string, Restaurant>;
  dishMap: Map<string, Dish>;
}

function nowTime() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function msgId() {
  return `m-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}

// Browser SpeechRecognition typing helper
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

export function ChatAssistantDrawer({
  open,
  onOpen,
  onClose,
  profile,
  cityRestaurants,
  intents,
  activeOrder,
  liveOrderEvent,
  onCartSynced,
  onAddToCart,
  onInspectRestaurant,
  onOpenTrackingMap,
  onOpenLocationPicker,
  onBackendOrderPlaced,
  restaurantMap,
  dishMap,
}: ChatAssistantDrawerProps) {
  const [messages, setMessages] = useState<StreamMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveText, setLiveText] = useState('');
  const [activeTools, setActiveTools] = useState<ToolTraceEntry[]>([]);
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const prevCityRef = useRef(profile.city);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const lastLiveEventRef = useRef<string>('');

  const openCityRestaurants = useMemo(
    () => cityRestaurants.filter((r) => r.is_open),
    [cityRestaurants]
  );

  const cityIntentPrompts = useMemo(() => {
    const exact = intents.filter((i) => i.profile.city === profile.city).slice(0, 3);
    if (exact.length >= 2) return exact;
    return intents.slice(0, 3);
  }, [intents, profile.city]);

  // Welcome message on mount or city switch
  useEffect(() => {
    if (messages.length === 0 || prevCityRef.current !== profile.city) {
      prevCityRef.current = profile.city;
      setMessages([
        {
          id: msgId(),
          role: 'assistant',
          text: `Hi! I'm Genie, connected to the live Twiggy backend (${profile.city}, ${openCityRestaurants.length} open kitchens). Ask in English or Hinglish — dishes are filtered to match your profile and any diet or allergy you tell me.`,
          timestamp: nowTime(),
        },
      ]);
    }
  }, [profile.city, profile.diet, profile.allergens.length, openCityRestaurants.length, messages.length]);

  // G3: Push live order status updates from /api/events SSE into chat
  useEffect(() => {
    if (!liveOrderEvent) return;
    const key = `${liveOrderEvent.order_id}:${liveOrderEvent.status}`;
    if (key === lastLiveEventRef.current) return;
    lastLiveEventRef.current = key;
    setMessages((prev) => [
      ...prev,
      {
        id: msgId(),
        role: 'assistant',
        text: `Live update: Order #${liveOrderEvent.order_id} is now ${liveOrderEvent.status.replace(/_/g, ' ')}.`,
        timestamp: nowTime(),
        orderId: liveOrderEvent.order_id,
      },
    ]);
  }, [liveOrderEvent]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, streaming, activeTools, liveText, open]);

  const maybeSpeak = (text: string) => {
    if (!speakReplies || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.slice(0, 220));
      u.lang = 'en-IN';
      window.speechSynthesis.speak(u);
    } catch {
      // ignore TTS error
    }
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;

    setMessages((prev) => [
      ...prev,
      { id: msgId(), role: 'user', text: trimmed, timestamp: nowTime() },
    ]);
    setInput('');
    setStreaming(true);
    setActiveTools([]);
    setLiveText('');

    const traceList: ToolTraceEntry[] = [];
    let collectedText = '';
    let cardsRestaurants: StreamRestaurantCard[] | undefined;
    let cardsDishes: StreamMessage['dishes'] | undefined;
    let confirmData: StreamMessage['confirmPreview'] | undefined;
    let placedOrderId: number | undefined;
    let errorMessage = '';

    try {
      await apiClient.streamChat(trimmed, 'main', (ev: AgentSseEvent) => {
        if (ev.event === 'tool_start') {
          const entry: ToolTraceEntry = {
            name: String(ev.data.name ?? 'tool'),
            args: (ev.data.args as Record<string, unknown>) ?? undefined,
          };
          traceList.push(entry);
          setActiveTools([...traceList]);
        } else if (ev.event === 'tool_end') {
          const name = String(ev.data.name ?? '');
          const ok = Boolean(ev.data.ok);
          for (let i = traceList.length - 1; i >= 0; i--) {
            if (traceList[i].name === name && traceList[i].ok === undefined) {
              traceList[i] = { ...traceList[i], ok };
              break;
            }
          }
          setActiveTools([...traceList]);
        } else if (ev.event === 'cards') {
          if (Array.isArray(ev.data.restaurants)) {
            cardsRestaurants = ev.data.restaurants as StreamRestaurantCard[];
          }
          if (Array.isArray(ev.data.dishes)) {
            cardsDishes = ev.data.dishes as StreamMessage['dishes'];
          }
        } else if (ev.event === 'cart') {
          onCartSynced(ev.data as unknown as BackendCart);
        } else if (ev.event === 'token') {
          collectedText += String(ev.data.text ?? '');
          setLiveText(collectedText);
        } else if (ev.event === 'reset') {
          collectedText = '';
          setLiveText('');
        } else if (ev.event === 'confirm_request') {
          confirmData = {
            preview: ev.data.preview as BackendOrderPreview,
            step: ev.data.step === 2 ? 2 : 1,
          };
          collectedText = String(ev.data.text ?? collectedText);
        } else if (ev.event === 'order') {
          const ord = ev.data as {
            order_id: number;
            status: string;
            total: number;
            delivery_fee: number;
            items: Array<{ dish_id: string; name: string; price: number; qty: number }>;
          };
          placedOrderId = ord.order_id;
          onBackendOrderPlaced(ord);
        } else if (ev.event === 'error') {
          errorMessage = String(ev.data.message ?? 'Genie encountered an error');
        }
      });

      const finalMsg: StreamMessage = {
        id: msgId(),
        role: 'assistant',
        text:
          collectedText.trim() ||
          errorMessage ||
          (cardsRestaurants?.length
            ? `Here are ${cardsRestaurants.length} safe matches in ${profile.city}.`
            : cardsDishes?.length
              ? `Found ${cardsDishes.length} safe dishes.`
              : 'Done.'),
        timestamp: nowTime(),
        tools: traceList.length > 0 ? traceList : undefined,
        restaurants: cardsRestaurants,
        dishes: cardsDishes,
        confirmPreview: confirmData,
        orderId: placedOrderId,
        isError: Boolean(errorMessage),
      };

      setLiveText('');
      setMessages((prev) => [...prev, finalMsg]);
      maybeSpeak(finalMsg.text);
      if (errorMessage && collectedText.trim()) {
        setMessages((prev) => [
          ...prev,
          {
            id: msgId(),
            role: 'assistant',
            text: errorMessage,
            timestamp: nowTime(),
            isError: true,
          },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: msgId(),
          role: 'assistant',
          text:
            err instanceof Error
              ? err.message
              : 'Unable to reach Twiggy Genie backend.',
          timestamp: nowTime(),
          tools: traceList.length > 0 ? traceList : undefined,
          isError: true,
        },
      ]);
    } finally {
      setStreaming(false);
      setActiveTools([]);
    }
  };

  const handleUsual = async () => {
    if (streaming) return;
    try {
      const res = await apiClient.getUsual();
      if (!res.dishes.length) {
        setMessages((prev) => [
          ...prev,
          {
            id: msgId(),
            role: 'assistant',
            text: 'No past orders yet — place an order and I will remember your favourites here.',
            timestamp: nowTime(),
          },
        ]);
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: msgId(),
          role: 'assistant',
          text: `Your usual from ${res.restaurant ?? 'your favourites'}:`,
          timestamp: nowTime(),
          dishes: res.dishes.map((d) => ({
            ...d,
            restaurant: res.restaurant ?? undefined,
            cuisine: res.cuisine ?? undefined,
          })),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: msgId(),
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Could not load usual orders.',
          timestamp: nowTime(),
          isError: true,
        },
      ]);
    }
  };

  const handleWeatherPicks = async () => {
    if (streaming) return;
    setStreaming(true);
    try {
      const res = await apiClient.getSuggest();
      setMessages((prev) => [
        ...prev,
        {
          id: msgId(),
          role: 'assistant',
          text: `${res.reason}. Here are safe picks for right now:`,
          timestamp: nowTime(),
          dishes: res.dishes,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: msgId(),
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Could not fetch suggestions.',
          timestamp: nowTime(),
          isError: true,
        },
      ]);
    } finally {
      setStreaming(false);
    }
  };

  const handleToggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SR) {
      setMessages((prev) => [
        ...prev,
        {
          id: msgId(),
          role: 'assistant',
          text: 'Voice input is not supported in this browser.',
          timestamp: nowTime(),
          isError: true,
        },
      ]);
      return;
    }
    const rec = new SR();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    // Some browsers report a growing sentence many times, so it is sent once, after a pause.
    let heard = '';
    let sent = false;
    let pause: ReturnType<typeof setTimeout> | undefined;
    const sendOnce = () => {
      clearTimeout(pause);
      if (sent || !heard.trim()) return;
      sent = true;
      rec.stop();
      setListening(false);
      setInput('');
      void sendMessage(heard);
    };
    rec.onresult = (e) => {
      if (sent) return;
      heard = e.results[e.results.length - 1]?.[0]?.transcript ?? heard;
      setInput(heard);
      clearTimeout(pause);
      pause = setTimeout(sendOnce, 1500);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => {
      sendOnce();
      setListening(false);
    };
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleAddCardDish = (dishId: string, fallbackRestId?: string) => {
    const dish = dishMap.get(dishId);
    const restId = dish?.restaurant_id ?? fallbackRestId;
    const rest = restId ? restaurantMap.get(restId) : undefined;
    if (dish && rest) {
      onAddToCart(dish, rest);
    } else {
      void apiClient.setCartItem(dishId, 1).then(onCartSynced).catch(() => {});
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 h-12 px-5 rounded-full bg-[#1e1613] text-[#f6f1e8] border border-[#e5a93c]/50 shadow-[0_14px_34px_rgba(0,0,0,0.45)] hover:bg-[#7a1c22] hover:border-[#e5a93c] transition-colors cursor-pointer"
        aria-label="Open Genie Assistant chat"
      >
        <MessageSquare className="w-4 h-4 text-[#e5a93c]" />
        <span className="text-sm font-semibold whitespace-nowrap">Genie Assistant</span>
      </button>
    );
  }

  return (
    <div
      className="fixed inset-y-0 right-0 z-50 w-full sm:w-[450px] bg-[#f6f1e8] text-[#1e1613] shadow-2xl border-l border-[#1e1613]/15 flex flex-col"
      role="dialog"
      aria-label="Twiggy Genie Assistant"
    >
      {/* Header */}
      <div className="px-5 h-16 bg-[#1e1613] text-[#f6f1e8] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-[#e5a93c]/20 border border-[#e5a93c]/50 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#e5a93c]" />
          </div>
          <div className="min-w-0">
            <h2 className="font-serif text-lg leading-tight truncate">Twiggy Genie</h2>
            <p className="text-[11px] text-[#f6f1e8]/65 truncate">
              {profile.city} · {openCityRestaurants.length} open · MCP tools
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSpeakReplies((v) => !v)}
            className="w-8 h-8 rounded-full border border-[#f6f1e8]/20 flex items-center justify-center hover:border-[#e5a93c] cursor-pointer"
            title={speakReplies ? 'Mute spoken replies' : 'Speak Genie replies'}
            aria-label={speakReplies ? 'Mute spoken replies' : 'Speak Genie replies'}
          >
            {speakReplies ? (
              <Volume2 className="w-3.5 h-3.5 text-[#e5a93c]" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenLocationPicker}
            className="w-8 h-8 rounded-full border border-[#f6f1e8]/20 flex items-center justify-center hover:border-[#e5a93c] text-[#e5a93c] cursor-pointer"
            title="Change delivery location"
            aria-label="Change delivery location"
          >
            <MapPin className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full border border-[#f6f1e8]/20 flex items-center justify-center hover:border-[#e5a93c] cursor-pointer"
            aria-label="Close assistant"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Message stream */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.map((m) => {
          const isUser = m.role === 'user';
          const traceOpen = expandedTraces[m.id] ?? false;

          return (
            <div
              key={m.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} gap-1.5`}
            >
              {/* Visible MCP Tool-Call Trace */}
              {!isUser && m.tools && m.tools.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedTraces((prev) => ({ ...prev, [m.id]: !traceOpen }))
                  }
                  className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#5d514b] hover:text-[#1e1613] px-1 cursor-pointer"
                >
                  <Wrench className="w-3 h-3 text-[#7a1c22]" />
                  <span>
                    {m.tools.map((t) => `${t.name}${t.ok === false ? '!' : ''}`).join(' → ')}
                  </span>
                  {traceOpen ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
              )}

              {!isUser && m.tools && traceOpen && (
                <div className="max-w-[95%] w-full px-3 py-2 rounded-lg bg-[#ede5d8] text-[10px] font-mono text-[#1e1613] space-y-1">
                  {m.tools.map((t, idx) => (
                    <div key={`${t.name}-${idx}`} className="flex items-start justify-between gap-2">
                      <span className="truncate">
                        <span className={t.ok === false ? 'text-[#7a1c22]' : 'text-[#1b4332]'}>
                          {t.ok === false ? '✗' : '✓'}
                        </span>{' '}
                        {t.name}({t.args ? JSON.stringify(t.args) : ''})
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Message bubble */}
              <div
                className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  isUser
                    ? 'bg-[#7a1c22] text-[#f6f1e8] rounded-br-sm'
                    : m.isError
                      ? 'bg-[#d97706]/12 border border-[#d97706]/35 text-[#1e1613] rounded-bl-sm'
                      : 'bg-[#fffdf9] border border-[#1e1613]/10 text-[#1e1613] rounded-bl-sm'
                }`}
              >
                <span className="whitespace-pre-wrap break-words">{m.text}</span>
              </div>

              {/* Confirmation Interrupt Card (Step 1 or Step 2 >₹2,000) */}
              {!isUser && m.confirmPreview && (
                <div className="w-full rounded-xl bg-[#fffdf9] border border-[#7a1c22]/30 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#7a1c22]">
                    {m.confirmPreview.step === 2 ? (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1b4332]" />
                    )}
                    <span>
                      {m.confirmPreview.step === 2
                        ? 'Second Confirmation (> ₹2,000)'
                        : `Preview · ${m.confirmPreview.preview.confirmation_id}`}
                    </span>
                  </div>
                  <div className="space-y-1 text-xs tabular-nums">
                    {m.confirmPreview.preview.items.map((it) => (
                      <div key={it.dish_id} className="flex justify-between gap-2">
                        <span className="truncate">
                          {it.qty}× {it.name}
                        </span>
                        <span className="font-mono">{formatRupees(it.line_total ?? it.price * it.qty)}</span>
                      </div>
                    ))}
                    <div className="pt-1.5 border-t border-[#1e1613]/10 flex justify-between font-semibold">
                      <span>Total (incl. ₹{m.confirmPreview.preview.delivery_fee} delivery)</span>
                      <span className="font-mono text-[#7a1c22]">
                        {formatRupees(m.confirmPreview.preview.total)}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={streaming}
                      onClick={() => void sendMessage('no')}
                      className="h-9 rounded-full border border-[#1e1613]/20 text-xs font-semibold hover:border-[#7a1c22] cursor-pointer"
                    >
                      Change Order
                    </button>
                    <button
                      type="button"
                      disabled={streaming}
                      onClick={() => void sendMessage('yes')}
                      className="h-9 rounded-full bg-[#7a1c22] text-[#f6f1e8] text-xs font-semibold hover:bg-[#5f151a] cursor-pointer"
                    >
                      {m.confirmPreview.step === 2 ? 'Yes, Final Confirm' : 'Yes, Place Order'}
                    </button>
                  </div>
                </div>
              )}

              {/* Restaurant Cards from backend tool */}
              {!isUser && m.restaurants && m.restaurants.length > 0 && (
                <div className="flex gap-2.5 overflow-x-auto no-scrollbar w-full pb-1 pt-0.5">
                  {m.restaurants.map((r) => {
                    const localRest = restaurantMap.get(r.id);
                    const topDish = r.dishes?.[0];
                    return (
                      <div
                        key={r.id}
                        className="w-[220px] shrink-0 rounded-xl bg-[#fffdf9] border border-[#1e1613]/12 overflow-hidden flex flex-col"
                      >
                        <div className="h-24 bg-[#1a1210] overflow-hidden">
                          <FoodImage
                            src={getRestaurantImage(r.cuisine as never, r.id)}
                            alt={r.name}
                            cuisine={r.cuisine as never}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-3 flex-1 flex flex-col gap-1.5">
                          <p className="font-mono text-[10px] text-[#5d514b]">
                            {r.id} · {r.cuisine}
                          </p>
                          <p className="font-serif text-sm font-medium truncate">{r.name}</p>
                          {r.description && (
                            <p className="text-[11px] text-[#5d514b] line-clamp-1">
                              {sanitizeDescription(r.description)}
                            </p>
                          )}
                          <div className="flex items-center justify-between text-[11px] tabular-nums">
                            <span className="inline-flex items-center gap-0.5 font-semibold">
                              <Star className="w-3 h-3 fill-[#d97706] text-[#d97706]" />
                              {Number(r.rating).toFixed(1)}
                            </span>
                            {r.eta !== undefined && (
                              <span className="text-[#5d514b]">{r.eta}m ETA</span>
                            )}
                          </div>
                          {topDish && (
                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#1e1613]/8">
                              <span className="text-[11px] truncate">{topDish.name}</span>
                              <button
                                type="button"
                                onClick={() => handleAddCardDish(topDish.id, r.id)}
                                className="h-6 px-2.5 rounded-full bg-[#7a1c22] text-[#f6f1e8] text-[10px] font-semibold shrink-0 cursor-pointer"
                              >
                                + ₹{topDish.price}
                              </button>
                            </div>
                          )}
                          {localRest && (
                            <button
                              type="button"
                              onClick={() => onInspectRestaurant(localRest)}
                              className="mt-1 w-full h-7 rounded-full bg-[#1e1613] text-[#f6f1e8] text-[10px] font-semibold hover:bg-[#7a1c22] cursor-pointer"
                            >
                              Full Menu
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Dish Cards (from get_menu, /api/usual, /api/suggest) */}
              {!isUser && m.dishes && m.dishes.length > 0 && (
                <div className="w-full space-y-2 pt-0.5">
                  {m.dishes.slice(0, 5).map((d) => {
                    const localRest = d.restaurant_id ? restaurantMap.get(d.restaurant_id) : undefined;
                    const cuisine = (d.cuisine ?? localRest?.cuisine ?? 'North Indian') as never;
                    return (
                      <div
                        key={d.id}
                        className="p-2.5 rounded-xl bg-[#fffdf9] border border-[#1e1613]/12 flex items-center gap-3"
                      >
                        <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-[#1a1210]">
                          <FoodImage
                            src={getDishImage(d.name, cuisine)}
                            alt={d.name}
                            cuisine={cuisine}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium truncate">{d.name}</p>
                          <p className="font-mono text-[10px] text-[#5d514b] truncate">
                            {d.id}
                            {d.restaurant ? ` · ${d.restaurant}` : ''}
                          </p>
                          <p className="font-mono text-xs font-semibold text-[#7a1c22] tabular-nums">
                            {formatRupees(d.price)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddCardDish(d.id, d.restaurant_id)}
                          className="h-7 px-3 rounded-full bg-[#1e1613] text-[#f6f1e8] text-[11px] font-semibold hover:bg-[#7a1c22] shrink-0 cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Live Track button when an order was placed or updated */}
              {!isUser && (m.orderId || (activeOrder && /order #/i.test(m.text))) && (
                <button
                  type="button"
                  onClick={onOpenTrackingMap}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[#1e1613] text-[#e5a93c] text-xs font-semibold hover:bg-[#7a1c22] hover:text-[#f6f1e8] cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Track Live Street Route
                </button>
              )}

              <span className="text-[10px] text-[#5d514b]/70 px-1">{m.timestamp}</span>
            </div>
          );
        })}

        {streaming && (
          <div className="px-3.5 py-2.5 rounded-2xl bg-[#fffdf9] border border-[#1e1613]/10 w-fit max-w-[90%] space-y-1">
            <p className="text-xs text-[#5d514b] font-medium whitespace-pre-wrap">{liveText || 'Genie is working...'}</p>
            {activeTools.length > 0 && (
              <p className="text-[10px] font-mono text-[#7a1c22] truncate">
                {activeTools.map((t) => t.name).join(' → ')}
              </p>
            )}
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Quick Actions: My Usual, Weather Picks, & Intent chips */}
      <div className="px-4 py-2 border-t border-[#1e1613]/10 bg-[#ede5d8]/50 flex gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        <button
          type="button"
          onClick={() => void handleUsual()}
          className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full bg-[#1e1613] text-[#f6f1e8] font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          <History className="w-3 h-3 text-[#e5a93c]" />
          My Usual
        </button>
        <button
          type="button"
          onClick={() => void handleWeatherPicks()}
          className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full bg-[#fffdf9] border border-[#1e1613]/15 text-[#1e1613] hover:border-[#7a1c22] font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          <CloudSun className="w-3 h-3 text-[#d97706]" />
          Weather Picks
        </button>
        {cityIntentPrompts.map((intent) => (
          <button
            key={intent.id}
            type="button"
            onClick={() => void sendMessage(intent.text)}
            className="text-[11px] px-2.5 py-1 rounded-full bg-[#fffdf9] border border-[#1e1613]/12 text-[#1e1613] hover:border-[#7a1c22] whitespace-nowrap shrink-0 cursor-pointer"
            title={intent.text}
          >
            {intent.text.length > 32 ? `${intent.text.slice(0, 32)}…` : intent.text}
          </button>
        ))}
      </div>

      {/* Input box + Voice button */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-[#1e1613]/12 bg-[#f6f1e8] flex items-center gap-2 shrink-0"
      >
        <button
          type="button"
          onClick={handleToggleVoice}
          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer border transition-colors ${
            listening
              ? 'bg-[#7a1c22] text-[#f6f1e8] border-[#7a1c22]'
              : 'bg-[#fffdf9] text-[#1e1613] border-[#1e1613]/15 hover:border-[#7a1c22]'
          }`}
          aria-label={listening ? 'Stop voice input' : 'Start voice ordering'}
          title="Voice ordering (English / Hinglish)"
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Order in ${profile.city} (English or Hinglish)...`}
          className="flex-1 h-11 px-4 rounded-full bg-[#fffdf9] border border-[#1e1613]/15 text-sm text-[#1e1613] placeholder:text-[#5d514b] focus:outline-none focus:border-[#7a1c22]"
        />
        <button
          type="submit"
          disabled={!input.trim() || streaming}
          className="w-11 h-11 rounded-full bg-[#7a1c22] text-[#f6f1e8] flex items-center justify-center hover:bg-[#5f151a] disabled:opacity-40 shrink-0 cursor-pointer"
          aria-label="Send message"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}